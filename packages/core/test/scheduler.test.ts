import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppError } from '@core/errors';
import { startJobScheduler } from '@core/modules/jobs/scheduler';
import { createLocks } from '@core/modules/scheduler/locks';
import { memoryDb } from '@core-test/helpers';

let handle: Awaited<ReturnType<typeof memoryDb>>;
beforeAll(async () => {
  handle = await memoryDb();
});
afterAll(() => handle.close());

describe('scheduler locks', () => {
  it('gives a free lock to the first claimer and refuses others until it expires', async () => {
    const locks = createLocks(handle.db);
    expect(await locks.claim('a', 'laptop', 60_000)).toBe(true);
    expect(await locks.claim('a', 'phone', 60_000)).toBe(false);
    expect(await locks.claim('b', 'phone', 60_000)).toBe(true); // names are independent
  });

  it('lets the holder renew, and anyone take an expired lock', async () => {
    const locks = createLocks(handle.db);
    expect(await locks.claim('renew', 'x', 60_000)).toBe(true);
    expect(await locks.claim('renew', 'x', 60_000)).toBe(true);

    expect(await locks.claim('lapsed', 'x', -1000)).toBe(true);
    expect(await locks.claim('lapsed', 'y', 60_000)).toBe(true);
    expect(await locks.claim('lapsed', 'x', 60_000)).toBe(false);
  });

  it('release frees the lock only for its holder', async () => {
    const locks = createLocks(handle.db);
    await locks.claim('rel', 'x', 60_000);
    await locks.release('rel', 'y');
    expect(await locks.claim('rel', 'z', 60_000)).toBe(false);
    await locks.release('rel', 'x');
    expect(await locks.claim('rel', 'z', 60_000)).toBe(true);
  });
});

describe('job scheduler tick', () => {
  const setup = (over: Record<string, unknown> = {}) => {
    const jobs = {
      refresh: vi.fn(() => Promise.resolve({ added: 2, scored: 3 } as never)),
      usersDueForRefresh: vi.fn(() => Promise.resolve(['u1', 'u2'])),
      claimLock: vi.fn(() => Promise.resolve(true)),
      releaseLock: vi.fn(() => Promise.resolve()),
      siteScan: { resumeAll: vi.fn(() => Promise.resolve()) },
      ...over,
    };
    const log = vi.fn<(msg: string) => void>();
    const sched = startJobScheduler(jobs, { log, everyMs: 3_600_000, tickMs: 1000 });
    return { jobs, log, sched };
  };

  it('refreshes every due user, only asks for those older than everyMs, and releases the lock', async () => {
    const { jobs, sched, log } = setup();
    const before = Date.now();
    await sched.tick();
    sched.stop();
    expect(jobs.refresh).toHaveBeenCalledTimes(2);
    expect(jobs.refresh).toHaveBeenCalledWith('u1', 'schedule');
    const cutoff = (jobs.usersDueForRefresh.mock.calls[0] as unknown as [Date])[0].getTime();
    expect(cutoff).toBeLessThanOrEqual(before - 3_600_000 + 50);
    expect(jobs.claimLock).toHaveBeenCalledWith('scheduler:refresh', expect.any(String), 2000);
    expect(jobs.releaseLock).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith('scheduled refresh: +2 jobs, 3 scored');
  });

  it('does nothing when another runner holds the lock', async () => {
    const { jobs, sched } = setup({ claimLock: vi.fn(() => Promise.resolve(false)) });
    await sched.tick();
    sched.stop();
    expect(jobs.siteScan.resumeAll).toHaveBeenCalledTimes(1); // has its own lock
    expect(jobs.usersDueForRefresh).not.toHaveBeenCalled();
    expect(jobs.releaseLock).not.toHaveBeenCalled();
  });

  it('keeps going after a failing user, staying quiet for busy or profile-less ones', async () => {
    const refresh = vi
      .fn()
      .mockRejectedValueOnce(new AppError('BUSY', 'busy'))
      .mockRejectedValueOnce(new AppError('PROFILE_REQUIRED', 'no profile'))
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce({ added: 0, scored: 0 });
    const { jobs, sched, log } = setup({
      refresh,
      usersDueForRefresh: vi.fn(() => Promise.resolve(['a', 'b', 'c', 'd'])),
    });
    await sched.tick();
    sched.stop();
    expect(refresh).toHaveBeenCalledTimes(4);
    expect(log.mock.calls.map(c => c[0])).toEqual([
      'scheduled refresh failed: boom',
      'scheduled refresh: +0 jobs, 0 scored',
    ]);
    expect(jobs.releaseLock).toHaveBeenCalledTimes(1);
  });

  it('survives a failing lock claim and does not run two ticks at once', async () => {
    const failing = setup({ claimLock: vi.fn(() => Promise.reject(new Error('db down'))) });
    await failing.sched.tick();
    failing.sched.stop();
    expect(failing.log).toHaveBeenCalledWith('scheduler tick failed: db down');

    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    const slow = setup({ usersDueForRefresh: vi.fn(() => gate.then(() => [] as string[])) });
    const first = slow.sched.tick();
    await slow.sched.tick();
    expect(slow.jobs.claimLock).toHaveBeenCalledTimes(1);
    release();
    await first;
    slow.sched.stop();
  });
});
