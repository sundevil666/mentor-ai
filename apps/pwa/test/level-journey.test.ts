import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { StatisticsSnapshot } from '@mentor-ai/shared';
import { calculateLearningProgress } from '../src/services/level-journey.js';

const emptyActivity = { grammarSeconds: 0, listeningSeconds: 0, speakingSeconds: 0, phrasesSeconds: 0, audioSeconds: 0, readingSeconds: 0, vocabularySeconds: 0, totalSeconds: 0, updatedAt: null };
const now = new Date('2026-09-04T12:00:00Z');
function result(id: string, accuracy: number, completedExercises: number, createdAt = '2026-09-03T12:00:00Z'): StatisticsSnapshot {
  return { id, studentId: 'student', sessionId: id, lessonId: id, accuracy, averageResponseTimeMs: 2000,
    attempts: completedExercises, completedExercises, audioReplays: 0, speechAttempts: 0,
    pronunciationIssueCount: 0, pronunciationFocus: [], activeSeconds: 3600,
    fatigueSignal: { value: 0, confidence: 0 }, createdAt };
}

describe('learning progress summary', () => {
  it('does not imply a level or deadline without observed results', () => {
    const summary = calculateLearningProgress(emptyActivity, [], now);
    assert.equal(summary.label, '0h practice · no recent results');
  });

  it('weights accuracy by completed exercises and excludes older results', () => {
    const summary = calculateLearningProgress(emptyActivity, [
      result('a', 1, 2), result('b', 0.5, 6), result('old', 0, 100, '2026-07-01T12:00:00Z'),
    ], now);
    assert.equal(summary.recentExerciseCount, 8);
    assert.equal(summary.recentAccuracyPercent, 63);
  });

  it('shows short practice without rounding it to zero', () => {
    const summary = calculateLearningProgress({ ...emptyActivity, totalSeconds: 20 * 60 }, [], now);
    assert.equal(summary.label, '0.3h practice · no recent results');
  });

  it('does not double count lesson time in both activity and statistics', () => {
    const summary = calculateLearningProgress({ ...emptyActivity, totalSeconds: 2 * 3600 }, [result('a', 1, 1)], now);
    assert.equal(summary.practiceHours, 2);
  });
});
