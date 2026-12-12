import type { PersonalReadingBookArchive } from '@mentor-ai/shared';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { fetchLearningActivityTotals, fetchOfflineLessons, fetchReaderTextLookup, fetchReadingResumeSnapshot, readMyMemoryUsage, ReaderTranslationSignInRequiredError, requestMovieChatReply, saveReadingTranscripts, synchronizePersonalReadingBooks, synchronizeContentProgress, synchronizeLearningActivity, synchronizeLearningEvidence, synchronizeStatisticsSnapshots, upsertSessionHandoff, verifyMovieChatModel } from '../src/services/api-client.js';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe('PWA API client', () => {
  beforeEach(() => {
    globalThis.localStorage = new MemoryStorage();
    globalThis.fetch = async () => {
      throw new Error('Unexpected fetch call.');
    };
  });

  it('does not transfer unchanged book bodies', async () => {
    const book = { book: { id: 'book-1', updatedAt: '2026-10-21T12:00:00.000Z' }, pages: [{ text: 'Private book body' }] } as unknown as PersonalReadingBookArchive;
    const payloads: unknown[] = [];
    globalThis.fetch = async (_url, init) => {
      payloads.push(JSON.parse(String(init?.body)));
      return jsonResponse({ 'book-1': book.book.updatedAt });
    };
    assert.deepEqual(await synchronizePersonalReadingBooks([book]), []);
    assert.deepEqual(payloads, [{ manifest: true }]);
  });

  it('shows a movie chat error returned in the serverless data envelope', async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({ data: { message: 'OpenAI API quota is exhausted.' } }), { status: 503 });
    await assert.rejects(requestMovieChatReply([{ role: 'user', content: 'Hello' }], '', ''), /OpenAI API quota is exhausted\. \(HTTP 503\)/);
  });

  it('sends the selected movie chat model', async () => {
    let body: Record<string, unknown> | undefined;
    globalThis.fetch = async (_url, init) => {
      body = JSON.parse(String(init?.body));
      return jsonResponse({ reply: 'Hello!', model: 'gpt-6-luna' });
    };
    await requestMovieChatReply([{ role: 'user', content: 'Hello' }], '', '', 'gpt-6-luna');
    assert.equal(body?.model, 'gpt-6-luna');
  });

  it('asks the server to verify the selected model', async () => {
    let url = '';
    let body: Record<string, unknown> | undefined;
    globalThis.fetch = async (input, init) => {
      url = String(input);
      body = JSON.parse(String(init?.body));
      return jsonResponse({ model: 'gpt-6-luna' });
    };
    assert.deepEqual(await verifyMovieChatModel('gpt-6-luna'), { model: 'gpt-6-luna' });
    assert.match(url, /\/api\/movie-chat\/verify-model$/);
    assert.deepEqual(body, { model: 'gpt-6-luna' });
  });

  it('uploads only newer books and supplies versions to avoid repeated downloads', async () => {
    const oldVersion = '2026-10-20T12:00:00.000Z';
    const newVersion = '2026-10-21T12:00:00.000Z';
    const books = ['unchanged', 'changed'].map((id) => ({ book: { id, updatedAt: newVersion } })) as PersonalReadingBookArchive[];
    const payloads: Array<Record<string, unknown>> = [];
    globalThis.fetch = async (_url, init) => {
      const payload = JSON.parse(String(init?.body));
      payloads.push(payload);
      return payload.manifest ? jsonResponse({ unchanged: newVersion, changed: oldVersion }) : jsonResponse([]);
    };
    await synchronizePersonalReadingBooks(books);
    assert.deepEqual(payloads[1]?.books, [books[1]]);
    assert.deepEqual(payloads[1]?.knownBooks, { unchanged: newVersion, changed: newVersion });
  });

  it('preserves books locally when the version check is rejected', async () => {
    let calls = 0;
    globalThis.fetch = async () => { calls++; return new Response('{}', { status: 503 }); };
    await assert.rejects(synchronizePersonalReadingBooks([]));
    assert.equal(calls, 1);
  });

  it('counts successful MyMemory translations locally for the current day', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith('/api/reader/lookup')) {
        return jsonResponse({ text: 'hello', translation: 'привет', sourceLanguage: 'en', targetLanguage: 'ru' });
      }
      throw new Error('Unexpected request');
    };

    await fetchReaderTextLookup('hello');
    assert.equal(readMyMemoryUsage().characters, 5);
    assert.equal(calls.length, 1);
    assert.equal(readMyMemoryUsage(new Date(Date.now() + 86_400_000)).characters, 0);
  });

  it('explains an expired Google session without counting a failed translation', async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({ data: { message: 'Google sign-in is required for cloud learning synchronization.' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
    await assert.rejects(fetchReaderTextLookup('hello'), ReaderTranslationSignInRequiredError);
    assert.equal(localStorage.getItem('mentor-ai:mymemory-usage:v1'), null);
  });

  it('sends learning evidence envelopes to synchronization', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse({
        acknowledgements: [{ eventId: 'event-1', status: 'accepted' }],
        acceptedCount: 1,
        pendingAnalysis: false,
        student: { id: 'demo-student' },
        studentModel: { id: 'model-1', studentId: 'demo-student', version: 2 },
        studentModelVersion: 2,
        recommendation: { id: 'recommendation-1', studentId: 'demo-student' },
        recommendations: [],
        statisticsSnapshots: [],
      });
    };

    const result = await synchronizeLearningEvidence(
      [{ id: 'event-1', studentId: 'demo-student', sessionId: 'session-1', type: 'lesson-finished', occurredAt: '2026-06-28T08:00:00.000Z' }],
      [],
      [],
    );

    assert.equal(calls[0]?.url, 'http://localhost:4000/api/synchronization');
    assert.equal(calls[0]?.init?.method, 'POST');
    assert.equal(JSON.parse(String(calls[0]?.init?.body)).events[0].id, 'event-1');
    assert.equal(result.acceptedCount, 1);
  });

  it('requests the full offline catalog through the Vercel-compatible lessons route', async () => {
    const calls: string[] = [];
    globalThis.fetch = async (url) => {
      calls.push(String(url));
      return jsonResponse([]);
    };

    await fetchOfflineLessons('2026-09-01T00:00:00.000Z');

    assert.equal(calls.length, 1);
    assert.match(calls[0]!, /^http:\/\/localhost:4000\/api\/lessons\?offline=1&since=/);
  });

  it('synchronizes active-time chunks and receives account totals', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ acknowledgedIds: ['activity-1'], totals: { listeningSeconds: 60, readingSeconds: 0, speakingSeconds: 0, totalSeconds: 60, updatedAt: '2026-09-04T08:01:00.000Z' } });
    };
    const snapshot = { grammarSeconds: 30, listeningSeconds: 60, speakingSeconds: 0, phrasesSeconds: 0, audioSeconds: 0, readingSeconds: 0, vocabularySeconds: 0, totalSeconds: 90, updatedAt: '2026-09-04T08:01:00.000Z' };
    const result = await synchronizeLearningActivity([{
      id: 'activity-1', studentId: 'demo-student', kind: 'listening', contentId: 'audio-1', activeSeconds: 60,
      sourceDeviceId: 'phone', startedAt: '2026-09-04T08:00:00.000Z', endedAt: '2026-09-04T08:01:00.000Z',
    }], snapshot);
    assert.equal(calls[0]?.url, 'http://localhost:4000/api/synchronization');
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)).activityTotalsSnapshot, snapshot);
    assert.equal(result.totals.listeningSeconds, 60);
  });

  it('refreshes account activity totals without posting an empty synchronization batch', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse({ listeningSeconds: 60, readingSeconds: 120, speakingSeconds: 30, totalSeconds: 210, updatedAt: '2026-09-11T08:01:00.000Z' });
    };

    const result = await fetchLearningActivityTotals();

    assert.equal(calls[0]?.url, 'http://localhost:4000/api/learning-activity-totals');
    assert.equal(calls[0]?.init?.method, undefined);
    assert.equal(result.totalSeconds, 210);
  });

  it('uploads local statistics so an existing device can seed shared storage', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse([]);
    };
    await synchronizeStatisticsSnapshots([]);
    assert.equal(calls[0]?.url, 'http://localhost:4000/api/synchronization');
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { statisticsSnapshots: [] });
  });

  it('uses PUT when publishing a session handoff', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const handoff = {
      id: 'handoff-demo-student-mobile',
      studentId: 'demo-student',
      sourceDevice: 'mobile',
      lesson: { id: 'lesson-1', exercises: [] },
      context: { mode: 'home', isOffline: false, speechAvailable: true, availableMinutes: 6 },
      currentExerciseIndex: 0,
      startedAt: '2026-06-28T08:00:00.000Z',
      exerciseStartedAt: '2026-06-28T08:00:00.000Z',
      events: [],
      results: [],
      speechResults: [],
      updatedAt: '2026-06-28T08:00:00.000Z',
    };

    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse(handoff);
    };

    const saved = await upsertSessionHandoff(handoff as never);

    assert.equal(calls[0]?.url, 'http://localhost:4000/api/session-handoffs');
    assert.equal(calls[0]?.init?.method, 'PUT');
    assert.equal(JSON.parse(String(calls[0]?.init?.body)).id, handoff.id);
    assert.equal(saved.id, handoff.id);
  });

  it('uploads recognized text without microphone audio', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const chunk = {
      id: 'reading-transcript-1', studentId: 'demo-student', bookId: 'book-1', pageIndex: 2,
      text: 'I am reading aloud.', capturedAt: '2026-08-29T12:00:00.000Z', recognitionEngine: 'device-whisper' as const,
    };
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse([chunk]);
    };

    await saveReadingTranscripts([chunk]);

    assert.equal(calls[0]?.url, 'http://localhost:4000/api/reader/reading-transcripts');
    assert.equal(calls[0]?.init?.method, 'POST');
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { chunks: [chunk] });
    assert.equal(String(calls[0]?.init?.body).includes('audio'), false);
  });

  it('requests remote reading progress even when this device has no local progress', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const remoteProgress = {
      id: 'reading:book-1', studentId: 'demo-student', category: 'reading', contentId: 'book-1',
      position: 120, furthestPosition: 120, duration: 500, completed: false,
      sourceDeviceId: 'tablet', updatedAt: '2026-08-30T12:00:00.000Z',
    };
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return jsonResponse([remoteProgress]);
    };

    const result = await synchronizeContentProgress([]);

    assert.equal(calls[0]?.url, 'http://localhost:4000/api/synchronization');
    assert.equal(calls[0]?.init?.keepalive, true);
    assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { progress: [] });
    assert.equal(result[0]?.furthestPosition, 120);
  });

  it('throws on failed synchronization responses', async () => {
    globalThis.fetch = async () => new Response('', { status: 500 });

    await assert.rejects(() => synchronizeLearningEvidence([], [], []), /Synchronization failed\. \(HTTP 500\)/);
  });

  it('includes the server explanation and status in synchronization errors', async () => {
    globalThis.fetch = async () => new Response(JSON.stringify({
      data: { message: 'Google sign-in is required for cloud learning synchronization.' },
    }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });

    await assert.rejects(
      () => synchronizeLearningEvidence([], [], []),
      /Google sign-in is required for cloud learning synchronization\. \(HTTP 401\)/,
    );
  });

  it('loads the reading resume snapshot as JSON', async () => {
    globalThis.fetch = async () => jsonResponse({ devices: [], serverTime: '2026-09-10T12:00:00.000Z' });
    const snapshot = await fetchReadingResumeSnapshot('book-1');
    assert.equal(snapshot.serverTime, '2026-09-10T12:00:00.000Z');
  });

  it('reports an unavailable reader sync endpoint instead of exposing an HTML parse error', async () => {
    globalThis.fetch = async () => new Response('<!doctype html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
    await assert.rejects(() => fetchReadingResumeSnapshot('book-1'), /temporarily unavailable/);
  });
});

function jsonResponse(data: unknown): Response {
  return new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
