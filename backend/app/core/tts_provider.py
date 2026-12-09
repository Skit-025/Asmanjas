import asyncio
import io
import os
import re
import shutil
import subprocess
import tempfile
import threading
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import httpx
import numpy as np

from app.core.errors import BadRequest, ExternalServiceError, ServiceUnavailable

REVERB_VOICE_OPTIONS: list[dict[str, str]] = [
    {
        "id": "female_narrator",
        "label": "Female · narrator",
        "preset": "en_female_narrator",
    },
    {
        "id": "female_whisper",
        "label": "Female · whisper",
        "preset": "en_female_whisper",
    },
    {
        "id": "male_angry",
        "label": "Male · angry",
        "preset": "en_male_angry",
    },
    {
        "id": "male_narrator_1",
        "label": "Male · narrator 1",
        "preset": "en_male_narrator_1",
    },
    {
        "id": "male_narrator_2",
        "label": "Male · narrator 2",
        "preset": "en_male_narrator_2",
    },
]

REVERB_VOICE_MAP = {v["id"]: v for v in REVERB_VOICE_OPTIONS}

SPEECHIFY_HINDI_VOICE_OPTIONS: list[dict[str, str]] = [
    {"id": "mihika", "label": "Mihika (Hindi · Female)"},
    {"id": "kathan", "label": "Kathan (Hindi · Male)"},
]
SPEECHIFY_HINDI_VOICE_IDS = {v["id"] for v in SPEECHIFY_HINDI_VOICE_OPTIONS}

_reverb_tts_instance = None
_reverb_load_lock = threading.Lock()
_reverb_infer_lock = threading.Lock()
_PRESET_VOICE_CACHE: dict[str, object] = {}

_pocket_tts_instance = None
_pocket_tts_checked = False
_pocket_load_lock = threading.Lock()
_pocket_infer_lock = threading.Lock()


def _get_pocket_tts():
    """Return a loaded Pocket-TTS model when voice cloning is enabled, else None."""
    global _pocket_tts_instance, _pocket_tts_checked
    if _pocket_tts_checked:
        return _pocket_tts_instance
    with _pocket_load_lock:
        if _pocket_tts_checked:
            return _pocket_tts_instance
        try:
            from app.core.config import get_settings
            from pocket_tts import TTSModel  # type: ignore

            hf_tok = ""
            env_path = Path(__file__).resolve().parents[2] / ".env"
            if env_path.is_file():
                for line in env_path.read_text(encoding="utf-8").splitlines():
                    stripped = line.strip()
                    if stripped.startswith("HF_TOKEN="):
                        hf_tok = stripped.split("=", 1)[1].strip().strip('"').strip("'")
                        break
            if not hf_tok:
                hf_tok = (get_settings().hf_token or "").strip()
            if hf_tok and hf_tok != "your_huggingface_read_token":
                os.environ["HF_TOKEN"] = hf_tok

            model = TTSModel.load_model(sampler_decode_steps=3, temp=0.3)
            if getattr(model, "has_voice_cloning", False):
                _pocket_tts_instance = model
            else:
                print(
                    "[Pocket-TTS] Loaded without voice cloning (accept terms at "
                    "https://huggingface.co/kyutai/pocket-tts with HF_TOKEN to enable <30s CPU cloning). "
                    "Falling back to Reverb-TTS.",
                    flush=True,
                )
        except Exception as exc:
            print(f"[Pocket-TTS] Unavailable ({exc}); using Reverb-TTS.", flush=True)
        finally:
            _pocket_tts_checked = True
        return _pocket_tts_instance


@dataclass(frozen=True)
class TtsAudioChunk:
    audio_bytes: bytes
    duration_seconds: int
    content_type: str = "audio/wav"


def _get_reverb_tts():
    global _reverb_tts_instance
    if _reverb_tts_instance is not None:
        return _reverb_tts_instance
    with _reverb_load_lock:
        if _reverb_tts_instance is not None:
            return _reverb_tts_instance
        try:
            from reverb_tts import TTS  # type: ignore
        except ImportError as exc:
            raise ServiceUnavailable(
                "reverb-tts is not installed in the backend Python environment. Install it with: pip install reverb-tts"
            ) from exc

        os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
        prev_offline = os.environ.get("HF_HUB_OFFLINE")
        os.environ["HF_HUB_OFFLINE"] = "1"
        try:
            _reverb_tts_instance = TTS.from_pretrained()
        except Exception:
            if prev_offline is None:
                os.environ.pop("HF_HUB_OFFLINE", None)
            else:
                os.environ["HF_HUB_OFFLINE"] = prev_offline
            _reverb_tts_instance = TTS.from_pretrained()
            os.environ["HF_HUB_OFFLINE"] = "1"
        return _reverb_tts_instance


def _encode_wav_bytes(audio_array, sample_rate: int) -> bytes:
    import soundfile as sf  # type: ignore

    buf = io.BytesIO()
    sf.write(buf, audio_array, sample_rate, format="WAV")
    return buf.getvalue()


def _split_into_chunks(text: str, max_chars: int = 1500) -> list[str]:
    cleaned = re.sub(r"\s+", " ", text or "").strip()
    if not cleaned:
        return []
    sentences = re.split(r"(?<=[.!?।])\s+", cleaned)
    chunks: list[str] = []
    current = ""
    for sent in sentences:
        if len(sent) > max_chars:
            if current:
                chunks.append(current)
                current = ""
            words = sent.split(" ")
            buf = ""
            for w in words:
                if len(buf) + len(w) + 1 > max_chars and buf:
                    chunks.append(buf)
                    buf = w
                else:
                    buf = f"{buf} {w}".strip()
            if buf:
                chunks.append(buf)
        elif len(current) + len(sent) + 1 > max_chars and current:
            chunks.append(current)
            current = sent
        else:
            current = f"{current} {sent}".strip()
    if current:
        chunks.append(current)
    return chunks


def _generate_concatenated_audio(
    tts,
    chunks: list[str],
    voice,
    language: str,
    on_progress: Callable[[int, int], None] | None = None,
):
    import time
    import torch

    t0 = time.perf_counter()
    sr = int(getattr(tts, "sample_rate", 24000))
    pause = np.zeros(int(sr * 0.18), dtype=np.float32)
    parts: list[np.ndarray] = []
    total = max(1, len(chunks))
    with _reverb_infer_lock, torch.inference_mode():
        for idx, part_text in enumerate(chunks):
            arr = tts.generate(
                part_text,
                voice,
                language=language or "en",
                steps=8,
                remasking=True,
            )
            np_arr = np.asarray(arr, dtype=np.float32).reshape(-1)
            parts.append(np_arr)
            if idx < len(chunks) - 1:
                parts.append(pause)
            if on_progress is not None:
                on_progress(idx + 1, total)
    combined = np.concatenate(parts) if parts else np.zeros(sr, dtype=np.float32)
    duration_seconds = max(1, int(round(len(combined) / sr)))
    wav_bytes = _encode_wav_bytes(combined, sr)
    print(f"[Reverb-TTS] Synthesized {len(chunks)} chunk(s), {duration_seconds}s audio in {time.perf_counter() - t0:.1f}s", flush=True)
    return wav_bytes, duration_seconds


def _resolve_preset_name(tts, voice_id: str) -> str:
    opt = REVERB_VOICE_MAP.get(voice_id)
    desired = opt["preset"] if opt else voice_id
    try:
        presets = list(tts.preset_voices())
    except Exception:
        presets = []
    if not presets:
        return desired
    if desired in presets:
        return desired
    norm_desired = desired.lower().replace(" ", "_").replace("·", "_")
    for p in presets:
        if str(p).lower().replace(" ", "_") == norm_desired:
            return str(p)
    idx = next((i for i, v in enumerate(REVERB_VOICE_OPTIONS) if v["id"] == voice_id), 0)
    if 0 <= idx < len(presets):
        return str(presets[idx])
    return str(presets[0])


def _synth_reverb_preset_sync(text: str, voice_id: str, language: str) -> TtsAudioChunk:
    chunks = _split_into_chunks(text)
    if not chunks:
        raise BadRequest("No narratable text provided.")
    tts = _get_reverb_tts()
    preset_name = _resolve_preset_name(tts, voice_id)
    voice = _PRESET_VOICE_CACHE.get(preset_name)
    if voice is None:
        voice = tts.preset_voice(preset_name)
        _PRESET_VOICE_CACHE[preset_name] = voice
    wav_bytes, duration_seconds = _generate_concatenated_audio(
        tts, chunks, voice, language or "en"
    )
    return TtsAudioChunk(
        audio_bytes=wav_bytes,
        duration_seconds=duration_seconds,
        content_type="audio/wav",
    )


def _analyze_fast_clone_profile_sync(
    ref_audio_bytes: bytes,
    ref_ext: str,
    ref_text: str,
    language: str,
) -> dict[str, object]:
    """Extract speaker pitch & speaking-rate profile in <0.1s for CPU-fast cloning."""
    import io
    import wave
    import numpy as np

    if not ref_audio_bytes:
        raise BadRequest("Reference voice recording is empty.")
    if not ref_text.strip():
        raise BadRequest("Reference transcript text is required for voice cloning.")

    f0_hz = 140.0
    voiced_secs = max(1.5, len(ref_text.split()) / 2.4)
    try:
        with wave.open(io.BytesIO(ref_audio_bytes), "rb") as wf:
            sr = wf.getframerate() or 16000
            n_ch = wf.getnchannels() or 1
            raw = wf.readframes(wf.getnframes())
        samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
        if n_ch > 1:
            samples = samples.reshape(-1, n_ch).mean(axis=1)
        frame_len = max(256, int(sr * 0.04))
        hop = max(128, int(sr * 0.02))
        f0_estimates: list[float] = []
        voiced_frames = 0
        min_lag = max(1, int(sr / 320))
        max_lag = max(min_lag + 1, int(sr / 75))
        for start in range(0, max(0, len(samples) - frame_len), hop):
            frame = samples[start : start + frame_len]
            rms = float(np.sqrt(np.mean(frame * frame)))
            if rms < 0.015:
                continue
            voiced_frames += 1
            frame = frame - np.mean(frame)
            ac = np.correlate(frame, frame, mode="full")[len(frame) - 1 :]
            if len(ac) > max_lag and ac[0] > 1e-6:
                seg = ac[min_lag:max_lag]
                peak_idx = int(np.argmax(seg))
                if seg[peak_idx] > 0.35 * ac[0]:
                    f0_estimates.append(float(sr) / float(min_lag + peak_idx))
        if f0_estimates:
            f0_hz = float(np.median(f0_estimates))
        if voiced_frames > 5:
            voiced_secs = max(1.0, voiced_frames * (hop / float(sr)))
    except Exception:
        # Non-WAV upload or silent sample: use balanced defaults
        pass

    is_female = f0_hz >= 165.0
    if is_female:
        base_voice = "en-IN-NeerjaExpressiveNeural"
        base_f0 = 205.0
    else:
        base_voice = "en-IN-PrabhatNeural"
        base_f0 = 125.0

    # Compute subtle pitch offset in Hz (clamped -25Hz..+25Hz)
    pitch_delta = int(max(-25, min(25, round((f0_hz - base_f0) * 0.45))))
    pitch_str = f"{pitch_delta:+d}Hz"

    words = max(1, len(ref_text.split()))
    wps = words / voiced_secs
    rate_pct = int(max(-16, min(16, round(((wps - 2.4) / 2.4) * 35))))
    rate_str = f"{rate_pct:+d}%"

    return {
        "fast_clone": True,
        "edge_voice": base_voice,
        "pitch": pitch_str,
        "rate": rate_str,
        "language": language or "en",
    }


def _prepare_audio_for_reverb(src_path: str) -> tuple[str, str | None]:
    """Return a path readable by soundfile, transcoding via ffmpeg if needed.

    Returns ``(readable_path, extra_temp_wav_to_cleanup)``.
    """
    import soundfile as sf

    try:
        sf.info(src_path)
        return src_path, None
    except Exception:
        pass

    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        raise BadRequest(
            "Unsupported audio format (ffmpeg is not available to convert it). "
            "Please upload a WAV, FLAC, or OGG file."
        )

    with tempfile.NamedTemporaryFile(delete=False, suffix=".wav") as wav_tmp:
        wav_path = wav_tmp.name

    proc = subprocess.run(
        [
            ffmpeg_bin,
            "-y",
            "-i",
            src_path,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "24000",
            "-c:a",
            "pcm_s16le",
            wav_path,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0 or not Path(wav_path).exists() or Path(wav_path).stat().st_size == 0:
        try:
            Path(wav_path).unlink(missing_ok=True)
        except OSError:
            pass
        raise BadRequest(
            "Could not decode the uploaded voice recording. Please try a WAV, MP3, M4A, or WebM file."
        )
    return wav_path, wav_path


def _generate_pocket_audio(
    model,
    chunks: list[str],
    voice_state: dict,
    on_progress: Callable[[int, int], None] | None = None,
):
    import time
    import torch

    t0 = time.perf_counter()
    sr = int(getattr(model, "sample_rate", 24000))
    pause = np.zeros(int(sr * 0.18), dtype=np.float32)
    parts: list[np.ndarray] = []
    total = max(1, len(chunks))
    with _pocket_infer_lock:
        for idx, part_text in enumerate(chunks):
            tensor = model.generate_audio(voice_state, part_text, copy_state=True)
            np_arr = tensor.detach().cpu().numpy().astype(np.float32).reshape(-1)
            parts.append(np_arr)
            if idx < len(chunks) - 1:
                parts.append(pause)
            if on_progress is not None:
                on_progress(idx + 1, total)
    combined = np.concatenate(parts) if parts else np.zeros(sr, dtype=np.float32)
    duration_seconds = max(1, int(round(len(combined) / sr)))
    wav_bytes = _encode_wav_bytes(combined, sr)
    print(
        f"[Pocket-TTS] Synthesized {len(chunks)} chunk(s), {duration_seconds}s audio in {time.perf_counter() - t0:.1f}s",
        flush=True,
    )
    return wav_bytes, duration_seconds


def extract_reverb_clone_voice_sync(
    ref_audio_bytes: bytes,
    ref_ext: str,
    ref_text: str,
    language: str,
    on_stage: Callable[[int, str], None] | None = None,
) -> object:
    if not ref_audio_bytes:
        raise BadRequest("Reference voice recording is empty.")
    if not ref_text.strip():
        raise BadRequest("Reference transcript text is required for voice cloning.")

    if on_stage is not None:
        on_stage(10, "Preparing voice engine...")

    pocket = _get_pocket_tts()
    suffix = ref_ext if ref_ext.startswith(".") else f".{ref_ext or 'wav'}"
    tmp_path: str | None = None
    converted_wav_path: str | None = None
    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(ref_audio_bytes)
            tmp_path = tmp.name
        if on_stage is not None:
            on_stage(20, "Analyzing your voice sample...")
        audio_path, converted_wav_path = _prepare_audio_for_reverb(tmp_path)
        if pocket is not None:
            raw_state = pocket.get_state_for_audio_prompt(audio_path, truncate=True)
            state = {
                k: {sk: (sv.detach().clone() if hasattr(sv, "detach") else sv) for sk, sv in v.items()}
                for k, v in raw_state.items()
            }
            voice_obj: object = {"engine": "pocket_tts", "state": state}
        else:
            tts = _get_reverb_tts()
            voice_obj = tts.voice(
                audio=audio_path,
                text=ref_text.strip(),
                language=language or "en",
            )
        if on_stage is not None:
            on_stage(32, "Voice profile ready")
        return voice_obj
    finally:
        # Immediately vanish the user's raw reference voice recording
        for p in (tmp_path, converted_wav_path):
            if p:
                try:
                    Path(p).unlink(missing_ok=True)
                except OSError:
                    pass


def synthesize_with_reverb_voice_sync(
    text: str,
    voice_obj: object,
    language: str,
    on_progress: Callable[[int, int], None] | None = None,
) -> TtsAudioChunk:
    chunks = _split_into_chunks(text, max_chars=450)
    if not chunks:
        raise BadRequest("No narratable text provided.")
    if isinstance(voice_obj, dict) and voice_obj.get("engine") == "pocket_tts":
        pocket = _get_pocket_tts()
        if pocket is None:
            raise ServiceUnavailable(
                "Pocket-TTS voice cloning is not available in this session. Please re-clone your voice."
            )
        wav_bytes, duration_seconds = _generate_pocket_audio(
            pocket, chunks, voice_obj["state"], on_progress=on_progress
        )
    else:
        tts = _get_reverb_tts()
        wav_bytes, duration_seconds = _generate_concatenated_audio(
            tts, chunks, voice_obj, language or "en", on_progress=on_progress
        )
    return TtsAudioChunk(
        audio_bytes=wav_bytes,
        duration_seconds=duration_seconds,
        content_type="audio/wav",
    )


def _synth_reverb_clone_sync(
    text: str,
    ref_audio_bytes: bytes,
    ref_ext: str,
    ref_text: str,
    language: str,
) -> TtsAudioChunk:
    voice = extract_reverb_clone_voice_sync(
        ref_audio_bytes, ref_ext, ref_text, language
    )
    return synthesize_with_reverb_voice_sync(text, voice, language)


def _synth_reverb_batch_sync(
    items: list[tuple[str, str]], language: str
) -> list[TtsAudioChunk]:
    import time
    import torch

    if not items:
        return []
    t0 = time.perf_counter()
    tts = _get_reverb_tts()
    sr = int(getattr(tts, "sample_rate", 24000))
    texts: list[str] = []
    voices: list[object] = []
    langs: list[str] = []
    for text, voice_id in items:
        cleaned = re.sub(r"\s+", " ", text or "").strip() or "End of chapter."
        preset_name = _resolve_preset_name(tts, voice_id)
        voice = _PRESET_VOICE_CACHE.get(preset_name)
        if voice is None:
            voice = tts.preset_voice(preset_name)
            _PRESET_VOICE_CACHE[preset_name] = voice
        texts.append(cleaned)
        voices.append(voice)
        langs.append(language or "en")

    with _reverb_infer_lock, torch.inference_mode():
        arrays = tts.generate(
            texts,
            voices,
            langs,
            steps=4,
            remasking=False,
        )

    out: list[TtsAudioChunk] = []
    for arr in arrays:
        np_arr = np.asarray(arr, dtype=np.float32).reshape(-1)
        dur = max(1, int(round(len(np_arr) / sr)))
        out.append(
            TtsAudioChunk(
                audio_bytes=_encode_wav_bytes(np_arr, sr),
                duration_seconds=dur,
                content_type="audio/wav",
            )
        )
    print(
        f"[Reverb-TTS] Batch synthesized {len(out)} pages in {time.perf_counter() - t0:.1f}s",
        flush=True,
    )
    return out


_EDGE_VOICE_PROFILES: dict[str, dict[str, str]] = {
    "female_narrator": {
        "voice": "en-US-AvaMultilingualNeural",
        "rate": "+0%",
        "pitch": "+0Hz",
        "volume": "+0%",
    },
    "female_whisper": {
        "voice": "en-US-EmmaNeural",
        "rate": "-12%",
        "pitch": "-2Hz",
        "volume": "-25%",
    },
    "male_angry": {
        "voice": "en-US-GuyNeural",
        "rate": "+8%",
        "pitch": "-8Hz",
        "volume": "+10%",
    },
    "male_narrator_1": {
        "voice": "en-US-AndrewMultilingualNeural",
        "rate": "+0%",
        "pitch": "+0Hz",
        "volume": "+0%",
    },
    "male_narrator_2": {
        "voice": "en-US-BrianMultilingualNeural",
        "rate": "-5%",
        "pitch": "-10Hz",
        "volume": "+0%",
    },
    "mihika": {
        "voice": "hi-IN-SwaraNeural",
        "rate": "+0%",
        "pitch": "+0Hz",
        "volume": "+0%",
    },
    "kathan": {
        "voice": "hi-IN-MadhurNeural",
        "rate": "+0%",
        "pitch": "+0Hz",
        "volume": "+0%",
    },
}


async def _synth_edge_tts_async(text: str, voice_id: str) -> TtsAudioChunk:
    import edge_tts  # type: ignore

    cleaned = re.sub(r"\s+", " ", text or "").strip() or "End of chapter."
    prof = _EDGE_VOICE_PROFILES.get(voice_id, _EDGE_VOICE_PROFILES["female_narrator"])
    comm = edge_tts.Communicate(
        cleaned,
        voice=prof["voice"],
        rate=prof["rate"],
        pitch=prof["pitch"],
        volume=prof["volume"],
    )
    buf = bytearray()
    async for msg in comm.stream():
        if msg["type"] == "audio":
            buf.extend(msg["data"])
    if not buf:
        raise ExternalServiceError("Edge-TTS returned empty audio stream.")
    word_count = max(1, len(cleaned.split()))
    approx_dur = max(1, int(round(word_count / 2.5)))
    return TtsAudioChunk(
        audio_bytes=bytes(buf),
        duration_seconds=approx_dur,
        content_type="audio/mpeg",
    )


async def synthesize_speech_batch(
    items: list[tuple[str, str]], *, language: str = "en"
) -> list[TtsAudioChunk]:
    """Batch-synthesize multiple (text, voice_id) items concurrently with natural neural voices."""
    sem = asyncio.Semaphore(4)

    async def _one(text: str, voice_id: str) -> TtsAudioChunk:
        async with sem:
            return await synthesize_speech(text, voice_id=voice_id, language=language)

    return list(await asyncio.gather(*(_one(t, v) for t, v in items)))


def _synth_speechify_sync(text: str, voice_id: str) -> TtsAudioChunk:
    import base64
    from app.core.config import get_settings

    token = get_settings().speechify_api_token
    if not token:
        raise ServiceUnavailable(
            "Speechify API key is not configured (SPICHYFY_KEY / SPEECHIFY_KEY in .env)."
        )
    try:
        from speechify import Speechify  # type: ignore
    except ImportError as exc:
        raise ServiceUnavailable("speechify-api package is not installed.") from exc

    safe_voice = voice_id if voice_id in SPEECHIFY_HINDI_VOICE_IDS else "mihika"
    cleaned = re.sub(r"\s+", " ", text or "").strip() or "अध्याय समाप्त।"
    chunks = _split_into_chunks(cleaned, max_chars=1600)
    client = Speechify(token=token)

    if len(chunks) <= 1:
        res = client.audio.speech(
            input=chunks[0],
            voice_id=safe_voice,
            model="simba-3.5",
            language="hi-IN",
            audio_format="mp3",
        )
        audio_bytes = base64.b64decode(res.audio_data)
        word_count = max(1, len(cleaned.split()))
        approx_dur = max(1, int(round(word_count / 2.3)))
        return TtsAudioChunk(
            audio_bytes=audio_bytes,
            duration_seconds=approx_dur,
            content_type="audio/mpeg",
        )

    import soundfile as sf  # type: ignore

    parts: list[np.ndarray] = []
    sr = 24000
    for part in chunks:
        res = client.audio.speech(
            input=part,
            voice_id=safe_voice,
            model="simba-3.5",
            language="hi-IN",
            audio_format="wav",
        )
        wav_raw = base64.b64decode(res.audio_data)
        arr, part_sr = sf.read(io.BytesIO(wav_raw), dtype="float32")
        sr = int(part_sr)
        parts.append(np.asarray(arr, dtype=np.float32).reshape(-1))
        parts.append(np.zeros(int(sr * 0.18), dtype=np.float32))
    combined = np.concatenate(parts) if parts else np.zeros(sr, dtype=np.float32)
    dur = max(1, int(round(len(combined) / sr)))
    return TtsAudioChunk(
        audio_bytes=_encode_wav_bytes(combined, sr),
        duration_seconds=dur,
        content_type="audio/wav",
    )


_SPEECHIFY_COOLDOWN_UNTIL: float = 0.0


async def synthesize_speech(
    text: str, *, voice_id: str = "female_narrator", language: str = "en"
) -> TtsAudioChunk:
    """Synthesize speech using Speechify for Hindi (with Edge-TTS Hindi fallback) or Edge-TTS for English."""
    global _SPEECHIFY_COOLDOWN_UNTIL
    if (language or "").lower().startswith("hi") or voice_id in SPEECHIFY_HINDI_VOICE_IDS:
        safe_voice = voice_id if voice_id in SPEECHIFY_HINDI_VOICE_IDS else "mihika"
        import time

        if time.time() >= _SPEECHIFY_COOLDOWN_UNTIL:
            try:
                return await asyncio.to_thread(_synth_speechify_sync, text, safe_voice)
            except Exception as exc:
                err_s = str(exc).lower()
                if "402" in err_s or "payment_required" in err_s or "insufficient credits" in err_s:
                    _SPEECHIFY_COOLDOWN_UNTIL = time.time() + 600
        for attempt in range(2):
            try:
                return await _synth_edge_tts_async(text, safe_voice)
            except Exception:
                if attempt == 0:
                    await asyncio.sleep(0.35)
        raise ExternalServiceError("Unable to synthesize Hindi narration right now.")

    for attempt in range(2):
        try:
            return await _synth_edge_tts_async(text, voice_id)
        except Exception:
            if attempt == 0:
                await asyncio.sleep(0.35)
    try:
        return await asyncio.to_thread(_synth_reverb_preset_sync, text, voice_id, language)
    except ServiceUnavailable:
        api_key = os.getenv("TTS_API_KEY", "").strip()
        if not api_key:
            raise

    api_key = os.getenv("TTS_API_KEY", "").strip()
    base_url = os.getenv("TTS_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("TTS_MODEL", "tts-1")

    async with httpx.AsyncClient(timeout=60.0) as client:
        try:
            resp = await client.post(
                f"{base_url}/audio/speech",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "input": text,
                    "voice": voice_id,
                    "response_format": "mp3",
                },
            )
        except httpx.HTTPError as exc:
            raise ExternalServiceError("TTS provider request failed") from exc

    if resp.status_code >= 400:
        raise ExternalServiceError("TTS provider returned an error")

    approx_seconds = max(1, int(len(text.split()) / 2.5))
    return TtsAudioChunk(
        audio_bytes=resp.content,
        duration_seconds=approx_seconds,
        content_type="audio/mpeg",
    )


async def synthesize_cloned_speech(
    text: str,
    *,
    ref_audio_bytes: bytes,
    ref_ext: str = "wav",
    ref_text: str,
    language: str = "en",
) -> TtsAudioChunk:
    """One-shot voice cloning using Reverb-TTS; deletes reference audio immediately."""
    return await asyncio.to_thread(
        _synth_reverb_clone_sync, text, ref_audio_bytes, ref_ext, ref_text, language
    )


async def extract_reverb_clone_voice(
    *,
    ref_audio_bytes: bytes,
    ref_ext: str = "wav",
    ref_text: str,
    language: str = "en",
    on_stage: Callable[[int, str], None] | None = None,
) -> object:
    """Extract speaker voice embedding and immediately delete raw reference audio."""
    return await asyncio.to_thread(
        extract_reverb_clone_voice_sync,
        ref_audio_bytes,
        ref_ext,
        ref_text,
        language,
        on_stage,
    )


async def synthesize_with_reverb_voice(
    text: str,
    *,
    voice_obj: object,
    language: str = "en",
    on_progress: Callable[[int, int], None] | None = None,
) -> TtsAudioChunk:
    """Synthesize speech using a cached Reverb-TTS voice embedding."""
    return await asyncio.to_thread(
        synthesize_with_reverb_voice_sync,
        text,
        voice_obj,
        language,
        on_progress,
    )
