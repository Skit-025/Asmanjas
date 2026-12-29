import { useCallback, useEffect, useRef, useState } from "react";

export type DictationStatus =
  | "idle"
  | "loading_model"
  | "listening"
  | "processing"
  | "stopped"
  | "error";

interface WorkerMessage {
  type: "progress" | "ready" | "partial" | "final" | "error";
  progress?: number;
  text?: string;
  message?: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function resampleTo16k(
  samples: Float32Array,
  sourceRate: number
): Float32Array {
  if (sourceRate === 16000) {
    return samples;
  }
  const ratio = sourceRate / 16000;
  const newLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const srcIdx = Math.min(samples.length - 1, Math.floor(i * ratio));
    result[i] = samples[srcIdx];
  }
  return result;
}

function concatChunks(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

const WORKLET_PROCESSOR_CODE = `
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(new Float32Array(input[0]));
    }
    return true;
  }
}
registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
`;

export function useDictation() {
  const [status, setStatus] = useState<DictationStatus>("idle");
  const [modelProgress, setModelProgress] = useState<number>(0);
  const [committedTranscript, setCommittedTranscript] = useState<string>("");
  const [interimTranscript, setInterimTranscript] = useState<string>("");
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const manualStopRef = useRef<boolean>(false);
  const committedRef = useRef<string>("");
  const interimRef = useRef<string>("");

  const workerRef = useRef<Worker | null>(null);
  const modelReadyRef = useRef<boolean>(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const timerRef = useRef<number | null>(null);
  const transcribeIntervalRef = useRef<number | null>(null);

  const transcript = [committedTranscript, interimTranscript]
    .filter((s) => s.trim().length > 0)
    .join(" ");

  const setTranscript = useCallback((val: string) => {
    committedRef.current = val;
    setCommittedTranscript(val);
    setInterimTranscript("");
  }, []);

  const cleanupAudio = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (transcribeIntervalRef.current !== null) {
      window.clearInterval(transcribeIntervalRef.current);
      transcribeIntervalRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }
    if (workletNodeRef.current) {
      workletNodeRef.current.disconnect();
      workletNodeRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      cleanupAudio();
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, [cleanupAudio]);

  const ensureWorker = useCallback((): Worker => {
    if (workerRef.current) {
      return workerRef.current;
    }
    const worker = new Worker(
      new URL("../workers/whisperWorker.ts", import.meta.url),
      { type: "module" }
    );
    worker.addEventListener("message", (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data;
      if (msg.type === "progress") {
        setModelProgress(Math.round(msg.progress ?? 0));
      } else if (msg.type === "ready") {
        modelReadyRef.current = true;
        setModelProgress(100);
      } else if (msg.type === "partial" && msg.text) {
        committedRef.current = msg.text;
        setCommittedTranscript(msg.text);
      } else if (msg.type === "final") {
        const finalText = msg.text ?? "";
        committedRef.current = finalText;
        setCommittedTranscript(finalText);
        setInterimTranscript("");
        setStatus("stopped");
      } else if (msg.type === "error") {
        cleanupAudio();
        setError(msg.message || "Speech recognition error.");
        setStatus("error");
      }
    });
    workerRef.current = worker;
    return worker;
  }, [cleanupAudio]);

  const start = useCallback(async () => {
    setError(null);
    committedRef.current = "";
    interimRef.current = "";
    setCommittedTranscript("");
    setInterimTranscript("");
    setElapsedSeconds(0);
    chunksRef.current = [];
    manualStopRef.current = false;

    const SpeechCtor = getSpeechRecognitionCtor();

    // Primary path: Direct browser SpeechRecognition (instant, real-time, zero ScriptProcessorNode)
    if (SpeechCtor) {
      try {
        const recognition = new SpeechCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = navigator.language || "en-US";

        recognition.onresult = (event: SpeechRecognitionEventLike) => {
          let newlyCommitted = "";
          let liveInterim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const piece = res[0]?.transcript ?? "";
            if (res.isFinal) {
              newlyCommitted += piece;
            } else {
              liveInterim += piece;
            }
          }
          if (newlyCommitted.trim()) {
            const next = [committedRef.current, newlyCommitted.trim()]
              .filter(Boolean)
              .join(" ");
            committedRef.current = next;
            setCommittedTranscript(next);
          }
          const trimmedInterim = liveInterim.trim();
          interimRef.current = trimmedInterim;
          setInterimTranscript(trimmedInterim);
        };

        recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
          if (event.error === "no-speech" || event.error === "aborted") {
            return;
          }
          if (
            event.error === "not-allowed" ||
            event.error === "service-not-allowed"
          ) {
            manualStopRef.current = true;
            cleanupAudio();
            setError("Microphone permission was denied. Please allow access and retry.");
            setStatus("error");
          } else if (event.error === "audio-capture") {
            manualStopRef.current = true;
            cleanupAudio();
            setError("No microphone was found on this device.");
            setStatus("error");
          }
        };

        recognition.onend = () => {
          if (!manualStopRef.current && recognitionRef.current) {
            try {
              recognitionRef.current.start();
              return;
            } catch {
              // Fall through to stopped
            }
          }
          setInterimTranscript("");
          setStatus((prev) => (prev === "error" ? "error" : "stopped"));
        };

        recognitionRef.current = recognition;
        recognition.start();
        setStatus("listening");
        timerRef.current = window.setInterval(() => {
          setElapsedSeconds((prev) => prev + 1);
        }, 1000);
        return;
      } catch {
        // Fall through to AudioWorklet + Whisper fallback
      }
    }

    // Fallback path: AudioWorkletNode + local Whisper worker (no ScriptProcessorNode)
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setError("Your browser does not support microphone recording.");
      setStatus("error");
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const domName = err instanceof DOMException ? err.name : "";
      if (domName === "NotAllowedError" || domName === "PermissionDeniedError") {
        setError("Microphone permission was denied. Please allow access and retry.");
      } else if (domName === "NotFoundError") {
        setError("No microphone was found on this device.");
      } else {
        setError("Unable to access microphone.");
      }
      setStatus("error");
      return;
    }

    streamRef.current = stream;
    const worker = ensureWorker();

    if (!modelReadyRef.current) {
      setStatus("loading_model");
      setModelProgress(0);
      await new Promise<void>((resolve, reject) => {
        const onMsg = (ev: MessageEvent<WorkerMessage>) => {
          if (ev.data.type === "ready") {
            worker.removeEventListener("message", onMsg);
            resolve();
          } else if (ev.data.type === "error") {
            worker.removeEventListener("message", onMsg);
            reject(new Error(ev.data.message || "Model download failed."));
          }
        };
        worker.addEventListener("message", onMsg);
        worker.postMessage({ type: "load" });
      }).catch((err: unknown) => {
        cleanupAudio();
        setError(
          err instanceof Error ? err.message : "Failed to load speech model."
        );
        setStatus("error");
        throw err;
      });
    }

    const audioCtx = new AudioContext();
    audioCtxRef.current = audioCtx;
    const blob = new Blob([WORKLET_PROCESSOR_CODE], {
      type: "application/javascript",
    });
    const workletUrl = URL.createObjectURL(blob);
    try {
      await audioCtx.audioWorklet.addModule(workletUrl);
    } finally {
      URL.revokeObjectURL(workletUrl);
    }

    const source = audioCtx.createMediaStreamSource(stream);
    const workletNode = new AudioWorkletNode(audioCtx, "pcm-capture-processor");
    workletNodeRef.current = workletNode;

    workletNode.port.onmessage = (ev: MessageEvent<Float32Array>) => {
      const resampled = resampleTo16k(ev.data, audioCtx.sampleRate);
      chunksRef.current.push(resampled);
    };

    source.connect(workletNode);
    workletNode.connect(audioCtx.destination);

    setStatus("listening");
    timerRef.current = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    transcribeIntervalRef.current = window.setInterval(() => {
      if (chunksRef.current.length > 0) {
        const merged = concatChunks(chunksRef.current);
        worker.postMessage({ type: "transcribe", audio: merged, isFinal: false });
      }
    }, 2500);
  }, [cleanupAudio, ensureWorker]);

  const stop = useCallback(() => {
    manualStopRef.current = true;
    if (recognitionRef.current) {
      cleanupAudio();
      if (interimRef.current.trim()) {
        const merged = [committedRef.current, interimRef.current.trim()]
          .filter(Boolean)
          .join(" ");
        committedRef.current = merged;
        setCommittedTranscript(merged);
      }
      interimRef.current = "";
      setInterimTranscript("");
      setStatus("stopped");
      return;
    }
    cleanupAudio();
    if (chunksRef.current.length === 0) {
      setStatus("stopped");
      return;
    }
    setStatus("processing");
    const worker = ensureWorker();
    const merged = concatChunks(chunksRef.current);
    worker.postMessage({ type: "transcribe", audio: merged, isFinal: true });
  }, [cleanupAudio, ensureWorker]);

  const reset = useCallback(() => {
    manualStopRef.current = true;
    cleanupAudio();
    chunksRef.current = [];
    committedRef.current = "";
    interimRef.current = "";
    setCommittedTranscript("");
    setInterimTranscript("");
    setElapsedSeconds(0);
    setError(null);
    setStatus("idle");
  }, [cleanupAudio]);

  return {
    status,
    modelProgress,
    committedTranscript,
    interimTranscript,
    transcript,
    setTranscript,
    elapsedSeconds,
    error,
    start,
    stop,
    reset,
  };
}
