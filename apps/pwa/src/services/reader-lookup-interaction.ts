export interface ReaderLookupInteractionOptions {
  revealSelection: () => void;
  suppressListening?: () => void;
  pronounce?: () => void;
  lookup: () => Promise<void>;
}

/** Start user-visible work first; listening is gated without tearing capture down. */
export function beginReaderLookupInteraction(options: ReaderLookupInteractionOptions): Promise<void> {
  options.revealSelection();
  options.suppressListening?.();
  options.pronounce?.();
  return options.lookup();
}

export function shouldProcessReadingTranscript(listeningSuppressed: boolean): boolean {
  return !listeningSuppressed;
}

// A miss from either local source must not trigger the network while the other is pending.
export async function firstReaderTranslation<T>(browser: Promise<T | null>, saved: Promise<T | null>) {
  const first = await Promise.race([browser, saved]);
  return first ?? await browser ?? await saved;
}
