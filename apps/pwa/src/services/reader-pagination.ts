export interface ReaderPaginationGeometry {
  columnGap: number;
  columnWidth: number;
  pageWidth: number;
}

export function calculateReaderPaginationGeometry(input: {
  paperClientWidth: number;
  paperPaddingLeft: number;
  paperPaddingRight: number;
  viewportClientWidth: number;
}): ReaderPaginationGeometry {
  const pageWidth = Math.max(1, input.viewportClientWidth);
  const columnWidth = Math.max(1, input.paperClientWidth - input.paperPaddingLeft - input.paperPaddingRight);

  return {
    columnGap: Math.max(0, pageWidth - columnWidth),
    columnWidth,
    pageWidth,
  };
}

export function calculateReaderPageCount(input: {
  columnGap: number;
  pageWidth: number;
  paperPaddingLeft: number;
  paperPaddingRight: number;
  paperScrollWidth: number;
}) {
  const contentScrollWidth = input.paperScrollWidth - input.paperPaddingLeft - input.paperPaddingRight;
  return Math.max(1, Math.ceil((contentScrollWidth + input.columnGap - 1) / input.pageWidth));
}

export function calculateReaderResumeScrollTop(input: {
  viewportHeight: number;
  wordOffsetTop: number;
  scrollHeight: number;
}) {
  const viewportHeight = Math.max(0, input.viewportHeight);
  const maximumScrollTop = Math.max(0, input.scrollHeight - viewportHeight);
  const comfortableReadingOffset = viewportHeight * 0.28;
  return Math.max(0, Math.min(maximumScrollTop, input.wordOffsetTop - comfortableReadingOffset));
}

export function chooseReaderStopWordIndex(input: {
  currentPageIndex: number;
  highlightedWordIndex: number;
  highlightedWordPageIndex: number;
  pageWordIndex: number;
}) {
  if (input.highlightedWordIndex >= 0 && input.highlightedWordPageIndex === input.currentPageIndex) {
    return input.highlightedWordIndex;
  }
  return input.pageWordIndex;
}

export function chooseReaderPersistedWordIndex(input: {
  pageWordIndex: number;
  resumeWordIndex: number;
}) {
  return input.resumeWordIndex >= 0 ? input.resumeWordIndex : input.pageWordIndex;
}

export function shouldRecordCompletedReaderPage(input: {
  currentPageIndex: number;
  destinationPageIndex: number;
  resumePageIndex: number;
  speechActive: boolean;
  speechAttempted: boolean;
}) {
  if (!input.speechActive && !input.speechAttempted) return false;
  if (input.destinationPageIndex <= input.currentPageIndex) return false;
  return input.resumePageIndex < 0
    || input.currentPageIndex >= input.resumePageIndex
    || input.destinationPageIndex > input.resumePageIndex;
}

export function chooseReaderSpeechAnchor(input: {
  destinationPageWordIndex: number;
  visibleWordIndex: number;
  currentAnchor: number;
}) {
  if (input.destinationPageWordIndex >= 0) return input.destinationPageWordIndex;
  if (input.visibleWordIndex >= 0) return input.visibleWordIndex;
  return input.currentAnchor;
}

export function chooseReaderSpeechStartAnchor(input: {
  currentPageIndex: number;
  currentAnchor: number;
  currentAnchorPageIndex: number;
  selectedWordIndex: number;
  selectedWordPageIndex: number;
  visibleWordIndex: number;
}) {
  if (input.selectedWordIndex >= 0 && input.selectedWordPageIndex === input.currentPageIndex) {
    return input.selectedWordIndex;
  }
  if (input.currentAnchor >= 0 && input.currentAnchorPageIndex === input.currentPageIndex) {
    return input.currentAnchor;
  }
  return input.visibleWordIndex >= 0 ? input.visibleWordIndex : Math.max(0, input.currentAnchor);
}
