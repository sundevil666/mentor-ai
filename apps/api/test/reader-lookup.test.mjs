import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { convertArpabetToIpa, lookupReaderPhonetic, lookupReaderText, normalizeLookupText } from '../dist/services/reader-lookup.service.js';

describe('reader text lookup', () => {
  it('translates words through MyMemory and handles its response-level quota', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      assert.match(String(url), /^https:\/\/api\.mymemory\.translated\.net\/get\?/);
      assert.equal(new URL(url).searchParams.get('langpair'), 'en|ru');
      return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: 'книга' }, quotaFinished: false }), { status: 200 });
    };
    try { assert.equal((await lookupReaderText('book')).translation, 'книга'); }
    finally { globalThis.fetch = originalFetch; }
    globalThis.fetch = async () => new Response(JSON.stringify({ responseStatus: 200, quotaFinished: true }), { status: 200 });
    try { await assert.rejects(() => lookupReaderText('book'), /free translation limit/); }
    finally { globalThis.fetch = originalFetch; }
  });
  it('does not present an unchanged English word as a Russian translation', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: 'Swinging' }, quotaFinished: false }), { status: 200 });
    try {
      const lookup = await lookupReaderText('swinging');
      assert.equal(lookup.translation, '');
      assert.match(lookup.translationError, /Select a short phrase/);
    } finally { globalThis.fetch = originalFetch; }
  });
  it('normalizes selected words and phrases before translation', () => {
    assert.equal(normalizeLookupText('  could\n  you   help  '), 'could you help');
    assert.equal(normalizeLookupText(null), '');
  });

  it('rejects an empty selection before making a translation request', async () => {
    await assert.rejects(() => lookupReaderText('   '), /Select an English word or phrase/);
  });

  it('rejects oversized selections before making a translation request', async () => {
    await assert.rejects(() => lookupReaderText('a'.repeat(501)), /no more than 500 bytes/);
  });

  it('uses the fast Datamuse IPA without waiting for the slower dictionary', async () => {
    const originalFetch = globalThis.fetch;
    let dictionaryRequested = false;
    globalThis.fetch = async (url) => {
      if (String(url).includes('dictionaryapi.dev')) {
        dictionaryRequested = true;
        return new Response(null, { status: 503 });
      }
      return new Response(JSON.stringify([{ word: 'this', tags: ['pron', 'ipa_pron:ðˈɪs'] }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };
    try {
      assert.deepEqual(await lookupReaderPhonetic('This'), { text: 'This', phonetic: '/ðˈɪs/' });
      assert.equal(dictionaryRequested, false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('converts the pronunciation fallback to IPA when Datamuse omits its IPA tag', () => {
    assert.equal(convertArpabetToIpa('DH IH1 S'), '/ðˈɪs/');
    assert.equal(convertArpabetToIpa('N OW1 T B UH2 K'), '/nˈoʊtbˌʊk/');
  });

  it('publishes the phonetic lookup through the Vercel reader endpoint', () => {
    const vercelConfig = JSON.parse(readFileSync(new URL('../../../vercel.json', import.meta.url), 'utf8'));
    const readerRoute = vercelConfig.routes.find((route) => route.dest === '/api/reader?action=$1');
    const serverlessReader = readFileSync(new URL('../../../api/reader.js', import.meta.url), 'utf8');

    assert.match('/api/reader/phonetic', new RegExp(readerRoute.src));
    assert.match(serverlessReader, /action === 'phonetic'/);
    assert.match(serverlessReader, /lookupReaderPhonetic\(body\?\.text\)/);
  });
});
