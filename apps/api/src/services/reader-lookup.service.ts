import type { ReaderTextLookup } from '@mentor-ai/shared';
import { config } from '../config/env.js';

const googleTranslateUrl = 'https://translation.googleapis.com/language/translate/v2';
const dictionaryUrl = 'https://api.dictionaryapi.dev/api/v2/entries/en';
const datamuseUrl = 'https://api.datamuse.com/words';
const phoneticCache = new Map<string, string | null>();
export class ReaderTranslationError extends Error {
  constructor(message: string, public readonly statusCode: number) {
    super(message);
    this.name = 'ReaderTranslationError';
  }
}

export function googleTranslationFailure(status: number, reason = ''): ReaderTranslationError {
  if (status === 403 && /daily limit|daily quota|day.*quota/i.test(reason)) {
    return new ReaderTranslationError('The Google Cloud project reached its daily translation limit. This is separate from the monthly character counter shown here. Translation should return after the project limit resets.', 429);
  }
  if (status === 429 || (status === 403 && /rate limit|rate.?limit|per.minute|too many requests/i.test(reason))) {
    return new ReaderTranslationError('Google Cloud is rejecting translation requests because of a project rate limit. This is separate from the monthly counter. If it happens on the first word after a long pause, check the project translation quotas and billing settings; repeated retries will not help.', 429);
  }
  if (status === 403 && /quota|limit/i.test(reason)) {
    return new ReaderTranslationError('A Google Cloud project translation limit was reached. It is separate from the monthly character counter shown here. Check the project quotas if this continues.', 429);
  }
  if (status === 403) {
    return new ReaderTranslationError('Google Cloud rejected the translation request. The project API key or billing settings may need attention; the monthly character counter does not explain this error.', 503);
  }
  return new ReaderTranslationError('Google translation is temporarily unavailable. Please try again later.', 503);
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
  if (text.length > 500) throw new Error('Select no more than 500 characters.');
  if (!config.googleTranslateApiKey) {
    return {
      text,
      translation: '',
      translationError: 'Translation is unavailable because Google Cloud Translation is not configured on the server.',
      sourceLanguage: 'en',
      targetLanguage: 'ru',
    };
  }

  let translation = '';
  try {
    const response = await fetch(`${googleTranslateUrl}?key=${encodeURIComponent(config.googleTranslateApiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ q: text, source: 'en', target: 'ru', format: 'text' }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => null) as { error?: { message?: string; errors?: Array<{ reason?: string }> } } | null;
      const reason = [body?.error?.message, ...(body?.error?.errors?.map((item) => item.reason) ?? [])].filter(Boolean).join(' ');
      throw googleTranslationFailure(response.status, reason);
    }
    const body = await response.json() as { data?: { translations?: Array<{ translatedText?: string }> } };
    translation = decodeHtml(body.data?.translations?.[0]?.translatedText ?? '').trim();
    if (!translation) throw new Error('Google returned an empty translation.');
  } catch (error) {
    if (error instanceof ReaderTranslationError) throw error;
    throw new ReaderTranslationError('Google translation is temporarily unavailable. Please try again later.', 503);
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
