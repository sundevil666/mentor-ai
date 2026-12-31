import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { upcomingReaderWords, firstReaderTranslation, beginReaderLookupInteraction, shouldProcessReadingTranscript } from '../src/services/reader-lookup-interaction.js';

describe('reader lookup interaction', () => {
  it('reveals and starts a tapped word without waiting for the microphone final chunk', async () => {
    const events: string[] = [];
    let finishLookup!: () => void;
    const lookupFinished = new Promise<void>((resolve) => { finishLookup = resolve; });
    const interaction = beginReaderLookupInteraction({
      revealSelection: () => events.push('word-visible'),
      suppressListening: () => events.push('listening-suppressed'),
      pronounce: () => events.push('pronunciation-started'),
      lookup: () => {
        events.push('translation-started');
        return lookupFinished;
      },
    });

    assert.deepEqual(events, ['word-visible', 'listening-suppressed', 'pronunciation-started', 'translation-started']);
    finishLookup();
    await interaction;
  });

  it('starts phrase translation immediately without automatic pronunciation', async () => {
    const events: string[] = [];
    await beginReaderLookupInteraction({
      revealSelection: () => events.push('phrase-visible'),
      suppressListening: () => events.push('listening-suppressed'),
      lookup: async () => { events.push('translation-started'); },
    });
    assert.deepEqual(events, ['phrase-visible', 'listening-suppressed', 'translation-started']);
  });

  it('gates recognition results while translation is in progress', () => {
    assert.equal(shouldProcessReadingTranscript(true), false);
    assert.equal(shouldProcessReadingTranscript(false), true);
  });
});

describe('local translation latency', () => {
  it('uses the first hit without waiting for a slow translator or database', async () => {
    const slow = new Promise<string | null>(() => {});
    const hit = Promise.resolve('книга');
    assert.equal(await firstReaderTranslation(slow, hit), 'книга');
    assert.equal(await firstReaderTranslation(hit, slow), 'книга');
  });
  it('waits for the other source after a miss', async () => {
    const miss = Promise.resolve(null);
    assert.equal(await firstReaderTranslation(miss, Promise.resolve('дом')), 'дом');
    assert.equal(await firstReaderTranslation(miss, miss), null);
  });
});

it('prepares distinct page words starting at the reading position', () => {
  const page = ['A', 'door', 'opens', 'door'].map((text, index) => ({ index, text }));
  assert.deepEqual(upcomingReaderWords(page, 2), ['opens', 'door', 'A']);
  assert.deepEqual(upcomingReaderWords([], 0), []);
});
