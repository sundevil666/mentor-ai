import type { LearningActivityTotals } from '@mentor-ai/shared';
import type { LevelJourney } from './level-journey';

export type ProgressEventKind = 'growth' | 'regression' | 'stagnation';
export interface ProgressEvent {
  kind: ProgressEventKind;
  at: string;
  reason: string;
  progressPercent: number;
  daysRemaining: number | null;
  streak?: number;
  percentDelta?: number;
  daysDelta?: number;
}
export interface ProgressSnapshot {
  stage: string;
  progressPercent: number;
  daysRemaining: number | null;
  activity: Pick<LearningActivityTotals, 'grammarSeconds' | 'listeningSeconds' | 'speakingSeconds' | 'phrasesSeconds' | 'audioSeconds' | 'readingSeconds' | 'vocabularySeconds'>;
  checkedExercises: number;
  completedLessons: number;
  movieReportCount: number;
  reviewAt: string | null;
  lastChangeAt: string;
  events: ProgressEvent[];
}

const kinds = ['grammar', 'listening', 'speaking', 'phrases', 'audio', 'reading', 'vocabulary'] as const;
const labels: Record<typeof kinds[number], string> = {
  grammar: 'грамматика', listening: 'аудирование', speaking: 'речь', phrases: 'фразы',
  audio: 'прослушивание', reading: 'чтение', vocabulary: 'слова',
};
const stagnationMs = 7 * 86_400_000;

export function progressSnapshot(journey: LevelJourney, activity: LearningActivityTotals, reviewAt: string | null, now: Date,
  completedLessons = 0): ProgressSnapshot {
  return {
    stage: `${journey.currentLevel}→${journey.nextLevel}`,
    progressPercent: journey.progressPercent,
    daysRemaining: journey.daysRemaining,
    activity: Object.fromEntries(kinds.map((kind) => [`${kind}Seconds`, activity[`${kind}Seconds`]])) as ProgressSnapshot['activity'],
    checkedExercises: journey.checkedExercises,
    completedLessons,
    movieReportCount: journey.movieReportCount,
    reviewAt,
    lastChangeAt: now.toISOString(),
    events: [],
  };
}

export function updateProgressSnapshot(previous: ProgressSnapshot, current: ProgressSnapshot, now: Date): { snapshot: ProgressSnapshot; event: ProgressEvent | null } {
  if (previous.stage !== current.stage) return { snapshot: current, event: null };
  const percentDelta = Math.round((current.progressPercent - previous.progressPercent) * 10) / 10;
  const daysDelta = current.daysRemaining !== null && previous.daysRemaining !== null
    ? Math.round((previous.daysRemaining - current.daysRemaining) * 10) / 10 : 0;
  const direction = percentDelta !== 0 ? Math.sign(percentDelta) : Math.sign(daysDelta);
  // A reviewed journey credits accumulated practice. Without a new review, a
  // lower reading is an incomplete/out-of-order evidence refresh, not a setback.
  if (direction < 0 && previous.reviewAt && previous.reviewAt === current.reviewAt) {
    return { snapshot: previous, event: null };
  }
  let event: ProgressEvent | null = null;
  if (direction !== 0) {
    const kind = direction > 0 ? 'growth' : 'regression';
    event = { kind, at: now.toISOString(), reason: describeChange(previous, current, kind),
      progressPercent: current.progressPercent, daysRemaining: current.daysRemaining,
      percentDelta, daysDelta,
      streak: previous.events[0]?.kind === kind ? progressMomentum(previous.events).streak + 1 : 1 };
  } else if (current.completedLessons > (previous.completedLessons ?? current.completedLessons)) {
    const count = current.completedLessons - (previous.completedLessons ?? 0);
    event = { kind: 'stagnation', at: now.toISOString(), reason: `${count === 1 ? 'Урок завершён' : `Уроков завершено: ${count}`}; видимый прогноз пока не изменился`,
      progressPercent: current.progressPercent, daysRemaining: current.daysRemaining };
  } else if (now.getTime() - Date.parse(previous.lastChangeAt) >= stagnationMs
    && previous.events[0]?.kind !== 'stagnation') {
    event = { kind: 'stagnation', at: now.toISOString(), reason: 'Показатель не менялся 7 дней',
      progressPercent: current.progressPercent, daysRemaining: current.daysRemaining };
  }
  return { event, snapshot: { ...current, lastChangeAt: direction !== 0 ? now.toISOString() : previous.lastChangeAt,
    events: event ? [event, ...previous.events].slice(0, 4) : previous.events } };
}

function describeChange(previous: ProgressSnapshot, current: ProgressSnapshot, kind: 'growth' | 'regression'): string {
  if (previous.reviewAt !== current.reviewAt) return 'Корректировка прогноза после проверки с ИИ';
  if (kind === 'regression') return 'Прогноз пересчитан после обновления данных обучения';
  const exerciseDelta = current.checkedExercises - previous.checkedExercises;
  const lessonDelta = current.completedLessons - (previous.completedLessons ?? current.completedLessons);
  if (lessonDelta > 0) return `${lessonDelta === 1 ? 'Урок завершён' : `Уроков завершено: ${lessonDelta}`}${exerciseDelta > 0 ? `, заданий проверено: +${exerciseDelta}` : ''}`;
  if (exerciseDelta > 0) return `Проверено заданий: +${exerciseDelta}`;
  const movieDelta = current.movieReportCount - previous.movieReportCount;
  if (movieDelta > 0) return `Отчётов о фильмах: +${movieDelta}`;
  const category = kinds.map((item) => ({ kind: item, seconds: current.activity[`${item}Seconds`] - previous.activity[`${item}Seconds`] }))
    .sort((left, right) => right.seconds - left.seconds)[0];
  if (category && category.seconds > 0) return `Практика: ${labels[category.kind]}, +${Math.max(1, Math.round(category.seconds / 60))} мин`;
  return 'Обновились данные обучения';
}

export function progressMomentum(events: readonly ProgressEvent[]): { kind: ProgressEventKind | null; streak: number } {
  const kind = events[0]?.kind ?? null;
  if (!kind) return { kind: null, streak: 0 };
  if (kind === 'stagnation') return { kind, streak: 0 };
  const firstDifferent = events.findIndex((event) => event.kind !== kind);
  const legacyStreak = firstDifferent < 0 ? events.length : firstDifferent;
  return { kind, streak: Math.max(1, events[0]?.streak ?? legacyStreak) };
}

export function progressRingPercent(progressPercent: number): number {
  return Math.max(0, Math.min(progressPercent >= 100 ? 100 : 99, Math.round(progressPercent)));
}

export function progressTrailPositions(progressPercent: number, kind: ProgressEventKind | null): number[] {
  if (!kind || kind === 'stagnation') return [];
  const point = progressRingPercent(progressPercent);
  const room = kind === 'growth' ? point : 100 - point;
  const step = Math.min(3, room / 3);
  const direction = kind === 'growth' ? -1 : 1;
  return [3, 2, 1].map((distance) => Math.round((point + direction * step * distance) * 10) / 10);
}

export function holdReviewedJourney(current: LevelJourney, previous: LevelJourney, sameReview: boolean): LevelJourney {
  if (!sameReview || current.currentLevel !== previous.currentLevel || current.nextLevel !== previous.nextLevel) return current;
  const progressPercent = Math.max(current.progressPercent, previous.progressPercent);
  const daysRemaining = current.daysRemaining === null ? previous.daysRemaining
    : previous.daysRemaining === null ? current.daysRemaining : Math.min(current.daysRemaining, previous.daysRemaining);
  if (progressPercent === current.progressPercent && daysRemaining === current.daysRemaining) return current;
  return { ...current, progressPercent, daysRemaining,
    creditedMinutesSinceReview: Math.max(current.creditedMinutesSinceReview ?? 0, previous.creditedMinutesSinceReview ?? 0),
    label: `${current.currentLevel}→${current.nextLevel} · ${daysRemaining === null ? 'pace paused' : `~${daysRemaining}d`} · ${progressPercent}%` };
}
