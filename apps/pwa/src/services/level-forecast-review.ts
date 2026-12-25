import { learningActivityKinds, type LearningActivityEvent, type LearningActivityTotals, type LevelForecastCalibration, type MovieLearningReport, type StatisticsSnapshot, type StudentModel } from '@mentor-ai/shared';
import type { LevelJourney } from './level-journey';

export type ForecastReviewStatus = 'good' | 'due' | 'urgent';
export type ForecastCheckpointStatus = 'none' | 'mini-test' | 'full-exam' | 'adjust-plan';

export interface ForecastPracticeEvidence {
  events: readonly LearningActivityEvent[];
  statistics: readonly StatisticsSnapshot[];
  movies: readonly MovieLearningReport[];
}

export function applyForecastCalibration(raw: LevelJourney, calibration: LevelForecastCalibration | null,
  now = new Date(), evidence?: ForecastPracticeEvidence): LevelJourney {
  if (!calibration || calibration.currentLevel !== raw.currentLevel || calibration.nextLevel !== raw.nextLevel) return raw;
  const stageHours = calibration.currentLevel === 'A2' ? 200 : calibration.currentLevel === 'A1' ? 120 : 80;
  const referencePaceMinutesPerDay = calibration.referenceDaysRemaining && calibration.referenceDaysRemaining > 0
    ? stageHours * (1 - calibration.referenceProgressPercent / 100) * 60 / calibration.referenceDaysRemaining
    : Math.max(1, raw.paceMinutesPerDay);
  const creditedMinutesSinceReview = evidence ? calculateCreditedMinutes(evidence, calibration.reviewedAt, now) : 0;
  // This is the remaining journey at the reviewed pace. Calendar time alone cannot add distance.
  const daysRemaining = calibration.correctedDaysRemaining === null ? null
    : Math.max(0.1, Math.round(Math.max(0.1,
      calibration.correctedDaysRemaining - creditedMinutesSinceReview / referencePaceMinutesPerDay) * 10) / 10);
  const progressPercent = daysRemaining === null ? calibration.correctedProgressPercent
    : Math.min(99.9, Math.round((calibration.correctedProgressPercent
      + (100 - calibration.correctedProgressPercent)
      * (1 - daysRemaining / calibration.correctedDaysRemaining!)) * 10) / 10);
  const currentPaceDaysRemaining = daysRemaining === null || raw.paceMinutesPerDay <= 0 ? null
    : Math.max(1, Math.ceil(daysRemaining * referencePaceMinutesPerDay / raw.paceMinutesPerDay));
  return {
    ...raw,
    progressPercent,
    daysRemaining,
    currentPaceDaysRemaining,
    creditedMinutesSinceReview: Math.round(creditedMinutesSinceReview),
    referencePaceMinutesPerDay: Math.round(referencePaceMinutesPerDay),
    label: `${raw.currentLevel}→${raw.nextLevel} · ${daysRemaining === null ? 'pace paused' : `~${daysRemaining}d`} · ${progressPercent}%`,
  };
}

function calculateCreditedMinutes(evidence: ForecastPracticeEvidence, reviewedAt: string, now: Date): number {
  const reviewTime = Date.parse(reviewedAt);
  if (!Number.isFinite(reviewTime)) return 0;
  const uniqueEvents = new Map(evidence.events.map((event) => [event.id, event]));
  const activeMinutes = [...uniqueEvents.values()].reduce((sum, event) => {
    const start = Date.parse(event.startedAt);
    const end = Date.parse(event.endedAt);
    if (event.contentId === 'historic-device-baseline' || !Number.isFinite(start) || !Number.isFinite(end)
      || end <= reviewTime || end > now.getTime() || start > end) return sum;
    const overlap = start < reviewTime ? Math.min(1, (end - reviewTime) / Math.max(1, end - start)) : 1;
    return sum + Math.max(0, event.activeSeconds) / 60 * overlap;
  }, 0);
  const independentBonus = [...new Map(evidence.statistics.map((item) => [item.id, item])).values()]
    .filter((item) => Date.parse(item.createdAt) > reviewTime && Date.parse(item.createdAt) <= now.getTime())
    .reduce((sum, item) => sum + Math.max(0, item.independentCorrectExercises ?? 0) * 5, 0);
  const movieReports = [...new Map(evidence.movies.map((item) => [item.id, item])).values()]
    .filter((item) => Date.parse(item.createdAt) > reviewTime && Date.parse(item.createdAt) <= now.getTime()).length;
  return activeMinutes + independentBonus + movieReports * 5;
}

export function forecastReviewStatus(raw: LevelJourney, calibration: LevelForecastCalibration | null, now = new Date(),
  suggestedStage?: Pick<LevelJourney, 'currentLevel' | 'nextLevel'>): ForecastReviewStatus {
  if (!calibration || !Number.isFinite(Date.parse(calibration.reviewedAt))) return 'urgent';
  const daysSinceReview = (now.getTime() - Date.parse(calibration.reviewedAt)) / 86_400_000;
  if (daysSinceReview >= 30 || raw.daysRemaining === null
    || calibration.currentLevel !== raw.currentLevel || calibration.nextLevel !== raw.nextLevel
    || (suggestedStage !== undefined && (calibration.currentLevel !== suggestedStage.currentLevel
      || calibration.nextLevel !== suggestedStage.nextLevel))
    || raw.progressPercent < calibration.referenceProgressPercent - 5
    || (calibration.referenceDaysRemaining !== null && raw.daysRemaining > calibration.referenceDaysRemaining * 1.5)) return 'urgent';
  if (daysSinceReview >= 14 || raw.checkedExercises >= calibration.referenceCheckedExercises + 20) return 'due';
  return 'good';
}

export function forecastCheckpointStatus(raw: LevelJourney, adjusted: LevelJourney,
  calibration: LevelForecastCalibration | null, now = new Date()): ForecastCheckpointStatus {
  if (!calibration || raw.currentLevel !== calibration.currentLevel || raw.nextLevel !== calibration.nextLevel
    || calibration.nextLevel !== 'B1') return 'none';
  if (calibration.checkpointDecision === 'full-exam') return 'full-exam';
  if (calibration.checkpointDecision === 'adjust-plan') return 'adjust-plan';
  const independentlyStrong = adjusted.progressPercent >= 65 && raw.checkedExercises >= 40
    && raw.independentCorrect >= 30 && raw.independentCorrect / raw.checkedExercises >= 0.6;
  const reachedCheckpoint = adjusted.progressPercent >= 75 || independentlyStrong;
  if (!reachedCheckpoint) return 'none';
  if (calibration.checkpointDecision === 'continue-practice' && calibration.checkpointAt) {
    const elapsedDays = (now.getTime() - Date.parse(calibration.checkpointAt)) / 86_400_000;
    if (elapsedDays < 30 && adjusted.progressPercent < (calibration.checkpointProgressPercent ?? 100) + 10) return 'none';
  }
  return 'mini-test';
}

export function buildForecastCheckpointPrompt(status: Exclude<ForecastCheckpointStatus, 'none'>, raw: LevelJourney,
  adjusted: LevelJourney, model: StudentModel, activity: LearningActivityTotals,
  calibration: LevelForecastCalibration, now = new Date()): string {
  const evidence = buildForecastEvidence(raw, adjusted, model, activity, calibration, now);
  const task = status === 'mini-test'
    ? 'Сначала составь для меня оригинальный мини-тест на 15–20 минут: 8–12 коротких заданий по чтению, пониманию речи, грамматике и самостоятельному выражению мысли. Проверяй по одному заданию, не показывай ответы и подсказки до моего ответа. Если ты не можешь дать оригинальное аудио и проверить произнесённую речь, прямо отметь, что аудирование или говорение не проверены. После теста оцени самостоятельность, ошибки и перенос знаний в новый контекст.'
    : status === 'full-exam'
      ? 'Мини-тест дал основания для более широкой проверки. Проведи оригинальный диагностический экзамен A2→B1 с новыми заданиями по чтению, аудированию, письму и говорению, насколько эти форматы реально доступны. Не показывай ответы заранее. Не объявляй официальный уровень CEFR: объясни, какие навыки проверены, а какие нет.'
      : 'Мини-тест показал, что план нужно скорректировать. Проанализируй слабые и сильные стороны, затем предложи изменение программы. Если у тебя есть доступ к приватному порядку создания персональных уроков Mentor AI, сначала выполни его; если доступа нет, попроси свежие результаты и не выдумывай ответы или задания пользователя.';
  return `Ты мой наставник по английскому. ${task}\n\nТекущие агрегированные данные без личных ответов:\n${JSON.stringify(evidence, null, 2)}\n\nПосле проверки моих ответов реши, нужен ли большой диагностический экзамен, изменение программы или продолжение практики. Только после завершения проверки верни JSON для поля «Ответ ИИ» в Mentor AI: {"progressPercent": число от 0 до 99.9, "daysRemaining": целое число от 1 до 3650 или null, "reason": "объяснение по-русски до 500 символов", "checkpointDecision": "full-exam" | "adjust-plan" | "continue-practice"}. Не делай вывод о B1 по одному проценту или времени занятий.`;
}

export function buildForecastReviewPrompt(raw: LevelJourney, adjusted: LevelJourney, model: StudentModel,
  activity: LearningActivityTotals, calibration: LevelForecastCalibration | null, now = new Date()): string {
  const evidence = buildForecastEvidence(raw, adjusted, model, activity, calibration, now);
  return `Ты мой наставник по английскому. Проверь приблизительный прогноз до следующего этапа на основе данных ниже. Важнее самостоятельный правильный ответ с первой попытки и повторная проверка в новом контексте; ответы после подсказки, время чтения и отчёты о фильмах слабее подтверждают владение языком. Не выдавай внутренние баллы за официальный CEFR. Если данных мало, оставь оценку осторожной и объясни неопределённость.\n\nДанные (без личных ответов):\n${JSON.stringify(evidence, null, 2)}\n\nВерни только JSON без Markdown: {"progressPercent": число от 0 до 99.9, "daysRemaining": целое число от 1 до 3650 или null, "reason": "краткое объяснение по-русски до 500 символов"}. Сохрани текущий этап ${raw.currentLevel}→${raw.nextLevel}; если есть основания изменить этап, напиши об этом в reason, но не меняй его в JSON.`;
}

function buildForecastEvidence(raw: LevelJourney, adjusted: LevelJourney, model: StudentModel,
  activity: LearningActivityTotals, calibration: LevelForecastCalibration | null, now: Date) {
  const hours = Object.fromEntries(learningActivityKinds.map((kind) => [kind,
    Math.round(Math.max(0, activity[`${kind}Seconds`]) / 360) / 10]));
  const skills = Object.fromEntries(['vocabulary', 'grammar', 'listening', 'speaking'].map((kind) =>
    [kind, { score: model[kind as keyof Pick<StudentModel, 'vocabulary' | 'grammar' | 'listening' | 'speaking'>].score.value,
      evidenceCount: model[kind as keyof Pick<StudentModel, 'vocabulary' | 'grammar' | 'listening' | 'speaking'>].evidenceCount }]));
  const evidence = { date: now.toISOString(), stage: `${raw.currentLevel}→${raw.nextLevel}`,
    softwareProgressPercent: raw.progressPercent, softwareDaysRemaining: raw.daysRemaining,
    currentlyShownProgressPercent: adjusted.progressPercent, currentlyShownDaysRemaining: adjusted.daysRemaining,
    currentPaceCalendarEstimateDays: adjusted.currentPaceDaysRemaining,
    creditedMinutesSinceReview: adjusted.creditedMinutesSinceReview,
    paceMinutesPerCalendarDay: raw.paceMinutesPerDay, paceWindowDays: raw.observedDays,
    recentCheckedExercises: raw.checkedExercises, recentIndependentFirstTryCorrect: raw.independentCorrect,
    recentWithoutHints: raw.independentlyAttempted, movieReports: raw.movieReportCount,
    recordedHoursByCategory: hours, skillScores: skills,
    lastReview: calibration ? { date: calibration.reviewedAt, reason: calibration.reason,
      checkpointAt: calibration.checkpointAt, checkpointDecision: calibration.checkpointDecision } : null };
  return evidence;
}

export function parseForecastReviewReply(text: string): { progressPercent: number; daysRemaining: number | null; reason: string;
  checkpointDecision?: LevelForecastCalibration['checkpointDecision'] } {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let value: unknown;
  try { value = JSON.parse(trimmed); } catch { throw new Error('Вставьте ответ ИИ в формате JSON.'); }
  if (!value || typeof value !== 'object') throw new Error('Ответ ИИ должен содержать объект JSON.');
  const data = value as Record<string, unknown>;
  if (typeof data.progressPercent !== 'number' || !Number.isFinite(data.progressPercent)
    || data.progressPercent < 0 || data.progressPercent > 99.9
    || !(data.daysRemaining === null || (Number.isInteger(data.daysRemaining)
      && typeof data.daysRemaining === 'number' && data.daysRemaining >= 1 && data.daysRemaining <= 3650))
    || typeof data.reason !== 'string' || !data.reason.trim() || data.reason.length > 500
    || (data.checkpointDecision !== undefined && (typeof data.checkpointDecision !== 'string'
      || !['full-exam', 'adjust-plan', 'continue-practice'].includes(data.checkpointDecision)))) {
    throw new Error('В ответе нужны progressPercent, daysRemaining и короткое объяснение reason.');
  }
  return { progressPercent: data.progressPercent, daysRemaining: data.daysRemaining as number | null, reason: data.reason.trim(),
    ...(data.checkpointDecision ? { checkpointDecision: data.checkpointDecision as LevelForecastCalibration['checkpointDecision'] } : {}) };
}
