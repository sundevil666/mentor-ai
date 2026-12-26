import type { LearningActivityTotals } from '@mentor-ai/shared';
import type { LevelJourney } from './level-journey';

export type ProgressEventKind = 'growth' | 'regression' | 'stagnation';
export interface ProgressEvent {
  kind: ProgressEventKind;
  at: string;
  reason: string;
  progressPercent: number;
  daysRemaining: number | null;
}
export interface ProgressSnapshot {
  stage: string;
  progressPercent: number;
  daysRemaining: number | null;
  activity: Pick<LearningActivityTotals, 'grammarSeconds' | 'listeningSeconds' | 'speakingSeconds' | 'phrasesSeconds' | 'audioSeconds' | 'readingSeconds' | 'vocabularySeconds'>;
  checkedExercises: number;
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

export function progressSnapshot(journey: LevelJourney, activity: LearningActivityTotals, reviewAt: string | null, now: Date): ProgressSnapshot {
  return {
    stage: `${journey.currentLevel}→${journey.nextLevel}`,
    progressPercent: journey.progressPercent,
    daysRemaining: journey.daysRemaining,
    activity: Object.fromEntries(kinds.map((kind) => [`${kind}Seconds`, activity[`${kind}Seconds`]])) as ProgressSnapshot['activity'],
    checkedExercises: journey.checkedExercises,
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
  let event: ProgressEvent | null = null;
  if (direction !== 0) {
    const kind = direction > 0 ? 'growth' : 'regression';
    event = { kind, at: now.toISOString(), reason: describeChange(previous, current, kind),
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
  if (exerciseDelta > 0) return `Проверено заданий: +${exerciseDelta}`;
  const movieDelta = current.movieReportCount - previous.movieReportCount;
  if (movieDelta > 0) return `Отчётов о фильмах: +${movieDelta}`;
  const category = kinds.map((item) => ({ kind: item, seconds: current.activity[`${item}Seconds`] - previous.activity[`${item}Seconds`] }))
    .sort((left, right) => right.seconds - left.seconds)[0];
  if (category && category.seconds > 0) return `Практика: ${labels[category.kind]}, +${Math.max(1, Math.round(category.seconds / 60))} мин`;
  return 'Обновились данные обучения';
}

export function progressEffectStrength(event: ProgressEvent | undefined, now: Date): number {
  if (!event) return 0;
  const elapsed = now.getTime() - Date.parse(event.at);
  return Number.isFinite(elapsed) && elapsed >= 0 ? Math.max(0, 1 - elapsed / 3_600_000) : 0;
}
