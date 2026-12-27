import { Router } from 'express';
import { AppError, type Core } from '@jobbuddy/core';
import { runtimeLogsQuerySchema, type RuntimeLogs, type SystemStatus } from '@jobbuddy/shared';
import { requireAuth } from '@api/http/middleware';
import type { LogBuffer } from '@api/system/logs';

export type SystemOptions = {
  /** this server's own log buffer */
  logs: LogBuffer;
  /** SYSTEM_LOGS=on. Logs are not per user, so a shared hosted server turns them off. */
  logsEnabled: boolean;
};

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);

/** Live status of the Node server and the Python worker, and what each has logged since it started. */
export function systemRoutes(core: Core, opts: SystemOptions) {
  const r = Router();
  r.use(requireAuth(core));

  r.get('/system/status', async (_req, res) => {
    const uptimeSec = Math.round(process.uptime());
    const node: SystemStatus['node'] = {
      status: 'up',
      startedAt: new Date(Date.now() - uptimeSec * 1000).toISOString(),
      version: process.version.replace(/^v/, ''),
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
      uptimeSec,
    };
    let python: SystemStatus['python'] = { status: 'off' };
    if (core.scraper) {
      try {
        const info = await core.scraper.info();
        python = {
          status: 'up',
          ...(info.startedAt ? { startedAt: info.startedAt } : {}),
          ...(info.python ? { version: info.python } : {}),
          ...(info.version ? { workerVersion: info.version } : {}),
          ...(info.scrapyVersion ? { scrapyVersion: info.scrapyVersion } : {}),
        };
      } catch (err) {
        python = { status: 'down', error: reason(err) };
      }
    }
    res.json({ node, python } satisfies SystemStatus);
  });

  r.get('/system/logs', async (req, res) => {
    const { runtime, after } = runtimeLogsQuerySchema.parse(req.query);
    if (!opts.logsEnabled) throw new AppError('LOGS_DISABLED', 'Logs are turned off on this server (SYSTEM_LOGS=off).');
    if (runtime === 'node') return void res.json(opts.logs.since(after));

    const unavailable: RuntimeLogs = { lines: [], nextAfter: after, reset: false, available: false };
    if (!core.scraper) return void res.json(unavailable);
    try {
      const page = await core.scraper.logs(after);
      res.json({ ...page, available: true } satisfies RuntimeLogs);
    } catch {
      res.json(unavailable);
    }
  });

  return r;
}
