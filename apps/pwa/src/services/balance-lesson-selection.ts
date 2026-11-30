import type { LearningBalanceKind } from './learning-balance';
import { lessonEffort, type LessonCapacity } from './lesson-capacity.js';

export interface BalanceLessonChoice {
  templateKey: string;
  title: string;
  category: string;
  minutes: number;
  addedAt: string;
  recommendedStudyWindow?: string;
}

/** A daily balance goal may only suggest lessons for its own skill. */
export function selectBalanceLesson(
  kind: LearningBalanceKind,
  capacity: LessonCapacity,
  lessons: BalanceLessonChoice[],
): BalanceLessonChoice | null {
  const matching = lessons.filter((lesson) => lesson.category === kind);
  const effort = matching.filter((lesson) => lessonEffort(lesson.recommendedStudyWindow) === capacity);
  const candidates = effort.length ? effort : matching;
  return [...candidates].sort((a, b) => b.addedAt.localeCompare(a.addedAt) || a.templateKey.localeCompare(b.templateKey))[0] ?? null;
}
