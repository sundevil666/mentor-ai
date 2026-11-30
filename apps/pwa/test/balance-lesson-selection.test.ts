import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectBalanceLesson } from '../src/services/balance-lesson-selection.js';

const lessons = [
  { templateKey: 'speaking-normal', title: 'Speaking', category: 'speaking', minutes: 9, addedAt: '2026-11-29', recommendedStudyWindow: 'высокий' },
  { templateKey: 'speaking-light', title: 'Speaking light', category: 'speaking', minutes: 4, addedAt: '2026-11-29', recommendedStudyWindow: 'лёгкий' },
  { templateKey: 'vocabulary', title: 'Vocabulary', category: 'vocabulary', minutes: 5, addedAt: '2026-11-20' },
];

test('daily vocabulary goal never suggests a speaking lesson', () => {
  assert.equal(selectBalanceLesson('vocabulary', 'high', lessons)?.templateKey, 'vocabulary');
});

test('effort changes the lesson only inside the daily skill', () => {
  assert.equal(selectBalanceLesson('speaking', 'high', lessons)?.templateKey, 'speaking-normal');
  assert.equal(selectBalanceLesson('speaking', 'recovery', lessons)?.templateKey, 'speaking-light');
});

test('a balance skill without a lesson keeps its category route', () => {
  assert.equal(selectBalanceLesson('reading', 'high', lessons), null);
});
