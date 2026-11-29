import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ActivitySnapshot, ExerciseResult, StatisticsSnapshot } from '@mentor-ai/shared';
import type { ActivitySuggestion } from '../src/services/activity-suggestion.js';
import { recommendLessonCapacity, summarizeIndependentPractice } from '../src/services/lesson-capacity.js';

const now = new Date('2026-12-01T09:00:00.000Z');
const nightMorning = {
  workShift: 'third', localHour: 10, mode: 'home', availableMinutes: 10, activityPace: 'active',
} as ActivitySuggestion;

test('night-shift morning keeps a substantive lesson when the window is active', () => {
  const result = recommendLessonCapacity(nightMorning, [], [], null, now);
  assert.equal(result.level, 'high');
  assert.equal(result.comparableSessions, 0);
});

test('observed best comparable session can raise the recommendation', () => {
  const snapshot = { lessonCompleted: true, workShift: 'third', localHour: 11, observedAt: '2026-11-25T09:00:00.000Z', sessionId: 's1', completedExercises: 6 } as ActivitySnapshot;
  const statistic = { sessionId: 's1', activeSeconds: 660 } as StatisticsSnapshot;
  const result = recommendLessonCapacity({ ...nightMorning, availableMinutes: 6, activityPace: 'steady' }, [snapshot], [statistic], null, now);
  assert.equal(result.level, 'high');
  assert.equal(result.observedBestExercises, 6);
});

test('work and force majeure override past high capacity', () => {
  assert.equal(recommendLessonCapacity({ ...nightMorning, mode: 'review' }, [], [], null, now).level, 'recovery');
  assert.equal(recommendLessonCapacity(nightMorning, [], [], 'recovery', now).level, 'recovery');
});

test('revealed answers stay separate from independent success', () => {
  const result = (hintCount: number) => ({ lessonId: 'one', exerciseId: 'a', correct: true, hintCount, skipped: false, abandoned: false }) as ExerciseResult;
  const summary = summarizeIndependentPractice([
    { createdAt: '2026-11-27', results: [result(0)] },
    { createdAt: '2026-11-28', results: [result(1)] },
  ]);
  assert.deepEqual(summary, { independent: 0, total: 1 });
});
