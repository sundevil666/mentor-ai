import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { browserReaderTranslationAvailable, startBrowserReaderTranslation } from '../src/services/browser-reader-translation.js';

describe('browser reader translation', () => {
  it('uses the browser language pack for English to Russian without a server request', async () => {
    let created = 0;
    globalThis.window = {
      Translator: {
        create: async (options: { sourceLanguage: string; targetLanguage: string }) => {
          created += 1;
          assert.equal(options.sourceLanguage, 'en');
          assert.equal(options.targetLanguage, 'ru');
          return { translate: async (text: string) => text === 'swinging' ? 'раскачивающийся' : 'качался' };
        },
      },
    } as unknown as Window & typeof globalThis;
    try {
      assert.equal(browserReaderTranslationAvailable(), true);
      assert.equal((await startBrowserReaderTranslation('swinging'))?.translation, 'раскачивающийся');
      assert.equal((await startBrowserReaderTranslation('swung'))?.translation, 'качался');
      assert.equal(created, 1);
    } finally { delete (globalThis as { window?: Window }).window; }
  });

  it('falls back when the browser has no translator', async () => {
    assert.equal(browserReaderTranslationAvailable(), false);
    assert.equal(await startBrowserReaderTranslation('book'), null);
  });
});
