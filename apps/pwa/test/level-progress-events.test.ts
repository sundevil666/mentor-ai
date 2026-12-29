import assert from 'node:assert/strict';
import { it } from 'node:test';
import { holdReviewedJourney, progressMomentum, progressRingPercent, progressSnapshot, progressTrailPositions, updateProgressSnapshot } from '../src/services/level-progress-events.js';
import type { LevelJourney } from '../src/services/level-journey.js';
import type { LearningActivityTotals } from '@mentor-ai/shared';

const journey: LevelJourney = { currentLevel: 'A2', nextLevel: 'B1', progressPercent: 32,
  daysRemaining: 240, paceMinutesPerDay: 30, recordedMinutesPerDay: 25, movieCreditMinutesPerDay: 0,
  qualityAdjustmentPercent: 0, observedDays: 42, independentCorrect: 5, independentlyAttempted: 7,
  checkedExercises: 9, movieReportCount: 0, label: '' };
const activity: LearningActivityTotals = { grammarSeconds: 0, listeningSeconds: 0, speakingSeconds: 0,
  phrasesSeconds: 0, audioSeconds: 0, readingSeconds: 0, vocabularySeconds: 0, totalSeconds: 0, updatedAt: null };

it('logs a reading gain once and keeps its direction visible', () => {
  const first = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-02T10:00:00Z'));
  const next = progressSnapshot({ ...journey, progressPercent: 32.2, daysRemaining: 239.3 },
    { ...activity, readingSeconds: 1200 }, '2026-12-01', new Date('2026-12-02T10:20:00Z'));
  const result = updateProgressSnapshot(first, next, new Date('2026-12-02T10:20:00Z'));
  assert.equal(result.event?.kind, 'growth');
  assert.equal(result.event?.percentDelta, 0.2);
  assert.equal(result.event?.daysDelta, 0.7);
  assert.match(result.event!.reason, /чтение, \+20 мин/);
  assert.equal(updateProgressSnapshot(result.snapshot, next, new Date('2026-12-02T10:21:00Z')).event, null);
  assert.deepEqual(progressMomentum(result.snapshot.events), { kind: 'growth', streak: 1 });
});

it('records a completed lesson even when displayed numbers did not move', () => {
  const first = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-02T10:00:00Z'), 10);
  const next = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-02T10:20:00Z'), 11);
  const result = updateProgressSnapshot(first, next, new Date('2026-12-02T10:20:00Z'));
  assert.equal(result.event?.kind, 'stagnation');
  assert.match(result.event!.reason, /Урок завершён/);
  assert.equal(updateProgressSnapshot(result.snapshot, next, new Date('2026-12-02T10:21:00Z')).event, null);
});

it('counts each event in a directional series and resets on a reversal', () => {
  const first = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-02T10:00:00Z'));
  const one = updateProgressSnapshot(first, progressSnapshot({ ...journey, progressPercent: 32.1 }, activity,
    '2026-12-01', new Date('2026-12-02T10:20:00Z')), new Date('2026-12-02T10:20:00Z'));
  const two = updateProgressSnapshot(one.snapshot, progressSnapshot({ ...journey, progressPercent: 32.2 }, activity,
    '2026-12-01', new Date('2026-12-02T10:30:00Z')), new Date('2026-12-02T10:30:00Z'));
  assert.deepEqual(progressMomentum(two.snapshot.events), { kind: 'growth', streak: 2 });
  const reverse = updateProgressSnapshot(two.snapshot, progressSnapshot({ ...journey, progressPercent: 31 }, activity,
    '2026-12-03', new Date('2026-12-03T10:30:00Z')), new Date('2026-12-03T10:30:00Z'));
  assert.deepEqual(progressMomentum(reverse.snapshot.events), { kind: 'regression', streak: 1 });
});

it('keeps counting beyond four events while the ring moves in single percent steps', () => {
  const recent = [{ kind: 'growth' as const, streak: 7, at: '2026-12-03', reason: '', progressPercent: 32,
    daysRemaining: 240 }];
  assert.deepEqual(progressMomentum(recent), { kind: 'growth', streak: 7 });
  const previous = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-03T10:00:00Z'));
  previous.events = recent;
  const next = progressSnapshot({ ...journey, progressPercent: 32.1, daysRemaining: 239.9 }, activity,
    '2026-12-01', new Date('2026-12-03T10:10:00Z'));
  assert.equal(updateProgressSnapshot(previous, next, new Date('2026-12-03T10:10:00Z')).event?.streak, 8);
  assert.equal(progressRingPercent(32.4), 32);
  assert.equal(progressRingPercent(32.6), 33);
  assert.deepEqual(progressTrailPositions(32, 'growth'), [23, 26, 29]);
  assert.deepEqual(progressTrailPositions(32, 'regression'), [41, 38, 35]);
  assert.deepEqual(progressTrailPositions(2, 'growth'), [0, 0.7, 1.3]);
  assert.deepEqual(progressTrailPositions(32, 'stagnation'), []);
});

it('logs regression after a review and one stagnation event after seven days', () => {
  const first = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-02T10:00:00Z'));
  const lower = progressSnapshot({ ...journey, progressPercent: 29, daysRemaining: 250 },
    activity, '2026-12-03', new Date('2026-12-03T10:00:00Z'));
  const review = updateProgressSnapshot(first, lower, new Date('2026-12-03T10:00:00Z'));
  assert.equal(review.event?.kind, 'regression');
  assert.equal(review.event?.percentDelta, -3);
  assert.equal(review.event?.daysDelta, -10);
  assert.match(review.event!.reason, /Корректировка/);
  const idle = updateProgressSnapshot(review.snapshot, lower, new Date('2026-12-10T10:00:00Z'));
  assert.equal(idle.event?.kind, 'stagnation');
  assert.equal(updateProgressSnapshot(idle.snapshot, lower, new Date('2026-12-11T10:00:00Z')).event, null);
  assert.equal(idle.snapshot.events.length, 2);
});

it('ignores a temporary loss of reading evidence until the same review catches up', () => {
  const first = progressSnapshot({ ...journey, progressPercent: 32.2, daysRemaining: 239.3 },
    { ...activity, readingSeconds: 1200 }, '2026-12-01', new Date('2026-12-02T10:00:00Z'));
  first.events = [{ kind: 'growth', at: '2026-12-02T10:00:00Z', reason: 'Практика: чтение, +20 мин',
    progressPercent: 32.2, daysRemaining: 239.3 }];
  const incomplete = progressSnapshot(journey, activity, '2026-12-01', new Date('2026-12-02T10:01:00Z'));
  const ignored = updateProgressSnapshot(first, incomplete, new Date('2026-12-02T10:01:00Z'));
  assert.equal(ignored.event, null);
  assert.equal(ignored.snapshot, first);
  assert.deepEqual(progressMomentum(ignored.snapshot.events), { kind: 'growth', streak: 1 });
  const held = holdReviewedJourney(journey, { ...journey, progressPercent: 32.2, daysRemaining: 239.3 }, true);
  assert.equal(held.daysRemaining, 239.3);
  assert.equal(held.progressPercent, 32.2);
  assert.equal(holdReviewedJourney(journey, held, false).daysRemaining, 240);
});
