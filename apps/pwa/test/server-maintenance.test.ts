import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { isServerMaintenanceDue, runServerMaintenance, serverMaintenanceIntervalMs, serverMaintenanceRetryIntervalMs } from '../src/services/server-maintenance.js';

describe('daily server maintenance gate', () => {
  const values = new Map<string, string>();

  beforeEach(() => {
    values.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
  });

  it('runs once per day and records only a successful batch', async () => {
    const first = new Date('2026-09-11T08:00:00.000Z');
    let calls = 0;
    assert.equal(await runServerMaintenance(async () => { calls += 1; }, { now: () => first }), true);
    assert.equal(await runServerMaintenance(async () => { calls += 1; }, { now: () => new Date(first.getTime() + 60_000) }), false);
    assert.equal(calls, 1);
    assert.equal(isServerMaintenanceDue(first.getTime() + serverMaintenanceIntervalMs), true);
  });

  it('retries failures after 15 minutes and permits explicit retries', async () => {
    const first = new Date('2026-09-11T08:00:00.000Z');
    await assert.rejects(runServerMaintenance(async () => { throw new Error('quota'); }, { now: () => first }));
    assert.equal(isServerMaintenanceDue(first.getTime() + serverMaintenanceRetryIntervalMs - 1), false);
    assert.equal(isServerMaintenanceDue(first.getTime() + serverMaintenanceRetryIntervalMs), true);
    let calls = 0;
    assert.equal(await runServerMaintenance(async () => { calls++; }, { now: () => new Date(first.getTime() + 60_000) }), false);
    assert.equal(await runServerMaintenance(async () => { calls++; }, { force: true }), true);
    assert.equal(calls, 1);
  });

  it('keeps account and book-library windows independent', async () => {
    await runServerMaintenance(async () => {}, { scope: ':first' });
    assert.equal(isServerMaintenanceDue(Date.now(), ':first'), false);
    assert.equal(isServerMaintenanceDue(Date.now(), ':second'), true);
    assert.equal(isServerMaintenanceDue(Date.now(), ':books:first'), true);
  });

  it('deduplicates concurrent wakeups', async () => {
    let release!: () => void;
    let calls = 0;
    const pending = new Promise<void>((resolve) => { release = resolve; });
    const first = runServerMaintenance(async () => { calls += 1; await pending; });
    const second = runServerMaintenance(async () => { calls += 1; });
    release();
    assert.equal(await first, true);
    assert.equal(await second, true);
    assert.equal(calls, 1);
  });
});
