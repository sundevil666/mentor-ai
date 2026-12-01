import type { Exercise, LocalEvaluationRule } from '@mentor-ai/shared';
import { normalizeSpokenAnswerWords } from './dialogue-speech.js';

function normalizeAnswer(value: string): string {
  return (value.toLocaleLowerCase('en').match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)?/gu) ?? []).join(' ');
}

export function requiresExactLessonAnswer(exercise: Exercise, rules: LocalEvaluationRule[]): boolean {
  return Boolean(exercise.expectedResponse?.trim()
    || rules.some((rule) => rule.exerciseId === exercise.id && rule.acceptedResponses.some((response) => response.trim())));
}

export function isLessonAnswerReady(exercise: Exercise, answer: string, rules: LocalEvaluationRule[]): boolean {
  const normalized = normalizeAnswer(answer);
  if (!normalized) return false;
  const accepted = [
    exercise.expectedResponse,
    ...rules.filter((rule) => rule.exerciseId === exercise.id).flatMap((rule) => rule.acceptedResponses),
  ].filter((response): response is string => Boolean(response?.trim()));
  if (!accepted.length) return true;
  if (accepted.some((response) => normalizeAnswer(response) === normalized)) return true;
  if (!requiresSpokenLessonAnswer(exercise)) return false;
  const spoken = normalizeSpokenAnswerWords(answer).join(' ');
  return accepted.some((response) => normalizeSpokenAnswerWords(response).join(' ') === spoken);
}

export function requiresSpokenLessonAnswer(
  exercise: Pick<Exercise, 'type' | 'expectedResponse' | 'options'>,
): boolean {
  if (exercise.type === 'dialogue-translation' || exercise.type === 'repeat-speaking') return true;
  if (exercise.type === 'vocabulary-recall' && exercise.options?.length && exercise.expectedResponse?.trim()) return true;
  return exercise.type !== 'listening-text'
    && Boolean(exercise.expectedResponse?.trim())
    && !exercise.options?.length;
}
