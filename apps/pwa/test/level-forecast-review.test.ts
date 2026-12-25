import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { initialStudentModel, type LearningActivityEvent, type LevelForecastCalibration } from '@mentor-ai/shared';
import type { LevelJourney } from '../src/services/level-journey.js';
import { applyForecastCalibration, buildForecastCheckpointPrompt, buildForecastReviewPrompt, forecastCheckpointStatus, forecastReviewStatus, parseForecastReviewReply } from '../src/services/level-forecast-review.js';

const raw: LevelJourney = { currentLevel: 'A2', nextLevel: 'B1', progressPercent: 50, daysRemaining: 200,
  paceMinutesPerDay: 30, recordedMinutesPerDay: 20, movieCreditMinutesPerDay: 10,
  qualityAdjustmentPercent: 0, observedDays: 42, independentCorrect: 8, independentlyAttempted: 10,
  checkedExercises: 15, movieReportCount: 2, label: 'A2→B1 · ~200d · 50%' };
const calibration: LevelForecastCalibration = { studentId: 'student', reviewedAt: '2026-12-01T12:00:00Z',
  currentLevel: 'A2', nextLevel: 'B1', referenceProgressPercent: 50, correctedProgressPercent: 42,
  referenceDaysRemaining: 200, correctedDaysRemaining: 240, referenceCheckedExercises: 15,
  reason: 'Mixed recall still needs practice.' };
const reading: LearningActivityEvent = { id: 'reading', studentId: 'student', kind: 'reading', contentId: 'book',
  activeSeconds: 1200, sourceDeviceId: 'device', startedAt: '2026-12-02T12:00:00Z', endedAt: '2026-12-02T12:20:00Z' };

describe('forecast review', () => {
  it('keeps the reviewed journey still during inactivity and shortens it after reading', () => {
    const first = applyForecastCalibration(raw, calibration, new Date(calibration.reviewedAt));
    const idle = applyForecastCalibration({ ...raw, progressPercent: 10, daysRemaining: 400 }, calibration,
      new Date('2026-12-05T12:00:00Z'));
    const later = applyForecastCalibration({ ...raw, progressPercent: 10, daysRemaining: 400 }, calibration,
      new Date('2026-12-05T12:00:00Z'), { events: [reading], statistics: [], movies: [] });
    assert.equal(first.progressPercent, 42);
    assert.equal(first.daysRemaining, 240);
    assert.equal(idle.daysRemaining, 240);
    assert.equal(later.progressPercent, 42.2);
    assert.equal(later.daysRemaining, 239.3);
    assert.ok(later.daysRemaining! < first.daysRemaining!);
  });

  it('does not turn a weaker skill score into lost journey progress', () => {
    const after = applyForecastCalibration({ ...raw, progressPercent: 10, daysRemaining: 400,
      checkedExercises: 25 }, calibration, new Date(calibration.reviewedAt));
    assert.equal(after.progressPercent, 42);
    assert.equal(after.daysRemaining, 240);
  });

  it('holds the remaining journey when the recent pace window has no activity', () => {
    const stopped = applyForecastCalibration({ ...raw, daysRemaining: null, paceMinutesPerDay: 0 }, calibration,
      new Date('2027-02-01T12:00:00Z'));
    assert.equal(stopped.daysRemaining, 240);
    assert.equal(stopped.currentPaceDaysRemaining, null);
  });

  it('credits a correct independent answer in addition to practice time', () => {
    const base = { events: [reading], statistics: [], movies: [] };
    const withAnswer = { ...base, statistics: [{ id: 'result', studentId: 'student', sessionId: 'session',
      lessonId: 'lesson', accuracy: 1, averageResponseTimeMs: 1000, attempts: 1,
      completedExercises: 1, independentCorrectExercises: 1, audioReplays: 0, speechAttempts: 0,
      pronunciationIssueCount: 0, pronunciationFocus: [], activeSeconds: 60,
      fatigueSignal: { value: 0, confidence: 0 }, createdAt: '2026-12-02T12:30:00Z' }] };
    const date = new Date('2026-12-05T12:00:00Z');
    assert.ok(applyForecastCalibration(raw, calibration, date, withAnswer).daysRemaining!
      < applyForecastCalibration(raw, calibration, date, base).daysRemaining!);
  });

  it('stops carrying a correction into another level', () => {
    const next = { ...raw, currentLevel: 'B1', nextLevel: 'B2' };
    assert.equal(applyForecastCalibration(next, calibration), next);
    assert.equal(forecastReviewStatus(next, calibration, new Date('2026-12-02T12:00:00Z')), 'urgent');
  });

  it('marks review due by time, new exercises, or a large forecast drift', () => {
    assert.equal(forecastReviewStatus(raw, calibration, new Date('2026-12-05T12:00:00Z')), 'good');
    assert.equal(forecastReviewStatus(raw, calibration, new Date('2026-12-16T12:00:00Z')), 'due');
    assert.equal(forecastReviewStatus({ ...raw, checkedExercises: 40 }, calibration, new Date('2026-12-05T12:00:00Z')), 'due');
    assert.equal(forecastReviewStatus({ ...raw, daysRemaining: 310 }, calibration, new Date('2026-12-05T12:00:00Z')), 'urgent');
    assert.equal(forecastReviewStatus(raw, calibration, new Date('2026-12-05T12:00:00Z'),
      { currentLevel: 'A1', nextLevel: 'A2' }), 'urgent');
  });

  it('offers a mini test at the checkpoint or earlier with strong independent evidence', () => {
    const date = new Date('2026-12-05T12:00:00Z');
    assert.equal(forecastCheckpointStatus(raw, { ...raw, progressPercent: 74.9 }, calibration, date), 'none');
    assert.equal(forecastCheckpointStatus(raw, { ...raw, progressPercent: 75 }, calibration, date), 'mini-test');
    assert.equal(forecastCheckpointStatus({ ...raw, checkedExercises: 50, independentCorrect: 32 },
      { ...raw, progressPercent: 65 }, calibration, date), 'mini-test');
  });

  it('remembers the mini test decision and avoids immediately proposing it again', () => {
    const date = new Date('2026-12-05T12:00:00Z');
    const reviewed = { ...calibration, checkpointAt: date.toISOString(), checkpointProgressPercent: 75,
      checkpointDecision: 'continue-practice' as const };
    assert.equal(forecastCheckpointStatus(raw, { ...raw, progressPercent: 75 }, reviewed, date), 'none');
    assert.equal(forecastCheckpointStatus(raw, { ...raw, progressPercent: 85 }, reviewed, date), 'mini-test');
    assert.equal(forecastCheckpointStatus(raw, { ...raw, progressPercent: 75 },
      { ...reviewed, checkpointDecision: 'full-exam' }, date), 'full-exam');
  });

  it('accepts a bounded JSON correction and rejects invalid values', () => {
    assert.deepEqual(parseForecastReviewReply('```json\n{"progressPercent":42,"daysRemaining":240,"reason":"Проверил задания"}\n```'),
      { progressPercent: 42, daysRemaining: 240, reason: 'Проверил задания' });
    assert.throws(() => parseForecastReviewReply('{"progressPercent":-5,"daysRemaining":240,"reason":"x"}'));
    assert.equal(parseForecastReviewReply('{"progressPercent":75,"daysRemaining":80,"reason":"Проверил", "checkpointDecision":"full-exam"}')
      .checkpointDecision, 'full-exam');
    assert.throws(() => parseForecastReviewReply('{"progressPercent":75,"daysRemaining":80,"reason":"Проверил", "checkpointDecision":"passed"}'));
  });

  it('copies aggregate evidence and an explicit reply format without learner answers', () => {
    const activity = { grammarSeconds: 0, listeningSeconds: 3600, speakingSeconds: 0,
      phrasesSeconds: 0, audioSeconds: 0, readingSeconds: 1800, vocabularySeconds: 0,
      totalSeconds: 5400, updatedAt: null };
    const prompt = buildForecastReviewPrompt(raw, raw, initialStudentModel, activity, null, new Date('2026-12-05T12:00:00Z'));
    assert.match(prompt, /recentIndependentFirstTryCorrect/);
    assert.match(prompt, /"reading": 0.5/);
    assert.match(prompt, /"progressPercent"/);
    assert.doesNotMatch(prompt, /sessionToken|heardText|responseText/);
    const miniPrompt = buildForecastCheckpointPrompt('mini-test', raw, { ...raw, progressPercent: 75 },
      initialStudentModel, activity, calibration, new Date('2026-12-05T12:00:00Z'));
    assert.match(miniPrompt, /мини-тест/);
    assert.match(miniPrompt, /checkpointDecision/);
    assert.match(miniPrompt, /аудио/);
    assert.doesNotMatch(miniPrompt, /sessionToken|heardText|responseText/);
  });
});
