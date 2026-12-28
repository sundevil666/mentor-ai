import type { GeneratedLesson } from '@mentor-ai/shared';
import { mentorDb } from './indexed-db.js';
import { readAuthSession } from './auth.js';
import { synchronizeLocalLessons } from './api-client.js';

type PendingLesson = { id: string; ownerId: string | null; content: string };
const retryIntervalMs = 15 * 60 * 1_000;
let lastAttemptAt = 0;
let activeSync: Promise<number> | null = null;
export let localLessonSyncError: string | null = null;

function notifyQueueChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('mentor-ai:local-lessons-changed'));
}

export async function saveImportedLessons(lessons: GeneratedLesson[]): Promise<{ added: number; updated: number }> {
  const db = await mentorDb;
  const tx = db.transaction(['lessons', 'lesson-upload-outbox'], 'readwrite');
  const ownerId = readAuthSession()?.user.id ?? null;
  let added = 0;
  let updated = 0;
  for (const lesson of lessons) {
    const existing = await tx.objectStore('lessons').get(lesson.id) as GeneratedLesson | undefined;
    const stored = existing ? { ...lesson, createdAt: existing.createdAt } : lesson;
    await tx.objectStore('lessons').put(stored);
    await tx.objectStore('lesson-upload-outbox').put({ id: lesson.id, ownerId, content: JSON.stringify(stored) });
    if (existing) updated += 1;
    else added += 1;
  }
  await tx.done;
  notifyQueueChanged();
  return { added, updated };
}

export async function pendingLocalLessonCount(): Promise<number> {
  return (await mentorDb).count('lesson-upload-outbox');
}

export function syncLocalLessons(force = false): Promise<number> {
  if (activeSync) return activeSync;
  if (!force && Date.now() - lastAttemptAt < retryIntervalMs) return Promise.resolve(0);
  if (typeof navigator !== 'undefined' && !navigator.onLine) return Promise.resolve(0);
  const ownerId = readAuthSession()?.user.id;
  if (!ownerId) return Promise.resolve(0);
  lastAttemptAt = Date.now();
  activeSync = uploadPending(ownerId)
    .then((count) => { localLessonSyncError = null; notifyQueueChanged(); return count; })
    .catch((error: unknown) => {
      localLessonSyncError = error instanceof Error ? error.message : 'Upload failed.';
      notifyQueueChanged();
      throw error;
    })
    .finally(() => { activeSync = null; });
  return activeSync;
}

async function uploadPending(ownerId: string): Promise<number> {
  const db = await mentorDb;
  const pending = (await db.getAll('lesson-upload-outbox') as PendingLesson[])
    .filter((entry) => !entry.ownerId || entry.ownerId === ownerId);
  let uploaded = 0;
  for (let offset = 0; offset < pending.length; offset += 20) {
    const batch = pending.slice(offset, offset + 20);
    const lessons = batch.map((entry) => JSON.parse(entry.content) as GeneratedLesson);
    const storedIds = await synchronizeLocalLessons(lessons);
    if (batch.some((entry) => !storedIds.includes(entry.id))) throw new Error('Some lessons were not verified in the database.');
    const tx = db.transaction('lesson-upload-outbox', 'readwrite');
    for (const entry of batch) {
      const current = await tx.store.get(entry.id) as PendingLesson | undefined;
      if (current?.content === entry.content) await tx.store.delete(entry.id);
    }
    await tx.done;
    uploaded += batch.length;
  }
  return uploaded;
}
