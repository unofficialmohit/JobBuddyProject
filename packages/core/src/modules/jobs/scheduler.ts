import { randomUUID } from 'node:crypto';
import { AppError } from '@core/errors';
import type { JobsService } from '@core/modules/jobs/service';

export type SchedulerOptions = {
  /** how old a user's last refresh may get before the scheduler runs one (default 6 h) */
  everyMs?: number;
  /** how often to check (default 15 min) */
  tickMs?: number;
  log?: (msg: string) => void;
};

/**
 * Background refresh for every user with a profile, and unfinished site scans continued. Safe to run in several places at once (laptop, server, phone):
 * each tick claims a lock row first, and each user's refresh takes its own lock.
 * Returns a stop function. The timer never keeps the process alive.
 */
export function startJobScheduler(
  jobs: Pick<JobsService, 'refresh' | 'usersDueForRefresh' | 'claimLock' | 'releaseLock'> & {
    siteScan: Pick<JobsService['siteScan'], 'resumeAll'>;
  },
  opts: SchedulerOptions = {},
) {
  const everyMs = opts.everyMs ?? 6 * 3_600_000;
  const tickMs = opts.tickMs ?? 15 * 60_000;
  const log = opts.log ?? (() => {});
  const holder = randomUUID();
  let running = false;

  async function tick() {
    if (running) return;
    running = true;
    try {
      // a site scan has its own lock, so one cut short goes on even while another runner holds the refresh lock
      await jobs.siteScan.resumeAll();
      // the lock outlives a slow tick so two runners never refresh the same users in parallel
      if (!(await jobs.claimLock('scheduler:refresh', holder, tickMs * 2))) return;
      try {
        for (const userId of await jobs.usersDueForRefresh(new Date(Date.now() - everyMs))) {
          // a refresh is recorded only when it finishes: one cut short (the app closed) would make the user due
          // again on every start. This slot, held for the whole period, allows one scheduled attempt per period.
          if (!(await jobs.claimLock(`refresh-due:${userId}`, holder, everyMs))) continue;
          try {
            const r = await jobs.refresh(userId, 'schedule');
            log(`scheduled refresh: +${r.added} jobs, ${r.scored} scored`);
          } catch (err) {
            if (!(err instanceof AppError && (err.code === 'BUSY' || err.code === 'PROFILE_REQUIRED'))) {
              log(`scheduled refresh failed: ${err instanceof Error ? err.message : String(err)}`);
            }
          }
        }
      } finally {
        await jobs.releaseLock('scheduler:refresh', holder);
      }
    } catch (err) {
      log(`scheduler tick failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      running = false;
    }
  }

  const first = setTimeout(() => void tick(), 30_000);
  const timer = setInterval(() => void tick(), tickMs);
  first.unref();
  timer.unref();
  return {
    tick,
    stop() {
      clearTimeout(first);
      clearInterval(timer);
    },
  };
}
