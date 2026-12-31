import { KokoroTTS } from 'kokoro-js';

let model: KokoroTTS | undefined;
type Request = { id: number; text: string; voice: keyof KokoroTTS['voices'] };
let pending: Request | undefined;
let busy = false;

// Only synthesize the latest selection when the reader taps several words.
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  pending = data;
  if (busy) return;
  busy = true;
  while (pending) {
    const { id, text, voice } = pending;
    pending = undefined;
    try {
      model ??= await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype: 'q8', device: 'wasm',
      });
      if (pending) continue;
      self.postMessage({ id, generating: true });
      const result = await model.generate(text, { voice });
      self.postMessage({ id, samples: result.audio, rate: result.sampling_rate });
    } catch {
      self.postMessage({ id, failed: true });
    }
  }
  busy = false;
};
