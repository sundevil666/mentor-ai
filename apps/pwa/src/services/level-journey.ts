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
  label: string;
  tooltip: string;
}

/** A calibrated-to-this-app estimate, not a certified CEFR assessment. */
export function calculateLevelJourney(
  model: StudentModel,
  activity: LearningActivityTotals,
  statistics: readonly StatisticsSnapshot[],
  events: readonly LearningActivityEvent[],
  now = new Date(),
  movies: readonly MovieLearningReport[] = [],
): LevelJourney {
  const skillScores = [model.vocabulary, model.grammar, model.listening, model.speaking];
  const averageSkill = skillScores.reduce((sum, skill) => sum + skill.score.value, 0) / skillScores.length;
  const stage = averageSkill < 0.5
    ? { currentLevel: 'A0', nextLevel: 'A1', start: 0, end: 0.5, guidedHours: 80 }
    : averageSkill < 0.72
      ? { currentLevel: 'A1', nextLevel: 'A2', start: 0.5, end: 0.72, guidedHours: 120 }
      : { currentLevel: 'A2', nextLevel: 'B1', start: 0.72, end: 0.9, guidedHours: 200 };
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
  const recentSeconds = Math.max(eventSeconds, snapshotSeconds) + recentMovies.length * moviePracticeCreditSeconds;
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
  const paceText = `${Math.round(hoursPerDay * 60)} min per calendar day over ${observedDays} days`;
  return {
    currentLevel: stage.currentLevel,
    nextLevel: stage.nextLevel,
    progressPercent,
    daysRemaining,
    label: `${stage.currentLevel}→${stage.nextLevel} · ${daysRemaining === null ? 'pace paused' : `~${daysRemaining}d`} · ${progressPercent}%`,
    tooltip: `${progressPercent}% estimated progress from ${stage.currentLevel} to ${stage.nextLevel}. ${daysRemaining === null
      ? 'No dependable recent pace.'
      : `About ${daysRemaining} days at your observed pace (${paceText}).`} Skill scores come from checked lessons; ${checkedExercises > 0 ? `${independentCorrect} of ${checkedExercises} recent exercises were correct on the first attempt without hints; ${independentlyAttempted} had no hints.` : 'Independent-answer evidence is not yet available.'} Reading and other timed practice count. ${validMovies.length} film reports add a small 30-minute practice credit each, not a comprehension score. Level boundaries and required hours are app estimates, not a certified CEFR assessment.`,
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
