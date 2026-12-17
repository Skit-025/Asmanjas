# On-Device Speech Recognition

- **Engine:** `@huggingface/transformers` running `Xenova/whisper-tiny` (quantized `q8`) inside a dedicated Web Worker (`frontend/src/workers/whisperWorker.ts`).
- **Acceleration & Caching:** Uses WebGPU when available with automatic WASM fallback; model weights are cached in the browser's Cache/IndexedDB storage after first download.
- **Privacy Guarantee:** Audio captured via `navigator.mediaDevices.getUserMedia` is resampled locally to 16 kHz PCM and transcribed in-browser. No audio is ever uploaded. Only text is sent to `/api/v1/ai/fix-transcript` if the user's `ai_enabled` setting is `true`.
