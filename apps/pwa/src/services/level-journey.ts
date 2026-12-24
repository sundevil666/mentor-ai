import { learningActivityKinds, type LearningActivityEvent, type LearningActivityTotals, type StatisticsSnapshot, type StudentModel } from '@mentor-ai/shared';

const dayMs = 86_400_000;
const paceWindowDays = 42;
const inactiveAfterDays = 14;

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
): LevelJourney {
  const skillScores = [model.vocabulary, model.grammar, model.listening, model.speaking];
  const averageSkill = skillScores.reduce((sum, skill) => sum + skill.score.value, 0) / skillScores.length;
  const stage = averageSkill < 0.5
    ? { currentLevel: 'A0', nextLevel: 'A1', start: 0, end: 0.5, guidedHours: 80 }
    : averageSkill < 0.72
      ? { currentLevel: 'A1', nextLevel: 'A2', start: 0.5, end: 0.72, guidedHours: 120 }
      : { currentLevel: 'A2', nextLevel: 'B1', start: 0.72, end: 0.9, guidedHours: 200 };
  const skillProgress = clamp((averageSkill - stage.start) / (stage.end - stage.start));
  const categoryTargetHours = stage.guidedHours / learningActivityKinds.length;
  const practiceProgress = learningActivityKinds.reduce((sum, kind) =>
    sum + clamp(validSeconds(activity[`${kind}Seconds`]) / 3_600 / categoryTargetHours), 0,
  ) / learningActivityKinds.length;
  const progress = clamp(skillProgress * 0.75 + practiceProgress * 0.25);
  const progressPercent = Math.min(99, Math.round(progress * 100));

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
  const recentSeconds = Math.max(eventSeconds, snapshotSeconds);
  const firstEvidence = Math.min(
    ...eligibleEvents.map((event) => Date.parse(event.endedAt)),
    ...recentStatistics.map((snapshot) => Date.parse(snapshot.createdAt)),
    now.getTime(),
  );
  const observedDays = Math.min(paceWindowDays, Math.max(7, Math.ceil((now.getTime() - firstEvidence) / dayMs) + 1));
  const hoursPerDay = recentSeconds / 3_600 / observedDays;
  const lastActivity = Math.max(
    ...eligibleEvents.map((event) => Date.parse(event.endedAt)),
    ...recentStatistics.map((snapshot) => Date.parse(snapshot.createdAt)),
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
      : `About ${daysRemaining} days at your observed pace (${paceText}).`} Based mainly on exercise skill scores, with recorded practice across categories. Level boundaries and required hours are app estimates, not a certified CEFR assessment.`,
  };
}

function validSeconds(value: number | undefined): number {
  return Number.isFinite(value) && value! > 0 ? value! : 0;
}

function clamp(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}
