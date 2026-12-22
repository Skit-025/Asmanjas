import { useEffect, useRef, useState } from "react";

import {
  REVERB_VOICE_OPTIONS,
  SPEECHIFY_HINDI_VOICE_OPTIONS,
} from "../../api/audiobooks";
import { Button } from "../common/Button";

export interface VoiceSelectorPanelProps {
  selectedVoice: string;
  onSelectVoice: (voiceId: string) => void;
  language?: string;
  allowClone?: boolean;
  isCloneMode: boolean;
  onToggleCloneMode: (enabled: boolean) => void;
  refAudio: File | Blob | null;
  onChangeRefAudio: (file: File | Blob | null) => void;
  refText: string;
  onChangeRefText: (text: string) => void;
}

function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

const PCM_WORKLET_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      const copy = new Float32Array(input[0]);
      this.port.postMessage(copy, [copy.buffer]);
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
`;

export function VoiceSelectorPanel({
  selectedVoice,
  onSelectVoice,
  language = "en",
  allowClone = true,
  isCloneMode,
  onToggleCloneMode,
  refAudio,
  onChangeRefAudio,
  refText,
  onChangeRefText,
}: VoiceSelectorPanelProps) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaChunksRef = useRef<Blob[]>([]);
  const pcmChunksRef = useRef<Float32Array[]>([]);

  const cleanupRecordingNodes = () => {
    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    if (silentGainRef.current) {
      silentGainRef.current.disconnect();
      silentGainRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      cleanupRecordingNodes();
    };
  }, []);

  const stopRecording = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    const sampleRate = audioCtxRef.current?.sampleRate ?? 16000;
    const chunks = pcmChunksRef.current;
    cleanupRecordingNodes();
    if (chunks.length > 0) {
      const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Float32Array(totalLength);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      const wavBlob = encodeWav(merged, sampleRate);
      const wavFile = new File([wavBlob], "voice-sample.wav", {
        type: "audio/wav",
      });
      onChangeRefAudio(wavFile);
    }
    pcmChunksRef.current = [];
    setRecording(false);
  };

  const startRecording = async () => {
    setRecError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;

      if (AudioCtx && "audioWorklet" in AudioCtx.prototype) {
        const ctx = new AudioCtx();
        const workletBlob = new Blob([PCM_WORKLET_CODE], {
          type: "application/javascript",
        });
        const workletUrl = URL.createObjectURL(workletBlob);
        try {
          await ctx.audioWorklet.addModule(workletUrl);
        } finally {
          URL.revokeObjectURL(workletUrl);
        }

        const source = ctx.createMediaStreamSource(stream);
        const workletNode = new AudioWorkletNode(ctx, "pcm-capture-processor");
        const silentGain = ctx.createGain();
        silentGain.gain.value = 0;

        pcmChunksRef.current = [];
        workletNode.port.onmessage = (ev: MessageEvent<Float32Array>) => {
          if (ev.data instanceof Float32Array) {
            pcmChunksRef.current.push(ev.data);
          }
        };

        source.connect(workletNode);
        workletNode.connect(silentGain);
        silentGain.connect(ctx.destination);

        streamRef.current = stream;
        audioCtxRef.current = ctx;
        sourceNodeRef.current = source;
        workletNodeRef.current = workletNode;
        silentGainRef.current = silentGain;
      } else {
        const recorder = new MediaRecorder(stream);
        mediaChunksRef.current = [];
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) mediaChunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          const mime = recorder.mimeType || "audio/webm";
          const ext = mime.includes("ogg") ? "ogg" : mime.includes("mp4") ? "m4a" : "webm";
          const blob = new Blob(mediaChunksRef.current, { type: mime });
          if (blob.size > 0) {
            onChangeRefAudio(new File([blob], `voice-sample.${ext}`, { type: mime }));
          }
          mediaChunksRef.current = [];
          mediaRecorderRef.current = null;
          cleanupRecordingNodes();
        };
        streamRef.current = stream;
        mediaRecorderRef.current = recorder;
        recorder.start(250);
      }

      setRecording(true);
      setSeconds(0);
      let elapsed = 0;
      timerRef.current = window.setInterval(() => {
        elapsed += 1;
        setSeconds(elapsed);
        if (elapsed >= 30) {
          stopRecording();
        }
      }, 1000);
    } catch {
      cleanupRecordingNodes();
      setRecError("Microphone permission denied or unavailable.");
    }
  };

  const isHindi = language.toLowerCase().startsWith("hi");
  const voiceList = isHindi ? SPEECHIFY_HINDI_VOICE_OPTIONS : REVERB_VOICE_OPTIONS;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-bg p-3.5">
      <div className="flex flex-wrap gap-2">
        {voiceList.map((v) => {
          const active = !isCloneMode && selectedVoice === v.id;
          return (
            <button
              key={v.id}
              type="button"
              onClick={() => {
                onToggleCloneMode(false);
                onSelectVoice(v.id);
              }}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? "border-accent bg-accent text-white"
                  : "border-border bg-surface text-ink hover:border-accent/60"
              }`}
            >
              {v.label}
            </button>
          );
        })}
        {allowClone && !isHindi ? (
          <button
            type="button"
            onClick={() => onToggleCloneMode(true)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              isCloneMode
                ? "border-accent bg-accent text-white"
                : "border-border bg-surface text-ink hover:border-accent/60"
            }`}
          >
            Clone My Voice (30s)
          </button>
        ) : null}
      </div>

      {allowClone && isCloneMode ? (
        <div className="space-y-2.5 border-t border-border pt-3">
          <p className="text-[11px] leading-relaxed text-ink-muted">
            Record or upload up to a 30-second voice clip and type the exact
            words spoken. Your recording is used once to clone and immediately
            deleted (cloned playback lasts 3 hours).
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {recording ? (
              <Button
                type="button"
                size="sm"
                variant="danger"
                onClick={stopRecording}
              >
                Stop ({seconds}s / 30s)
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => void startRecording()}
              >
                Record Voice (up to 30s)
              </Button>
            )}
            <label className="cursor-pointer rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-accent">
              Upload Clip
              <input
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) =>
                  onChangeRefAudio(e.target.files?.[0] ?? null)
                }
              />
            </label>
            {refAudio ? (
              <span className="text-xs font-medium text-success">
                Voice clip ready ({Math.max(1, Math.round(refAudio.size / 1024))} KB)
              </span>
            ) : null}
          </div>
          {recError ? <p className="text-xs text-danger">{recError}</p> : null}
          <input
            type="text"
            value={refText}
            onChange={(e) => onChangeRefText(e.target.value)}
            placeholder="Exact transcript of what you said in the 10s clip..."
            className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-xs text-ink"
          />
        </div>
      ) : null}
    </div>
  );
}
