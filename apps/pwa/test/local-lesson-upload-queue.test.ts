import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { GeneratedLesson } from '@mentor-ai/shared';
import {
  queueImportedLessons,
  uploadQueuedLessons,
  type LocalLessonQueueStore,
  type PendingLesson,
  type StagedLesson,
} from '../src/services/local-lesson-upload-queue.js';

const lesson = (title: string, createdAt = '2026-01-01T00:00:00Z') => ({
  id: 'private-speaking-1', title, createdAt, exercises: [],
}) as unknown as GeneratedLesson;

function memoryStore(): LocalLessonQueueStore & {
  lessons: Map<string, GeneratedLesson>;
  pending: Map<string, PendingLesson>;
} {
  const lessons = new Map<string, GeneratedLesson>();
  const pending = new Map<string, PendingLesson>();
  return {
    lessons,
    pending,
    async getLesson(id) { return lessons.get(id); },
    async saveBatch(entries: StagedLesson[]) {
      for (const entry of entries) {
        lessons.set(entry.lesson.id, entry.lesson);
        pending.set(entry.pending.id, entry.pending);
      }
    },
    async listPending() { return [...pending.values()]; },
    async deleteIfCurrent(entry) {
      if (pending.get(entry.id)?.content === entry.content) pending.delete(entry.id);
    },
  };
}

it('keeps an imported lesson available locally and queued when the database upload fails', async () => {
  const storage = memoryStore();
  assert.deepEqual(await queueImportedLessons(storage, [lesson('First')], 'owner'), { added: 1, updated: 0 });
  assert.equal(storage.lessons.get('private-speaking-1')?.title, 'First');
  assert.equal(storage.pending.size, 1);

  await assert.rejects(uploadQueuedLessons(storage, 'owner', async () => { throw new Error('Database unavailable'); }), /Database unavailable/);
  assert.equal(storage.pending.size, 1);
  assert.equal(storage.lessons.get('private-speaking-1')?.title, 'First');

  assert.equal(await uploadQueuedLessons(storage, 'owner', async (lessons) => lessons.map((item) => item.id)), 1);
  assert.equal(storage.pending.size, 0);
  assert.equal(storage.lessons.get('private-speaking-1')?.title, 'First');
});

it('retains the queue without a matching database acknowledgement', async () => {
  const storage = memoryStore();
  await queueImportedLessons(storage, [lesson('First')], 'owner');
  await assert.rejects(uploadQueuedLessons(storage, 'owner', async () => []), /not verified/);
  assert.equal(storage.pending.size, 1);
});

it('keeps a newer imported version queued when an older upload finishes', async () => {
  const storage = memoryStore();
  await queueImportedLessons(storage, [lesson('First')], 'owner');
  await uploadQueuedLessons(storage, 'owner', async (lessons) => {
    assert.equal(lessons[0]?.title, 'First');
    assert.deepEqual(await queueImportedLessons(storage, [lesson('Revised', '2026-02-01T00:00:00Z')], 'owner'), { added: 0, updated: 1 });
    return lessons.map((item) => item.id);
  });
  assert.equal(storage.lessons.get('private-speaking-1')?.createdAt, '2026-01-01T00:00:00Z');
  assert.equal(storage.pending.size, 1);
  assert.equal(JSON.parse(storage.pending.get('private-speaking-1')!.content).title, 'Revised');
});

it('does not upload another account’s queued lesson', async () => {
  const storage = memoryStore();
  await queueImportedLessons(storage, [lesson('First')], 'other-owner');
  assert.equal(await uploadQueuedLessons(storage, 'owner', async () => { throw new Error('Unexpected upload'); }), 0);
  assert.equal(storage.pending.size, 1);
});
