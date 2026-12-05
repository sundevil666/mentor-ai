import assert from 'node:assert/strict';
import test from 'node:test';
import { createReaderVoiceMeter, sampleReaderVoice } from '../src/services/reader-voice-meter.js';

function feed(samples: Array<{ rms: number; band: number; count: number }>) {
  let state = createReaderVoiceMeter();
  let hearing = false;
  const levels: number[] = [];
  for (const [phase, sample] of samples.entries()) {
    for (let i = 0; i < sample.count; i += 1) {
      const result = sampleReaderVoice(state, sample.rms, sample.band, 50, phase === 0);
      state = result.state;
      hearing = result.hearing;
      levels.push(state.level);
    }
  }
  return { state, hearing, levels };
}

test('steady microphone noise leaves the reading animation still', () => {
  const result = feed([{ rms: 0.02, band: 30, count: 8 }, { rms: 0.02, band: 30, count: 30 }]);
  assert.equal(result.hearing, false);
  assert.equal(result.state.level, 0);
  assert.equal(result.state.flow, 0);
});

test('speech grows smoothly and bridges short syllable gaps', () => {
  let state = feed([{ rms: 0.006, band: 4, count: 8 }]).state;
  const levels: number[] = [];
  for (let i = 0; i < 16; i += 1) {
    const result = sampleReaderVoice(state, 0.065, 55, 50);
    state = result.state;
    levels.push(state.level);
  }
  assert.ok(levels[2]! > 0);
  assert.ok(levels.every((level, index) => index === 0 || level >= levels[index - 1]!));
  assert.ok(state.flow > 0.25);
  for (let i = 0; i < 2; i += 1) {
    const result = sampleReaderVoice(state, 0.006, 4, 50);
    state = result.state;
    assert.equal(result.hearing, true);
  }
  assert.ok(state.level > 0);
});

test('a short noise burst does not start motion and silence releases it', () => {
  let state = feed([{ rms: 0.006, band: 4, count: 8 }]).state;
  let result = sampleReaderVoice(state, 0.08, 50, 50);
  assert.equal(result.hearing, false);
  state = result.state;
  for (let i = 0; i < 12; i += 1) {
    result = sampleReaderVoice(state, 0.006, 4, 50);
    state = result.state;
  }
  assert.equal(result.hearing, false);
  assert.ok(state.level < 0.01);
});

test('after reading, glow fades instead of stopping on the first quiet frame', () => {
  let state = feed([{ rms: 0.006, band: 4, count: 8 }, { rms: 0.065, band: 55, count: 24 }]).state;
  const startingLevel = state.level;
  const startingFlow = state.flow;
  let result = sampleReaderVoice(state, 0.006, 4, 50);
  assert.equal(result.hearing, true);
  assert.ok(result.state.level > 0 && result.state.level < startingLevel);
  assert.ok(result.state.flow >= startingFlow);
  state = result.state;
  for (let i = 0; i < 30; i += 1) {
    result = sampleReaderVoice(state, 0.006, 4, 50);
    state = result.state;
  }
  assert.equal(result.hearing, false);
  assert.ok(state.level < 0.02);
  assert.equal(state.flow, 0);
});
