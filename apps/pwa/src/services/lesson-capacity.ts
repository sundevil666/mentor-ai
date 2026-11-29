import type { ActivitySnapshot, ExerciseResult, StatisticsSnapshot } from '@mentor-ai/shared';
import type { ActivitySuggestion } from './activity-suggestion';

export type LessonCapacity = 'high' | 'medium' | 'recovery';

export interface CapacityRecommendation {
  level: LessonCapacity;
  observedBestExercises: number | null;
  comparableSessions: number;
  reason: string;
}

export interface IndependentPractice {
  independent: number;
  total: number;
}

/** Use the latest result per exercise; a revealed answer counts as assisted practice. */
export function summarizeIndependentPractice(records: Array<{ createdAt: string; results: ExerciseResult[] }>): IndependentPractice {
  const latest = new Map<string, ExerciseResult>();
  for (const record of [...records].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    for (const result of record.results) latest.set(`${result.lessonId}:${result.exerciseId}`, result);
  }
  const values = [...latest.values()].filter((result) => !result.skipped && !result.abandoned);
  return {
    independent: values.filter((result) => result.correct && result.hintCount === 0).length,
    total: values.length,
  };
}

/** Completed work in a comparable shift/window is a capacity signal, not a mastery score. */
export function recommendLessonCapacity(
  suggestion: ActivitySuggestion,
  snapshots: ActivitySnapshot[],
  statistics: StatisticsSnapshot[],
  override: 'recovery' | null = null,
  now = new Date(),
): CapacityRecommendation {
  const matching = snapshots.filter((snapshot) =>
    snapshot.lessonCompleted
    && snapshot.workShift === suggestion.workShift
    && Math.abs(snapshot.localHour - suggestion.localHour) <= 4
    && snapshot.observedAt >= new Date(now.getTime() - 60 * 86400000).toISOString(),
  );
  const stats = new Map(statistics.map((snapshot) => [snapshot.sessionId, snapshot]));
  const completed = matching.map((snapshot) => ({
    exercises: snapshot.completedExercises ?? stats.get(snapshot.sessionId ?? '')?.completedExercises ?? 0,
    minutes: (stats.get(snapshot.sessionId ?? '')?.activeSeconds ?? 0) / 60,
  })).filter((item) => item.exercises > 0);
  const best = completed.length ? Math.max(...completed.map((item) => item.exercises)) : null;
  const blockedWindow = suggestion.mode === 'review' || suggestion.mode === 'listening'
    || suggestion.availableMinutes < 5;
  if (override || blockedWindow) {
    return { level: 'recovery', observedBestExercises: best, comparableSessions: completed.length,
      reason: override ? 'Сегодня указан форс-мажор или нехватка сил. Достаточно короткого повторения.' : 'Смена или текущее окно оставляет силы только на короткую практику.' };
  }
  const strongHistory = completed.some((item) => item.exercises >= 4 && (item.minutes === 0 || item.minutes <= 20));
  if (strongHistory || (suggestion.availableMinutes >= 8 && suggestion.activityPace !== 'passive')) {
    return { level: 'high', observedBestExercises: best, comparableSessions: completed.length,
      reason: strongHistory ? `В похожее время ты уже завершал до ${best} шагов. Предлагаю содержательный урок.` : 'Сейчас есть активное окно для содержательного урока; личной истории для точной оценки пока мало.' };
  }
  return { level: 'medium', observedBestExercises: best, comparableSessions: completed.length,
    reason: 'Сейчас лучше урок средней длины. Это оценка доступного времени, а не твоего уровня английского.' };
}

export function lessonEffort(window?: string): LessonCapacity {
  if (window?.includes('высокий')) return 'high';
  if (window?.includes('минимум') || window?.includes('лёгкий')) return 'recovery';
  return 'medium';
}
