import { pipeline } from "@huggingface/transformers";

type ProgressPayload = {
  status?: string;
  file?: string;
  progress?: number;
};

type WorkerRequest =
  | { type: "load"; modelId?: string }
  | { type: "transcribe"; audio: Float32Array; language?: string; isFinal?: boolean };

const DEFAULT_MODEL = "Xenova/whisper-tiny";

type AsrCallable = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text?: string } | Array<{ text?: string }>>;

let recognizer: AsrCallable | null = null;

async function ensureLoaded(modelId: string): Promise<AsrCallable> {
  if (recognizer) {
    return recognizer;
  }

  const hasWebGpu = typeof navigator !== "undefined" && "gpu" in navigator;
  const pipe = await pipeline("automatic-speech-recognition", modelId, {
    dtype: "q8",
    device: hasWebGpu ? "webgpu" : "wasm",
    progress_callback: (info: ProgressPayload) => {
      self.postMessage({
        type: "progress",
        status: info.status ?? "loading",
        file: info.file ?? "",
        progress: typeof info.progress === "number" ? info.progress : 0,
      });
    },
  });

  recognizer = pipe as unknown as AsrCallable;
  return recognizer;
}

self.addEventListener("message", async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  if (msg.type === "load") {
    try {
      await ensureLoaded(msg.modelId ?? DEFAULT_MODEL);
      self.postMessage({ type: "ready" });
    } catch (err) {
      self.postMessage({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Failed to download speech recognition model.",
      });
    }
    return;
  }

  if (msg.type === "transcribe") {
    try {
      const asr = await ensureLoaded(DEFAULT_MODEL);
      const output = await asr(msg.audio, {
        chunk_length_s: 30,
        stride_length_s: 5,
        language: msg.language ?? "english",
        task: "transcribe",
      });
      const text = Array.isArray(output)
        ? output.map((o) => o.text ?? "").join(" ").trim()
        : (output.text ?? "").trim();

      self.postMessage({
        type: msg.isFinal ? "final" : "partial",
        text,
      });
    } catch (err) {
      self.postMessage({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "On-device transcription failed.",
      });
    }
  }
});
