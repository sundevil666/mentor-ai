import type { LearningEvent } from '@mentor-ai/shared';

export function countSpeechAttempts(events: LearningEvent[], exerciseId: string, startedAt: string, completedAt: string): number {
  return events.filter((event) => event.exerciseId === exerciseId
    && event.type === 'speech-attempted'
    && event.occurredAt >= startedAt
    && event.occurredAt <= completedAt).length;
}
