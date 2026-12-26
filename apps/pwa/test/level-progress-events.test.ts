import assert from 'node:assert/strict';
import { it } from 'node:test';
import { progressEffectStrength, progressSnapshot, updateProgressSnapshot } from '../src/services/level-progress-events.js';
import type { LevelJourney } from '../src/services/level-journey.js';
import type { LearningActivityTotals } from '@mentor-ai/shared';

const journey: LevelJourney = { currentLevel: 'A2', nextLevel: 'B1', progressPercent: 32,
  daysRemaining: 240, paceMinutesPerDay: 30, recordedMinutesPerDay: 25, movieCreditMinutesPerDay: 0,
  qualityAdjustmentPercent: 0, observedDays: 42, independentCorrect: 5, independentlyAttempted: 7,
  checkedExercises: 9, movieReportCount: 0, label: '' };
const activity: LearningActivityTotals = { grammarSeconds: 0, listeningSeconds: 0, speakingSeconds: 0,
  phrasesSeconds: 0, audioSeconds: 0, readingSeconds: 0, vocabularySeconds: 0, totalSeconds: 0, updatedAt: null };

it('logs a reading gain once, then fades the header effect over one hour', () => {
  const first = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-02T10:00:00Z'));
  const next = progressSnapshot({ ...journey, progressPercent: 32.2, daysRemaining: 239.3 },
    { ...activity, readingSeconds: 1200 }, '2026-12-01', new Date('2026-12-02T10:20:00Z'));
  const result = updateProgressSnapshot(first, next, new Date('2026-12-02T10:20:00Z'));
  assert.equal(result.event?.kind, 'growth');
  assert.match(result.event!.reason, /чтение, \+20 мин/);
  assert.equal(updateProgressSnapshot(result.snapshot, next, new Date('2026-12-02T10:21:00Z')).event, null);
  assert.equal(progressEffectStrength(result.event!, new Date('2026-12-02T10:20:00Z')), 1);
  assert.equal(progressEffectStrength(result.event!, new Date('2026-12-02T11:20:00Z')), 0);
});

it('logs regression after a review and one stagnation event after seven days', () => {
  const first = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-02T10:00:00Z'));
  const lower = progressSnapshot({ ...journey, progressPercent: 29, daysRemaining: 250 },
    activity, '2026-12-03', new Date('2026-12-03T10:00:00Z'));
  const review = updateProgressSnapshot(first, lower, new Date('2026-12-03T10:00:00Z'));
  assert.equal(review.event?.kind, 'regression');
  assert.match(review.event!.reason, /Корректировка/);
  const idle = updateProgressSnapshot(review.snapshot, lower, new Date('2026-12-10T10:00:00Z'));
  assert.equal(idle.event?.kind, 'stagnation');
  assert.equal(updateProgressSnapshot(idle.snapshot, lower, new Date('2026-12-11T10:00:00Z')).event, null);
  assert.equal(idle.snapshot.events.length, 2);
});
