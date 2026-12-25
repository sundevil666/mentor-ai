import { learningActivityKinds, type LearningActivityEvent, type LearningActivityTotals, type MovieLearningReport, type StatisticsSnapshot, type StudentModel } from '@mentor-ai/shared';

const dayMs = 86_400_000;
const paceWindowDays = 42;
const inactiveAfterDays = 14;
// A saved film report proves a learning activity, but does not measure runtime or comprehension.
const moviePracticeCreditSeconds = 30 * 60;

export interface LevelJourney {
  currentLevel: string;
  nextLevel: string;
  progressPercent: number;
  daysRemaining: number | null;
  currentPaceDaysRemaining?: number | null;
  creditedMinutesSinceReview?: number;
  referencePaceMinutesPerDay?: number;
  paceMinutesPerDay: number;
  recordedMinutesPerDay: number;
  movieCreditMinutesPerDay: number;
  qualityAdjustmentPercent: number;
  observedDays: number;
  independentCorrect: number;
  independentlyAttempted: number;
  checkedExercises: number;
  movieReportCount: number;
  label: string;
}

/** A calibrated-to-this-app estimate, not a certified CEFR assessment. */
export function calculateLevelJourney(
  model: StudentModel,
  activity: LearningActivityTotals,
  statistics: readonly StatisticsSnapshot[],
  events: readonly LearningActivityEvent[],
  now = new Date(),
  movies: readonly MovieLearningReport[] = [],
  reviewedStage?: Pick<LevelJourney, 'currentLevel' | 'nextLevel'>,
): LevelJourney {
  const skillScores = [model.vocabulary, model.grammar, model.listening, model.speaking];
  const averageSkill = skillScores.reduce((sum, skill) => sum + skill.score.value, 0) / skillScores.length;
  const suggestedStage = averageSkill < 0.5
    ? { currentLevel: 'A0', nextLevel: 'A1', start: 0, end: 0.5, guidedHours: 80 }
    : averageSkill < 0.72
      ? { currentLevel: 'A1', nextLevel: 'A2', start: 0.5, end: 0.72, guidedHours: 120 }
      : { currentLevel: 'A2', nextLevel: 'B1', start: 0.72, end: 0.9, guidedHours: 200 };
  const stage = reviewedStage?.currentLevel === 'A2' && reviewedStage.nextLevel === 'B1'
    ? { currentLevel: 'A2', nextLevel: 'B1', start: 0.72, end: 0.9, guidedHours: 200 }
    : reviewedStage?.currentLevel === 'A1' && reviewedStage.nextLevel === 'A2'
      ? { currentLevel: 'A1', nextLevel: 'A2', start: 0.5, end: 0.72, guidedHours: 120 }
      : reviewedStage?.currentLevel === 'A0' && reviewedStage.nextLevel === 'A1'
        ? { currentLevel: 'A0', nextLevel: 'A1', start: 0, end: 0.5, guidedHours: 80 }
        : suggestedStage;
  const skillProgress = clamp((averageSkill - stage.start) / (stage.end - stage.start));
  const validMovies = [...new Map(movies.map((movie) => [movie.id, movie])).values()].filter((movie) =>
    Number.isFinite(movieTime(movie.watchedAt)) && movieTime(movie.watchedAt) <= now.getTime(),
  );
  const movieSeconds = validMovies.length * moviePracticeCreditSeconds;
  const categoryTargetHours = stage.guidedHours / learningActivityKinds.length;
  const practiceProgress = learningActivityKinds.reduce((sum, kind) =>
    sum + clamp((validSeconds(activity[`${kind}Seconds`]) + (kind === 'listening' ? movieSeconds : 0)) / 3_600 / categoryTargetHours), 0,
  ) / learningActivityKinds.length;
  const progress = clamp(skillProgress * 0.75 + practiceProgress * 0.25);
  const progressPercent = Math.min(99.9, Math.round(progress * 1_000) / 10);

  const windowStart = now.getTime() - paceWindowDays * dayMs;
  const datedEvents = new Map(events.map((event) => [event.id, event])).values();
  const eligibleEvents = [...datedEvents].filter((event) => {
    const start = Date.parse(event.startedAt);
    const end = Date.parse(event.endedAt);
    return event.contentId !== 'historic-device-baseline' && Number.isFinite(start) && Number.isFinite(end)
      && start <= end && end - start <= dayMs && end >= windowStart && end <= now.getTime();
  });
  const eventSeconds = eligibleEvents.reduce((sum, event) => sum + validSeconds(event.activeSeconds), 0);
  // Older lessons may have statistics but no corresponding activity events.
  // Never sum the two sources because current lessons are present in both.
  const recentStatistics = statistics.filter((snapshot) => {
    const time = Date.parse(snapshot.createdAt);
    return Number.isFinite(time) && time >= windowStart && time <= now.getTime();
  });
  const snapshotSeconds = recentStatistics.reduce((sum, snapshot) => sum + validSeconds(snapshot.activeSeconds), 0);
  const recentMovies = validMovies.filter((movie) => movieTime(movie.watchedAt) >= windowStart);
  const recordedSeconds = Math.max(eventSeconds, snapshotSeconds);
  const movieCreditSeconds = recentMovies.length * moviePracticeCreditSeconds;
  const recentSeconds = recordedSeconds + movieCreditSeconds;
  const independentCorrect = recentStatistics.reduce((sum, snapshot) => sum + Math.max(0, snapshot.independentCorrectExercises ?? 0), 0);
  const independentlyAttempted = recentStatistics.reduce((sum, snapshot) => sum + Math.max(0, snapshot.independentlyAttemptedExercises ?? 0), 0);
  const checkedExercises = recentStatistics.reduce((sum, snapshot) => sum + (snapshot.independentCorrectExercises === undefined
    ? 0 : Math.max(0, snapshot.completedExercises)), 0);
  const independentRate = checkedExercises > 0 ? independentCorrect / checkedExercises : null;
  const qualityFactor = independentRate === null ? 1
    : 1 + 0.2 * (clamp(independentRate) - 0.65) * checkedExercises / (checkedExercises + 20);
  const firstEvidence = Math.min(
    ...eligibleEvents.map((event) => Date.parse(event.endedAt)),
    ...recentStatistics.map((snapshot) => Date.parse(snapshot.createdAt)),
    ...recentMovies.map((movie) => movieTime(movie.watchedAt)),
    now.getTime(),
  );
  const observedDays = Math.min(paceWindowDays, Math.max(7, Math.ceil((now.getTime() - firstEvidence) / dayMs) + 1));
  const hoursPerDay = recentSeconds / 3_600 / observedDays * qualityFactor;
  const lastActivity = Math.max(
    ...eligibleEvents.map((event) => Date.parse(event.endedAt)),
    ...recentStatistics.map((snapshot) => Date.parse(snapshot.createdAt)),
    ...recentMovies.map((movie) => movieTime(movie.watchedAt)),
    Number.isFinite(Date.parse(activity.updatedAt ?? '')) ? Date.parse(activity.updatedAt!) : 0,
  );
  const isInactive = now.getTime() - lastActivity > inactiveAfterDays * dayMs;
  const remainingHours = Math.max(0, stage.guidedHours * (1 - progress));
  const daysRemaining = isInactive || hoursPerDay < 0.05 ? null : Math.max(1, Math.ceil(remainingHours / hoursPerDay));
  const paceMinutesPerDay = Math.round(hoursPerDay * 60);
  return {
    currentLevel: stage.currentLevel,
    nextLevel: stage.nextLevel,
    progressPercent,
    daysRemaining,
    currentPaceDaysRemaining: daysRemaining,
    paceMinutesPerDay,
    recordedMinutesPerDay: Math.round(recordedSeconds / observedDays / 60),
    movieCreditMinutesPerDay: Math.round(movieCreditSeconds / observedDays / 60),
    qualityAdjustmentPercent: Math.round((qualityFactor - 1) * 100),
    observedDays,
    independentCorrect,
    independentlyAttempted,
    checkedExercises,
    movieReportCount: validMovies.length,
    label: `${stage.currentLevel}→${stage.nextLevel} · ${daysRemaining === null ? 'pace paused' : `~${daysRemaining}d`} · ${progressPercent}%`,
  };
}

function movieTime(value: string): number {
  return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
}

function validSeconds(value: number | undefined): number {
  return Number.isFinite(value) && value! > 0 ? value! : 0;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}
