import { KokoroTTS } from 'kokoro-js';

let model: KokoroTTS | undefined;
type Request = { id: number; warmup?: boolean; wav?: boolean; text?: string; voice: keyof KokoroTTS['voices'] };
let pending: Request | undefined;
let busy = false;
const clips = new Map<string, { samples: Float32Array; rate: number }>();
const prepared = new Set<Request['voice']>();

// Only synthesize the latest selection when the reader taps several words.
self.onmessage = async ({ data }: MessageEvent<Request>) => {
  pending = data;
  if (busy) return;
  busy = true;
  while (pending) {
    const { id, text, voice, warmup, wav } = pending;
    pending = undefined;
    try {
      model ??= await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype: 'q8', device: 'wasm',
      });
      if (pending) continue;
      if (warmup) {
        // Initialize phonemization, voice weights and WASM without playing audio.
        if (!prepared.has(voice)) await model.generate('Hi', { voice });
        prepared.add(voice);
        self.postMessage({ id, ready: true });
        continue;
      }
      if (!text) throw new Error('Empty selection');
      if (wav) {
        const result = await model.generate(text, { voice });
        self.postMessage({ id, wav: result.toBlob() });
        continue;
      }
      const key = voice + ':' + text;
      let clip = clips.get(key);
      if (!clip) {
        const result = await model.generate(text, { voice });
        prepared.add(voice);
        clip = { samples: result.audio, rate: result.sampling_rate };
        // Keep at most 64 short clips (12 MiB) until the reader closes.
        if (clip.samples.byteLength <= 192 * 1024) {
          if (clips.size >= 64) clips.delete(clips.keys().next().value!);
          clips.set(key, clip);
        }
      }
      self.postMessage({ id, ...clip });
    } catch {
      self.postMessage({ id, failed: true });
    }
  }
  busy = false;
};
