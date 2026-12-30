import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { LearningEvent } from '@mentor-ai/shared';
import { countSpeechAttempts } from '../src/services/lesson-speech-evidence.js';

it('counts every recording for the current exercise, including one with no transcript', () => {
  const events = [
    { exerciseId: 'target', type: 'speech-attempted', occurredAt: '2026-01-01T10:00:00Z' },
    { exerciseId: 'other', type: 'speech-attempted', occurredAt: '2026-01-01T10:01:00Z' },
    { exerciseId: 'target', type: 'speech-attempted', occurredAt: '2026-01-01T10:02:00Z' },
    { exerciseId: 'target', type: 'speech-attempted', occurredAt: '2026-01-01T10:04:00Z' },
  ] as LearningEvent[];
  assert.equal(countSpeechAttempts(events, 'target', '2026-01-01T10:00:00Z', '2026-01-01T10:03:00Z'), 2);
});
