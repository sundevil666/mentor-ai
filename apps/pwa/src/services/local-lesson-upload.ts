import type { GeneratedLesson } from '@mentor-ai/shared';
import { mentorDb } from './indexed-db.js';
import { readAuthSession } from './auth.js';
import { synchronizeLocalLessons } from './api-client.js';
import { queueImportedLessons, uploadQueuedLessons, type LocalLessonQueueStore, type PendingLesson, type StagedLesson } from './local-lesson-upload-queue.js';

const retryIntervalMs = 15 * 60 * 1_000;
let lastAttemptAt = 0;
let activeSync: Promise<number> | null = null;
export let localLessonSyncError: string | null = null;

function notifyQueueChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('mentor-ai:local-lessons-changed'));
}

const indexedDbStorage: LocalLessonQueueStore = {
  async getLesson(id) {
    return (await mentorDb).get('lessons', id) as Promise<GeneratedLesson | undefined>;
  },
  async saveBatch(entries: StagedLesson[]) {
    const tx = (await mentorDb).transaction(['lessons', 'lesson-upload-outbox'], 'readwrite');
    for (const entry of entries) {
      await tx.objectStore('lessons').put(entry.lesson);
      await tx.objectStore('lesson-upload-outbox').put(entry.pending);
    }
    await tx.done;
  },
  async listPending() {
    return (await mentorDb).getAll('lesson-upload-outbox') as Promise<PendingLesson[]>;
  },
  async deleteIfCurrent(entry) {
    const tx = (await mentorDb).transaction('lesson-upload-outbox', 'readwrite');
    const current = await tx.store.get(entry.id) as PendingLesson | undefined;
    if (current?.content === entry.content) await tx.store.delete(entry.id);
    await tx.done;
  },
};

export async function saveImportedLessons(lessons: GeneratedLesson[]): Promise<{ added: number; updated: number }> {
  const result = await queueImportedLessons(indexedDbStorage, lessons, readAuthSession()?.user.id ?? null);
  notifyQueueChanged();
  return result;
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
  activeSync = uploadQueuedLessons(indexedDbStorage, ownerId, synchronizeLocalLessons)
    .then((count) => { localLessonSyncError = null; notifyQueueChanged(); return count; })
    .catch((error: unknown) => {
      localLessonSyncError = error instanceof Error ? error.message : 'Upload failed.';
      notifyQueueChanged();
      throw error;
    })
    .finally(() => { activeSync = null; });
  return activeSync;
}
