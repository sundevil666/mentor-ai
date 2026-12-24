import type { LearningActivityTotals, StatisticsSnapshot } from '@mentor-ai/shared';

const recentWindowDays = 30;
const dayMs = 86_400_000;

export interface LearningProgressSummary {
  practiceHours: number;
  recentAccuracyPercent: number | null;
  recentExerciseCount: number;
  label: string;
  tooltip: string;
}

/** Observed practice and completed exercise results, without a CEFR or completion-date claim. */
export function calculateLearningProgress(
  activity: LearningActivityTotals,
  statistics: readonly StatisticsSnapshot[],
  now = new Date(),
): LearningProgressSummary {
  // Older lessons may have statistics but no corresponding activity events.
  // Use the larger total, never their sum: current lessons appear in both stores.
  const snapshotSeconds = statistics.reduce((sum, snapshot) => sum + validSeconds(snapshot.activeSeconds), 0);
  const practiceHours = Math.round(Math.max(validSeconds(activity.totalSeconds), snapshotSeconds) / 360) / 10;
  const cutoff = now.getTime() - recentWindowDays * dayMs;
  const recent = statistics.filter((snapshot) => {
    const timestamp = Date.parse(snapshot.createdAt);
    return Number.isFinite(timestamp) && timestamp >= cutoff && timestamp <= now.getTime()
      && Number.isFinite(snapshot.accuracy) && snapshot.accuracy >= 0 && snapshot.accuracy <= 1
      && Number.isFinite(snapshot.completedExercises) && snapshot.completedExercises > 0;
  });
  const recentExerciseCount = recent.reduce((sum, snapshot) => sum + snapshot.completedExercises, 0);
  const recentAccuracyPercent = recentExerciseCount > 0
    ? Math.round(100 * recent.reduce((sum, snapshot) => sum + snapshot.accuracy * snapshot.completedExercises, 0) / recentExerciseCount)
    : null;
  const resultLabel = recentAccuracyPercent === null
    ? 'no recent results'
    : `${recentAccuracyPercent}% · ${recentExerciseCount} exercises`;
  return {
    practiceHours,
    recentAccuracyPercent,
    recentExerciseCount,
    label: `${practiceHours}h practice · ${resultLabel}`,
    tooltip: `${practiceHours} recorded hours of practice. ${recentAccuracyPercent === null
      ? 'No completed exercises in the last 30 days.'
      : `${recentAccuracyPercent}% correct across ${recentExerciseCount} completed exercises in the last 30 days.`} Results depend on exercise difficulty and do not establish a CEFR level.`,
  };
}

function validSeconds(value: number | undefined): number {
  return Number.isFinite(value) && value! > 0 ? value! : 0;
}
