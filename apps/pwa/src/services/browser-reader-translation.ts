import type { ReaderTextLookup } from '@mentor-ai/shared';

interface BrowserTranslator {
  translate(text: string): Promise<string>;
}

interface BrowserTranslatorFactory {
  availability?(options: { sourceLanguage: "en"; targetLanguage: "ru" }): Promise<string>;
  create(options: {
    sourceLanguage: 'en';
    targetLanguage: 'ru';
    monitor: (monitor: EventTarget) => void;
  }): Promise<BrowserTranslator>;
}

let translatorPromise: Promise<BrowserTranslator> | null = null;

export function browserReaderTranslationAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean((window as Window & { Translator?: BrowserTranslatorFactory }).Translator);
}

export function startBrowserReaderTranslation(text: string, onProgress?: (percent: number) => void): Promise<ReaderTextLookup | null> {
  const factory = typeof window !== 'undefined' ? (window as Window & { Translator?: BrowserTranslatorFactory }).Translator : undefined;
  if (!factory) return Promise.resolve(null);

  // Start create() inside the selection gesture so Chrome can download a missing language pack.
  if (!translatorPromise) {
    try {
      translatorPromise = factory.create({
        sourceLanguage: 'en',
        targetLanguage: 'ru',
        monitor(monitor) {
          monitor.addEventListener('downloadprogress', (event) => {
            const loaded = (event as Event & { loaded?: number }).loaded;
            if (typeof loaded === 'number') onProgress?.(Math.round(loaded * 100));
          });
        },
      }).catch((error: unknown) => {
        translatorPromise = null;
        throw error;
      });
    } catch { return Promise.resolve(null); }
  }

  return translatorPromise.then(async (translator): Promise<ReaderTextLookup | null> => {
    const translation = (await translator.translate(text)).trim();
    if (!translation || translation.toLocaleLowerCase('en') === text.toLocaleLowerCase('en')) return null;
    return { text, translation, sourceLanguage: 'en', targetLanguage: 'ru' };
  }).catch(() => null);
}

// Page preparation must never prompt for a download or consume the online translation quota.
export async function hasInstalledReaderTranslator() {
  const factory = (window as Window & { Translator?: BrowserTranslatorFactory }).Translator;
  try {
    return await factory?.availability?.({ sourceLanguage: 'en', targetLanguage: 'ru' }) === 'available';
  } catch { return false; }
}
