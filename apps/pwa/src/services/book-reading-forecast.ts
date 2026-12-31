export interface BookReadingForecast {
  finishDate: Date;
  readingDaysRemaining: number;
  wordsRemaining: number;
}

export function formatReadingDaysRemaining(days: number): string {
  return days === 0 ? 'Book complete' : `${days.toFixed(2).replace('.', ',')} reading days left`;
}

export function bookReadingForecast(
  totalWords: number,
  furthestWordPosition: number,
  dailyTargetWords: number,
  today = new Date(),
  wordsReadToday = 0,
): BookReadingForecast {
  const safeTotal = Math.max(0, Math.floor(Number.isFinite(totalWords) ? totalWords : 0));
  const safePosition = Math.max(0, Math.min(safeTotal, Math.floor(Number.isFinite(furthestWordPosition) ? furthestWordPosition : 0)));
  const safeTarget = Math.max(1, Math.floor(Number.isFinite(dailyTargetWords) ? dailyTargetWords : 1));
  const wordsRemaining = safeTotal - safePosition;
  const readingDaysRemaining = wordsRemaining / safeTarget;
  const finishDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const daysAhead = Math.max(0, Math.ceil(readingDaysRemaining) - (wordsReadToday >= safeTarget ? 0 : 1));
  finishDate.setDate(finishDate.getDate() + daysAhead);

  return { finishDate, readingDaysRemaining, wordsRemaining };
}
