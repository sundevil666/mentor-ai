import type { GeneratedLesson } from '@mentor-ai/shared';

export type PendingLesson = { id: string; ownerId: string | null; content: string };
export type StagedLesson = { lesson: GeneratedLesson; pending: PendingLesson };

export interface LocalLessonQueueStore {
  getLesson(id: string): Promise<GeneratedLesson | undefined>;
  saveBatch(entries: StagedLesson[]): Promise<void>;
  listPending(): Promise<PendingLesson[]>;
  deleteIfCurrent(entry: PendingLesson): Promise<void>;
}

export async function queueImportedLessons(
  storage: LocalLessonQueueStore,
  lessons: GeneratedLesson[],
  ownerId: string | null,
): Promise<{ added: number; updated: number }> {
  const entries: StagedLesson[] = [];
  let added = 0;
  let updated = 0;
  for (const lesson of lessons) {
    const existing = await storage.getLesson(lesson.id);
    const stored = existing ? { ...lesson, createdAt: existing.createdAt } : lesson;
    entries.push({ lesson: stored, pending: { id: stored.id, ownerId, content: JSON.stringify(stored) } });
    if (existing) updated += 1;
    else added += 1;
  }
  await storage.saveBatch(entries);
  return { added, updated };
}

export async function uploadQueuedLessons(
  storage: LocalLessonQueueStore,
  ownerId: string,
  upload: (lessons: GeneratedLesson[]) => Promise<string[]>,
): Promise<number> {
  const pending = (await storage.listPending()).filter((entry) => !entry.ownerId || entry.ownerId === ownerId);
  let uploaded = 0;
  for (let offset = 0; offset < pending.length; offset += 20) {
    const batch = pending.slice(offset, offset + 20);
    const storedIds = await upload(batch.map((entry) => JSON.parse(entry.content) as GeneratedLesson));
    if (batch.some((entry) => !storedIds.includes(entry.id))) {
      throw new Error('Some lessons were not verified in the database.');
    }
    for (const entry of batch) await storage.deleteIfCurrent(entry);
    uploaded += batch.length;
  }
  return uploaded;
}
