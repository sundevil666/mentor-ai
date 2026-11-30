import type { ReaderTextLookup } from '@mentor-ai/shared';
const myMemoryUrl = 'https://api.mymemory.translated.net/get';
const dictionaryUrl = 'https://api.dictionaryapi.dev/api/v2/entries/en';
const datamuseUrl = 'https://api.datamuse.com/words';
const phoneticCache = new Map<string, string | null>();
export class ReaderTranslationError extends Error {
  constructor(message: string, public readonly statusCode: number) {
    super(message);
    this.name = 'ReaderTranslationError';
  }
}

const arpabetToIpa: Record<string, string> = {
  AA: 'ɑ', AE: 'æ', AH: 'ʌ', AO: 'ɔ', AW: 'aʊ', AY: 'aɪ', B: 'b', CH: 'tʃ', D: 'd', DH: 'ð',
  EH: 'ɛ', ER: 'ɝ', EY: 'eɪ', F: 'f', G: 'ɡ', HH: 'h', IH: 'ɪ', IY: 'i', JH: 'dʒ', K: 'k', L: 'l',
  M: 'm', N: 'n', NG: 'ŋ', OW: 'oʊ', OY: 'ɔɪ', P: 'p', R: 'ɹ', S: 's', SH: 'ʃ', T: 't', TH: 'θ',
  UH: 'ʊ', UW: 'u', V: 'v', W: 'w', Y: 'j', Z: 'z', ZH: 'ʒ',
};

export async function lookupReaderText(rawText: unknown): Promise<ReaderTextLookup> {
  const text = normalizeLookupText(rawText);
  if (!text) throw new Error('Select an English word or phrase first.');
  if (Buffer.byteLength(text, 'utf8') > 500) throw new Error('Select no more than 500 bytes of text for translation.');

  let translation = '';
  try {
    const url = new URL(myMemoryUrl);
    url.searchParams.set('q', text);
    url.searchParams.set('langpair', 'en|ru');
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    const body = await response.json() as { responseStatus?: number; responseData?: { translatedText?: string }; quotaFinished?: boolean };
    if (response.status === 429 || body.quotaFinished || body.responseStatus === 429 || body.responseStatus === 403) {
      throw new ReaderTranslationError('MyMemory free translation limit is reached. Please try again tomorrow.', 429);
    }
    if (!response.ok || body.responseStatus !== 200) {
      throw new ReaderTranslationError('MyMemory translation is unavailable right now. Please try again later.', 503);
    }
    translation = decodeHtml(body.responseData?.translatedText ?? '').trim();
    if (!translation) throw new ReaderTranslationError('MyMemory returned an empty translation. Please try again later.', 503);
    if (translation.toLocaleLowerCase('en') === text.toLocaleLowerCase('en')) {
      return { text, translation: '', translationError: 'MyMemory did not find a Russian translation. Select a short phrase around this word for more context.', sourceLanguage: 'en', targetLanguage: 'ru' };
    }
  } catch (error) {
    if (error instanceof ReaderTranslationError) throw error;
    throw new ReaderTranslationError('MyMemory translation is unavailable right now. Please try again later.', 503);
  }

  return {
    text,
    translation,
    sourceLanguage: 'en',
    targetLanguage: 'ru',
  };
}

export async function lookupReaderPhonetic(rawText: unknown): Promise<{ text: string; phonetic?: string }> {
  const text = normalizeLookupText(rawText);
  if (!text || !isSingleWord(text)) return { text };
  return { text, phonetic: await lookupPhonetic(text) };
}

export function normalizeLookupText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function isSingleWord(text: string) {
  return /^[\p{L}]+(?:[-'’][\p{L}]+)*$/u.test(text);
}

async function lookupPhonetic(word: string): Promise<string | undefined> {
  const normalizedWord = word.toLowerCase();
  if (phoneticCache.has(normalizedWord)) return phoneticCache.get(normalizedWord) ?? undefined;

  const phonetic = await lookupDatamusePhonetic(normalizedWord)
    || await lookupDictionaryPhonetic(normalizedWord);
  phoneticCache.set(normalizedWord, phonetic ?? null);
  return phonetic;
}

async function lookupDictionaryPhonetic(word: string): Promise<string | undefined> {
  try {
    const response = await fetch(`${dictionaryUrl}/${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout(1_500),
    });
    if (!response.ok) return undefined;
    const entries = await response.json() as Array<{ phonetic?: string; phonetics?: Array<{ text?: string }> }>;
    for (const entry of entries) {
      const phonetic = entry.phonetic || entry.phonetics?.find((item) => item.text)?.text;
      if (phonetic) return phonetic;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

async function lookupDatamusePhonetic(word: string): Promise<string | undefined> {
  try {
    const query = new URLSearchParams({ sp: word, md: 'r', ipa: '1', max: '1' });
    const response = await fetch(`${datamuseUrl}?${query}`, { signal: AbortSignal.timeout(1_500) });
    if (!response.ok) return undefined;
    const entries = await response.json() as Array<{ word?: string; tags?: string[] }>;
    const entry = entries.find((item) => item.word?.toLowerCase() === word);
    const ipaPronunciation = entry?.tags?.find((tag) => tag.startsWith('ipa_pron:'))?.slice(9).trim();
    if (ipaPronunciation) return `/${ipaPronunciation.replace(/^\/+|\/+$/g, '')}/`;

    const arpabetPronunciation = entry?.tags?.find((tag) => tag.startsWith('pron:'))?.slice(5).trim();
    return arpabetPronunciation ? convertArpabetToIpa(arpabetPronunciation) : undefined;
  } catch {
    return undefined;
  }
}

export function convertArpabetToIpa(pronunciation: string): string | undefined {
  const phonemes = pronunciation.trim().split(/\s+/).filter(Boolean);
  if (phonemes.length === 0) return undefined;
  const converted = phonemes.map((phoneme) => {
    const match = /^([A-Z]+)([012])?$/.exec(phoneme.toUpperCase());
    if (!match) return undefined;
    const ipa = arpabetToIpa[match[1]];
    if (!ipa) return undefined;
    const stress = match[2] === '1' ? 'ˈ' : match[2] === '2' ? 'ˌ' : '';
    return `${stress}${ipa}`;
  });
  return converted.some((phoneme) => !phoneme) ? undefined : `/${converted.join('')}/`;
}

function decodeHtml(value: string) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
