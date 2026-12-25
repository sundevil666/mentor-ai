import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { initialStudentModel, type LevelForecastCalibration } from '@mentor-ai/shared';
import type { LevelJourney } from '../src/services/level-journey.js';
import { applyForecastCalibration, buildForecastReviewPrompt, forecastReviewStatus, parseForecastReviewReply } from '../src/services/level-forecast-review.js';

const raw: LevelJourney = { currentLevel: 'A2', nextLevel: 'B1', progressPercent: 50, daysRemaining: 200,
  paceMinutesPerDay: 30, recordedMinutesPerDay: 20, movieCreditMinutesPerDay: 10,
  qualityAdjustmentPercent: 0, observedDays: 42, independentCorrect: 8, independentlyAttempted: 10,
  checkedExercises: 15, movieReportCount: 2, label: 'A2→B1 · ~200d · 50%' };
const calibration: LevelForecastCalibration = { studentId: 'student', reviewedAt: '2026-12-01T12:00:00Z',
  currentLevel: 'A2', nextLevel: 'B1', referenceProgressPercent: 50, correctedProgressPercent: 42,
  referenceDaysRemaining: 200, correctedDaysRemaining: 240, referenceCheckedExercises: 15,
  reason: 'Mixed recall still needs practice.' };

describe('forecast review', () => {
  it('uses the correction as an anchor while new practice still changes the estimate', () => {
    const first = applyForecastCalibration(raw, calibration, new Date(calibration.reviewedAt));
    const later = applyForecastCalibration({ ...raw, progressPercent: 54, daysRemaining: 180, checkedExercises: 35 }, calibration,
      new Date('2026-12-05T12:00:00Z'));
    assert.equal(first.progressPercent, 42);
    assert.equal(first.daysRemaining, 240);
    assert.equal(later.progressPercent, 46);
    assert.ok(later.daysRemaining! < first.daysRemaining!);
  });

  it('limits the forecast damage from two weak lessons without hiding a decline', () => {
    const after = applyForecastCalibration({ ...raw, progressPercent: 10, daysRemaining: 400,
      checkedExercises: 25 }, calibration, new Date(calibration.reviewedAt));
    assert.equal(after.progressPercent, 40);
    assert.ok(after.daysRemaining! > 240);
    assert.ok(after.daysRemaining! < 300);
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

  it('accepts a bounded JSON correction and rejects invalid values', () => {
    assert.deepEqual(parseForecastReviewReply('```json\n{"progressPercent":42,"daysRemaining":240,"reason":"Проверил задания"}\n```'),
      { progressPercent: 42, daysRemaining: 240, reason: 'Проверил задания' });
    assert.throws(() => parseForecastReviewReply('{"progressPercent":-5,"daysRemaining":240,"reason":"x"}'));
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
  });
});
