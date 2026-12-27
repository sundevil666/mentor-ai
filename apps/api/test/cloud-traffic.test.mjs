import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/traffic_test';
const { getPostgresPool } = await import('../dist/repositories/postgres-client.js');
const { learningStateRepository } = await import('../dist/repositories/learning-state.repository.js');
const { learningStateService } = await import('../dist/services/learning-state.service.js');
const { listPersonalReadingBookVersions, synchronizePersonalReadingBooks } = await import('../dist/services/personal-reading-books.service.js');
const pool = getPostgresPool();
const user = { id: 'traffic-user', email: 'test@example.com', displayName: 'Test' };

describe('cloud traffic boundaries', () => {
  it('does not transfer or rewrite activity history when a sync has no new events', async () => {
    const calls = [];
    const totals = {
      grammarSeconds: 0, listeningSeconds: 60, speakingSeconds: 0, phrasesSeconds: 0,
      audioSeconds: 0, readingSeconds: 0, vocabularySeconds: 0, totalSeconds: 60, updatedAt: null,
    };
    pool.query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes("state->'learningActivityTotals'")) {
        return { rows: [{ learning_activity_totals: totals, content_progress: [], statistics_snapshots: [] }] };
      }
      return { rows: [], rowCount: 1 };
    };
    const unchanged = await learningStateService.mergeLearningActivityEvents([], user, totals);
    assert.deepEqual(unchanged.acknowledgedIds, []);
    assert.equal(unchanged.totals.listeningSeconds, 60);
    assert.equal(calls.some(({ sql }) => /UPDATE learning_states/.test(sql)), false);
    assert.equal(calls.some(({ sql }) => sql.includes("state->'learningActivityEvents'")), false);

    await learningStateService.mergeLearningActivityEvents([], user, { ...totals, listeningSeconds: 90 });
    const updates = calls.filter(({ sql }) => /UPDATE learning_states/.test(sql));
    assert.equal(updates.length, 1);
    assert.equal(updates[0].params[1], 'learningActivityTotals');
    assert.equal(JSON.parse(updates[0].params[2]).listeningSeconds, 90);
  });

  it('does not rewrite unchanged content progress on daily sync', async () => {
    const calls = [];
    const progress = {
      id: 'reading:book-1', studentId: user.id, category: 'reading', contentId: 'book-1',
      position: 12, furthestPosition: 12, completed: false, updatedAt: '2026-12-01T10:00:00.000Z',
      sourceDeviceId: 'device-1',
    };
    pool.query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes("state->'contentProgress'")) return { rows: [{ student_id: user.id, content_progress: [progress] }] };
      return { rows: [], rowCount: 1 };
    };
    const sameProgress = Object.fromEntries(Object.entries(progress).reverse());
    assert.deepEqual(await learningStateService.mergeContentProgress([sameProgress], user), [progress]);
    assert.equal(calls.some(({ sql }) => /UPDATE learning_states/.test(sql)), false);
    await learningStateService.mergeContentProgress([{ ...progress, position: 15, furthestPosition: 15, updatedAt: '2026-12-01T10:01:00.000Z' }], user);
    assert.equal(calls.filter(({ sql }) => /UPDATE learning_states/.test(sql)).length, 1);
  });

  it('reads only requested state fields and never sends unrelated archives back in a patch', async () => {
    const calls = [];
    pool.query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('jsonb_object_agg')) return { rows: [{ state: { recommendations: [] } }] };
      return { rows: [], rowCount: 1 };
    };
    assert.deepEqual(await learningStateService.getRecommendations(user), []);
    const read = calls.find((call) => call.sql.includes('jsonb_object_agg'));
    assert.deepEqual(read.params[1], ['recommendations']);
    await learningStateRepository.writeFields({ recommendations: [] }, user, ['currentLesson']);
    const write = calls.at(-1);
    assert.deepEqual(JSON.parse(write.params[1]), { recommendations: [] });
    assert.deepEqual(write.params[2], ['currentLesson']);
    assert.match(write.sql, /state \|\|/);
  });

  it('exchanges book versions without reading book bodies and filters unchanged downloads in SQL', async () => {
    const calls = [];
    pool.query = async (sql, params) => {
      calls.push({ sql, params });
      if (sql.includes('AS version')) return { rows: [{ book_id: 'book-1', version: '2026-10-21T12:00:00.000Z' }] };
      return { rows: [], rowCount: 0 };
    };
    const known = await listPersonalReadingBookVersions(user);
    assert.deepEqual(known, { 'book-1': '2026-10-21T12:00:00.000Z' });
    assert.equal(calls.some((call) => /SELECT archive\s/.test(call.sql)), false);
    assert.deepEqual(await synchronizePersonalReadingBooks([], user, known), []);
    const download = calls.at(-1);
    assert.match(download.sql, /IS DISTINCT FROM/);
    assert.deepEqual(JSON.parse(download.params[2]), known);
    assert.equal(calls.filter((call) => call.sql.includes('INSERT INTO')).length, 0);
  });
});
