import { randomUUID } from 'node:crypto';
import type { OutreachEngine } from '@core/modules/outreach/engine';
import type { Locks } from '@core/modules/scheduler/locks';

export type OutreachSchedulerOptions = {
  /** how often the sender looks for due emails (default 30 s) */
  sendEveryMs?: number;
  /** how often the inbox is checked for replies and bounces (default 10 min) */
  inboxEveryMs?: number;
  log?: (msg: string) => void;
};

/**
 * Runs the sender and the inbox check on timers. Each pass takes a database lock first, so when the laptop, a
 * hosted server and the phone share one database only one of them sends. Returns a stop function; the timers
 * never keep the process alive.
 */
export function startOutreachScheduler(
  engine: Pick<OutreachEngine, 'sendTick' | 'inboxTick'>,
  locks: Locks,
  opts: OutreachSchedulerOptions = {},
) {
  const sendEveryMs = opts.sendEveryMs ?? 30_000;
  const inboxEveryMs = opts.inboxEveryMs ?? 10 * 60_000;
  const log = opts.log ?? (() => {});
  const holder = randomUUID();

  const guarded = (name: string, ttlMs: number, work: () => Promise<void>) => {
    let running = false;
    return async () => {
      if (running) return;
      running = true;
      try {
        if (!(await locks.claim(name, holder, ttlMs))) return;
        try {
          await work();
        } finally {
          await locks.release(name, holder);
        }
      } catch (err) {
        log(`${name} failed: ${err instanceof Error ? err.message : String(err)}`);
      } finally {
        running = false;
      }
    };
  };

  // the lock outlives a slow pass (an SMTP send can take a minute), so two runners never overlap
  const send = guarded('outreach:send', 5 * 60_000, () => engine.sendTick());
  const inbox = guarded('outreach:inbox', 15 * 60_000, () => engine.inboxTick());

  const timers = [setInterval(() => void send(), sendEveryMs), setInterval(() => void inbox(), inboxEveryMs)];
  const first = setTimeout(() => void inbox(), 60_000);
  for (const t of [...timers, first]) t.unref();
  return {
    send,
    inbox,
    stop() {
      clearTimeout(first);
      for (const t of timers) clearInterval(t);
    },
  };
}
