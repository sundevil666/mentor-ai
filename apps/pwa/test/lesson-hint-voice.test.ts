import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readHintVoice, saveHintVoice } from '../src/services/lesson-hint-voice.js';

test('lesson hints default to Bella and persist independently of the book voice', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map([['mentor-ai:reader-voice', 'am_michael']]);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: storage.get.bind(storage), setItem: storage.set.bind(storage) },
  });
  try {
    assert.equal(readHintVoice(), 'bella');
    saveHintVoice('original');
    assert.equal(readHintVoice(), 'original');
    saveHintVoice('bella');
    assert.equal(readHintVoice(), 'bella');
    assert.equal(storage.get('mentor-ai:reader-voice'), 'am_michael');
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});
