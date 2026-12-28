import { Router } from 'express';
import { AppError, logsPdf, type Core } from '@jobbuddy/core';
import {
  logsRuntimeQuerySchema,
  logsPdfName,
  runtimeLogsQuerySchema,
  type ClearedLogs,
  type Runtime,
  type RuntimeLogs,
  type SystemStatus,
} from '@jobbuddy/shared';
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

  const requireLogs = () => {
    if (!opts.logsEnabled) throw new AppError('LOGS_DISABLED', 'Logs are turned off on this server (SYSTEM_LOGS=off).');
  };

  async function read(runtime: Runtime, after: number): Promise<RuntimeLogs> {
    if (runtime === 'node') return opts.logs.since(after);
    const unavailable: RuntimeLogs = { lines: [], nextAfter: after, reset: false, available: false };
    if (!core.scraper) return unavailable;
    return core.scraper.logs(after).then(
      page => ({ ...page, available: true }),
      () => unavailable,
    );
  }

  r.get('/system/logs', async (req, res) => {
    const { runtime, after } = runtimeLogsQuerySchema.parse(req.query);
    requireLogs();
    res.json(await read(runtime, after));
  });

  r.get('/system/logs/pdf', async (req, res) => {
    const { runtime } = logsRuntimeQuerySchema.parse(req.query);
    requireLogs();
    const { lines, available } = await read(runtime, 0);
    if (!available) throw new AppError('BUSY', 'The Python runtime cannot be reached right now.');
    const now = new Date();
    res
      .type('application/pdf')
      .set('Content-Disposition', `attachment; filename="${logsPdfName(runtime, now)}"`)
      .send(await logsPdf(runtime, lines, now));
  });

  r.delete('/system/logs', async (req, res) => {
    const { runtime } = logsRuntimeQuerySchema.parse(req.query);
    requireLogs();
    if (runtime === 'node') return void res.json(opts.logs.clear() satisfies ClearedLogs);
    const cleared = await core.scraper?.clearLogs().catch(() => null);
    if (!cleared) throw new AppError('BUSY', 'The Python runtime cannot be reached right now.');
    res.json(cleared satisfies ClearedLogs);
  });

  return r;
}
