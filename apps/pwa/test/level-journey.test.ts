import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { initialStudentModel, type LearningActivityEvent, type MovieLearningReport, type StatisticsSnapshot } from '@mentor-ai/shared';
import { calculateLevelJourney } from '../src/services/level-journey.js';

const emptyActivity = { grammarSeconds: 0, listeningSeconds: 0, speakingSeconds: 0, phrasesSeconds: 0, audioSeconds: 0, readingSeconds: 0, vocabularySeconds: 0, totalSeconds: 0, updatedAt: null };
const now = new Date('2026-09-04T12:00:00Z');
function event(id: string, daysAgo: number, minutes: number): LearningActivityEvent {
  const endedAt = new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
  return { id, studentId: 'student', kind: 'listening', contentId: id, activeSeconds: minutes * 60,
    sourceDeviceId: 'device', startedAt: new Date(Date.parse(endedAt) - minutes * 60_000).toISOString(), endedAt };
}
function snapshot(id: string, daysAgo: number, minutes: number): StatisticsSnapshot {
  return { id, studentId: 'student', sessionId: id, lessonId: id, accuracy: 0.8,
    averageResponseTimeMs: 2000, attempts: 3, completedExercises: 3, audioReplays: 0,
    speechAttempts: 0, pronunciationIssueCount: 0, pronunciationFocus: [], activeSeconds: minutes * 60,
    fatigueSignal: { value: 0, confidence: 0 }, createdAt: new Date(now.getTime() - daysAgo * 86_400_000).toISOString() };
}
function movie(id: string, daysAgo: number): MovieLearningReport {
  const date = new Date(now.getTime() - daysAgo * 86_400_000).toISOString();
  return { id, studentId: 'student', movieTitle: id, watchedAt: date, report: 'Saved report',
    sourceDeviceId: 'device', createdAt: date, updatedAt: date };
}

describe('level journey forecast', () => {
  it('pauses without a recent measured pace', () => {
    const journey = calculateLevelJourney(initialStudentModel, emptyActivity, [], [], now);
    assert.equal(journey.daysRemaining, null);
    assert.match(journey.label, /pace paused/);
  });

  it('keeps a reviewed A2 to B1 stage when a few results lower the model score', () => {
    const skill = { ...initialStudentModel.vocabulary, score: { ...initialStudentModel.vocabulary.score, value: 0.68 } };
    const lowerModel = { ...initialStudentModel, vocabulary: skill, grammar: skill, listening: skill, speaking: skill };
    const suggested = calculateLevelJourney(lowerModel, emptyActivity, [], [], now);
    const reviewed = calculateLevelJourney(lowerModel, emptyActivity, [], [], now, [],
      { currentLevel: 'A2', nextLevel: 'B1' });
    assert.notEqual(suggested.currentLevel, 'A2');
    assert.equal(reviewed.currentLevel, 'A2');
    assert.equal(reviewed.nextLevel, 'B1');
  });

  it('projects from calendar days and keeps one new exercise from halving the forecast', () => {
    const history = Array.from({ length: 28 }, (_, i) => event(`day-${i}`, i, 20));
    const activity = { ...emptyActivity, listeningSeconds: 28 * 20 * 60, totalSeconds: 28 * 20 * 60, updatedAt: now.toISOString() };
    const before = calculateLevelJourney(initialStudentModel, activity, [], history, now);
    const after = calculateLevelJourney(initialStudentModel, activity, [], [...history, event('extra', 0, 20)], now);
    assert.ok(before.daysRemaining !== null && after.daysRemaining !== null);
    assert.ok(after.daysRemaining! > before.daysRemaining! * 0.9);
  });

  it('avoids counting the same lesson in events and statistics twice', () => {
    const activity = { ...emptyActivity, listeningSeconds: 1200, totalSeconds: 1200, updatedAt: now.toISOString() };
    const together = calculateLevelJourney(initialStudentModel, activity, [snapshot('lesson', 0, 20)], [event('lesson', 0, 20)], now);
    const activityOnly = calculateLevelJourney(initialStudentModel, activity, [], [event('lesson', 0, 20)], now);
    assert.equal(together.daysRemaining, activityOnly.daysRemaining);
  });

  it('ignores a migrated lifetime batch as recent daily practice', () => {
    const batch = { ...event('batch', 0, 240), contentId: 'historic-device-baseline' };
    const journey = calculateLevelJourney(initialStudentModel, emptyActivity, [], [batch], now);
    assert.equal(journey.daysRemaining, null);
  });

  it('lets a film report move the estimate without treating it as a full film runtime', () => {
    const before = calculateLevelJourney(initialStudentModel, emptyActivity, [], [], now);
    const after = calculateLevelJourney(initialStudentModel, emptyActivity, [], [], now, [movie('film', 0)]);
    assert.ok(after.progressPercent > before.progressPercent);
    assert.ok(after.daysRemaining !== null);
    assert.equal(after.movieReportCount, 1);
    assert.equal(after.recordedMinutesPerDay, 0);
    assert.ok(after.movieCreditMinutesPerDay > 0);
  });

  it('separates recorded audio playback from estimated film credit', () => {
    const audio = { ...event('audio', 0, 30), kind: 'audio' as const };
    const journey = calculateLevelJourney(initialStudentModel, emptyActivity, [], [audio], now, [movie('film', 0)]);
    assert.equal(journey.recordedMinutesPerDay, journey.movieCreditMinutesPerDay);
    assert.ok(journey.recordedMinutesPerDay > 0);
  });

  it('uses independent first-attempt answers as a bounded pace signal', () => {
    const history = Array.from({ length: 28 }, (_, i) => event(`day-${i}`, i, 20));
    const activity = { ...emptyActivity, listeningSeconds: 28 * 20 * 60, totalSeconds: 28 * 20 * 60, updatedAt: now.toISOString() };
    const base = snapshot('checked', 0, 20);
    const strong = calculateLevelJourney(initialStudentModel, activity, [{ ...base, completedExercises: 20,
      independentCorrectExercises: 20, independentlyAttemptedExercises: 20 }], history, now);
    const assisted = calculateLevelJourney(initialStudentModel, activity, [{ ...base, completedExercises: 20,
      independentCorrectExercises: 0, independentlyAttemptedExercises: 0 }], history, now);
    assert.ok(strong.daysRemaining! < assisted.daysRemaining!);
    assert.ok(strong.daysRemaining! > assisted.daysRemaining! * 0.8);
  });
});
