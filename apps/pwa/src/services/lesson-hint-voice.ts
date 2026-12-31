import { parseSpeechSegments, speakWithPreferredVoice, stopSpeech, type SpeechPlaybackHandlers } from './speech-synthesis.js';

const key = 'mentor-ai:lesson-hint-voice';
export type HintVoice = 'bella' | 'original';
export function readHintVoice(): HintVoice {
  return typeof localStorage !== 'undefined' && localStorage.getItem(key) === 'original' ? 'original' : 'bella';
}
export function saveHintVoice(value: HintVoice) {
  releaseHintVoice();
  localStorage.setItem(key, value);
}

let worker: Worker | undefined;
let current: { text: string; audio: Promise<Blob>; cancel: () => void } | undefined;
let sequence = 0;

export function releaseHintVoice() {
  stopSpeech();
  current?.cancel();
  current = undefined;
  worker?.terminate();
  worker = undefined;
}

function bellaClip(text: string) {
  if (current?.text === text) return current.audio;
  current?.cancel();
  const id = ++sequence;
  let cancel = () => {};
  const audio = new Promise<Blob>((resolve, reject) => {
    const engine = worker ??= new Worker(new URL('./reader-kokoro.worker.ts', import.meta.url), { type: 'module' });
    engine.onerror = () => {
      engine.terminate();
      if (worker === engine) worker = undefined;
      reject(new Error('Could not load Kokoro.'));
    };
    engine.onmessage = ({ data }) => {
      if (data.id !== id) return;
      if (data.wav instanceof Blob) resolve(data.wav);
      else reject(new Error('Could not prepare Bella audio.'));
    };
    const phrase = parseSpeechSegments(text).map(segment => segment.text).join('\n');
    engine.postMessage({ id, text: phrase, voice: 'af_bella', wav: true });
    cancel = () => reject(new Error('Hint changed.'));
  });
  current = { text, audio, cancel };
  void audio.catch(() => { if (current?.audio === audio) current = undefined; });
  return audio;
}

export function prepareHint(text: string) {
  if (text.trim() && readHintVoice() === 'bella') void bellaClip(text.trim());
}

export function playHint(text: string, handlers: SpeechPlaybackHandlers = {}) {
  return speakWithPreferredVoice(text, handlers, readHintVoice() === 'bella' ? bellaClip : undefined);
}
