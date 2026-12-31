import { z } from 'zod';

/** Runtime status and logs for the Settings → System section (Node server and Python worker). */

export const RUNTIMES = ['node', 'python'] as const;
export type Runtime = (typeof RUNTIMES)[number];

export const LOG_LEVELS = ['info', 'warn', 'error'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const logLineSchema = z.object({
  seq: z.number().int().min(1),
  at: z.string(),
  level: z.enum(LOG_LEVELS),
  message: z.string(),
});
export type LogLine = z.infer<typeof logLineSchema>;

/** A page of log lines after the `after` cursor. `reset` = the runtime restarted, replace what you hold. */
export const runtimeLogsSchema = z.object({
  lines: z.array(logLineSchema),
  nextAfter: z.number().int().min(0),
  reset: z.boolean(),
  /** false when the runtime could not be reached, so there is nothing to show right now */
  available: z.boolean(),
});
export type RuntimeLogs = z.infer<typeof runtimeLogsSchema>;

export const runtimeLogsQuerySchema = z.object({
  runtime: z.enum(RUNTIMES),
  after: z.coerce.number().int().min(0).default(0),
});

export const logsRuntimeQuerySchema = z.object({ runtime: z.enum(RUNTIMES) });
/** Logs were cleared: only lines numbered above `nextAfter` are new. */
export type ClearedLogs = { nextAfter: number };

/** e.g. "jobbuddy-node-logs-2026-12-28-1430.pdf" */
export const logsPdfName = (runtime: Runtime, at: Date): string =>
  `jobbuddy-${runtime}-logs-${at.toISOString().slice(0, 16).replace('T', '-').replace(':', '')}.pdf`;

export const systemStatusSchema = z.object({
  node: z.object({
    status: z.literal('up'),
    startedAt: z.string(),
    version: z.string(),
    memoryMb: z.number(),
    uptimeSec: z.number(),
  }),
  python: z.object({
    /** off = no SCRAPER_URL; down = configured but not answering */
    status: z.enum(['up', 'down', 'off']),
    startedAt: z.string().optional(),
    version: z.string().optional(),
    workerVersion: z.string().optional(),
    /** absent when the worker runs without Scrapy */
    scrapyVersion: z.string().optional(),
    error: z.string().optional(),
  }),
});
export type SystemStatus = z.infer<typeof systemStatusSchema>;

/** Splits an uptime into the two largest units worth showing: days+hours, hours+minutes, minutes+seconds, or seconds. */
export function uptimeParts(ms: number): {
  unit: 'DH' | 'HM' | 'MS' | 'S';
  d: number;
  h: number;
  m: number;
  s: number;
} {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const unit = d > 0 ? 'DH' : h > 0 ? 'HM' : m > 0 ? 'MS' : 'S';
  return { unit, d, h, m, s };
}

/** Appends a page of lines to what is held, keeping the newest `max`. `reset` replaces everything; nothing new gives back `held` itself. */
export function mergeLogLines(held: LogLine[], page: Pick<RuntimeLogs, 'lines' | 'reset'>, max = 2000): LogLine[] {
  const fresh = page.reset ? page.lines : page.lines.filter(l => l.seq > (held.at(-1)?.seq ?? 0));
  if (!page.reset && !fresh.length) return held;
  const next = page.reset ? fresh : [...held, ...fresh];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** The logs as plain text for the clipboard: "2026-12-19T10:00:00.000Z INFO message". */
export const logsAsText = (lines: LogLine[]): string =>
  lines.map(l => `${l.at} ${l.level.toUpperCase()} ${l.message}`).join('\n');
