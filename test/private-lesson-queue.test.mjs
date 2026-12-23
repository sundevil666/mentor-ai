import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  collectPendingLessons,
  criticalAgeMs,
  describeQueue,
  fingerprintLesson,
  synchronizeLessonQueue,
  warningAgeMs,
} from '../scripts/private-lesson-queue.mjs';

const lesson = {
  id: 'private-test-lesson',
  title: 'Private test lesson',
  createdAt: '2026-09-12T00:00:00.000Z',
  exercises: [],
};

test('detects new and edited lessons by content fingerprint', () => {
  const now = new Date('2026-09-12T12:00:00.000Z');
  const library = { version: 1, lessons: [lesson] };
  const first = collectPendingLessons(library, { syncedFingerprints: {}, pendingSince: {} }, now);
  assert.equal(first.pending.length, 1);

  const synced = { syncedFingerprints: { [lesson.id]: fingerprintLesson(lesson) }, pendingSince: {} };
  assert.equal(collectPendingLessons(library, synced, now).pending.length, 0);
  assert.equal(collectPendingLessons({ ...library, lessons: [{ ...lesson, title: 'Edited' }] }, synced, now).pending.length, 1);
});

test('raises warning at 30 days and critical status at 60 days', () => {
  const now = new Date('2026-09-12T12:00:00.000Z');
  const library = { version: 1, lessons: [lesson] };
  const warning = describeQueue(library, {
    pendingSince: { [lesson.id]: new Date(now.getTime() - warningAgeMs).toISOString() },
    syncedFingerprints: {},
  }, now);
  assert.equal(warning.severity, 'warning');

  const critical = describeQueue(library, {
    pendingSince: { [lesson.id]: new Date(now.getTime() - criticalAgeMs).toISOString() },
    syncedFingerprints: {},
  }, now);
  assert.equal(critical.severity, 'critical');
});

test('keeps lessons pending on failure and respects the daily attempt gate', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mentor-ai-lesson-queue-'));
  const paths = await writeFixture(directory);
  let requests = 0;
  const failed = await synchronizeLessonQueue({
    ...paths,
    now: () => new Date('2026-09-12T12:00:00.000Z'),
    fetchImpl: async () => { requests += 1; return new Response('{"data":{"message":"quota"}}', { status: 500 }); },
  });
  assert.equal(failed.reason, 'failed');
  assert.equal(failed.pendingCount, 1);

  const gated = await synchronizeLessonQueue({
    ...paths,
    now: () => new Date('2026-09-12T13:00:00.000Z'),
    fetchImpl: async () => { requests += 1; return new Response('{}', { status: 200 }); },
  });
  assert.equal(gated.reason, 'not-due');
  assert.equal(requests, 1);
});

test('marks uploaded lesson versions as synchronized after success', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mentor-ai-lesson-queue-'));
  const paths = await writeFixture(directory);
  let uploaded;
  let verified;
  const result = await synchronizeLessonQueue({
    ...paths,
    force: true,
    now: () => new Date('2026-09-12T12:00:00.000Z'),
    fetchImpl: async (url, init) => {
      const requestBody = JSON.parse(init.body);
      if (requestBody.action === 'verify') {
        assert.equal(url, paths.apiUrl);
        verified = requestBody;
        return new Response(JSON.stringify({ data: { ids: [lesson.id] } }), { status: 200 });
      }
      assert.equal(url, paths.apiUrl);
      uploaded = requestBody;
      return new Response('{"data":{"importedCount":1}}', { status: 200 });
    },
  });
  assert.equal(result.reason, 'synchronized');
  assert.equal(result.pendingCount, 0);
  assert.deepEqual(uploaded, { lessons: [lesson] });
  assert.deepEqual(verified, { action: 'verify', ids: [lesson.id] });
  const state = JSON.parse(await readFile(paths.statePath, 'utf8'));
  assert.equal(state.syncedFingerprints[lesson.id], fingerprintLesson(lesson));
  const clearedLibrary = JSON.parse(await readFile(paths.libraryPath, 'utf8'));
  assert.deepEqual(clearedLibrary.lessons, []);
});

test('keeps an acknowledged import pending when database verification misses it', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mentor-ai-lesson-queue-'));
  const paths = await writeFixture(directory);
  const result = await synchronizeLessonQueue({
    ...paths,
    force: true,
    fetchImpl: async (_url, init) => new Response(
      JSON.stringify(JSON.parse(init.body).action === 'verify' ? { data: { ids: [] } } : { data: { importedCount: 1 } }),
      { status: 200 },
    ),
  });
  assert.equal(result.reason, 'failed');
  assert.equal(result.pendingCount, 1);
  assert.equal((await readLibraryFixture(paths)).lessons.length, 1);
});

test('keeps an acknowledged import pending when database verification is unavailable', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mentor-ai-lesson-queue-'));
  const paths = await writeFixture(directory);
  const result = await synchronizeLessonQueue({
    ...paths,
    force: true,
    fetchImpl: async (_url, init) => JSON.parse(init.body).action === 'verify'
      ? new Response('', { status: 405 })
      : new Response('{"data":{"importedCount":1}}', { status: 200 }),
  });
  assert.equal(result.reason, 'failed');
  assert.equal(result.pendingCount, 1);
  assert.equal((await readLibraryFixture(paths)).lessons.length, 1);
});

test('retries an unverified lesson and clears it only after database confirmation', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mentor-ai-lesson-queue-'));
  const paths = await writeFixture(directory);
  let stored = false;
  let imports = 0;
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(init.body);
    if (body.action === 'verify') {
      return new Response(JSON.stringify({ data: { ids: stored ? [lesson.id] : [] } }), { status: 200 });
    }
    imports += 1;
    return new Response('{"data":{"importedCount":1}}', { status: 200 });
  };
  const first = await synchronizeLessonQueue({ ...paths, fetchImpl, now: () => new Date('2026-09-12T12:00:00Z') });
  assert.equal(first.reason, 'failed');
  assert.equal(first.pendingCount, 1);
  stored = true;
  const retry = await synchronizeLessonQueue({ ...paths, fetchImpl, now: () => new Date('2026-09-13T12:01:00Z') });
  assert.equal(retry.reason, 'synchronized');
  assert.equal(imports, 2);
  assert.deepEqual((await readLibraryFixture(paths)).lessons, []);
});

test('keeps lessons queued when an HTTP 200 response is not an import acknowledgement', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'mentor-ai-lesson-queue-'));
  const paths = await writeFixture(directory);
  const result = await synchronizeLessonQueue({
    ...paths,
    force: true,
    fetchImpl: async () => new Response('<!doctype html><html></html>', { status: 200 }),
  });
  assert.equal(result.reason, 'failed');
  assert.equal(result.pendingCount, 1);
  assert.equal((await readLibraryFixture(paths)).lessons.length, 1);
});

async function readLibraryFixture(paths) {
  return JSON.parse(await readFile(paths.libraryPath, 'utf8'));
}

async function writeFixture(directory) {
  const libraryPath = join(directory, 'lesson-library.json');
  const statePath = join(directory, 'lesson-sync-state.json');
  const tokenPath = join(directory, 'token');
  await writeFile(libraryPath, JSON.stringify({ version: 1, updatedAt: lesson.createdAt, lessons: [lesson] }));
  await writeFile(tokenPath, 'test-token');
  return { libraryPath, statePath, tokenPath, apiUrl: 'https://example.test/import' };
}
