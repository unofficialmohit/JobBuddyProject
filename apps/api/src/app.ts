import cors from 'cors';
import express from 'express';
import type { Core } from '@jobbuddy/core';
import { errorHandler, notFound, securityHeaders } from '@api/http/middleware';
import { accountRoutes } from '@api/routes/account';
import { authRoutes } from '@api/routes/auth';
import { companyRoutes } from '@api/routes/companies';
import { contactRoutes } from '@api/routes/contacts';
import { jobResumeRoutes } from '@api/routes/job-resumes';
import { jobRoutes } from '@api/routes/jobs';
import { outreachRoutes } from '@api/routes/outreach';
import { systemRoutes } from '@api/routes/system';
import { createLogBuffer, type LogBuffer } from '@api/system/logs';

export type AppOptions = {
  webOrigin: string;
  rateLimit?: boolean;
  log?: (msg: string, err?: unknown) => void;
  /** this server's log buffer for Settings → System (default: an empty one) */
  logs?: LogBuffer;
  /** SYSTEM_LOGS=on (default). A shared hosted server should turn it off. */
  logsEnabled?: boolean;
};

/** Builds the Express app. Used by main.ts (laptop / hosted) and, later, by the phone entry. */
export function createApp(core: Core, opts: AppOptions) {
  const log = opts.log ?? ((msg, err) => console.error(`[api] ${msg}`, err ?? ''));
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  // one line per API call in Settings → System (path only: query strings can carry tokens);
  // the status and log polls themselves are left out so they don't drown everything else
  const requestLogs = opts.logs;
  if (requestLogs) {
    app.use((req, res, next) => {
      const started = performance.now();
      res.on('finish', () => {
        // originalUrl: req.path is relative to whichever router handled the call by now
        const path = req.originalUrl.split('?')[0] ?? '';
        if (path.startsWith('/api/v1/system/') || req.method === 'OPTIONS') return;
        const ms = Math.round(performance.now() - started);
        const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
        requestLogs.add(level, `${req.method} ${path} ${res.statusCode} ${ms}ms`);
      });
      next();
    });
  }
  app.use(cors({ origin: opts.webOrigin.split(',').map(o => o.trim()), credentials: true }));
  // a resume upload is a base64 PDF (up to 2 MB, about 2.7 MB as base64); every other body stays small
  app.use(['/api/v1/resume', '/api/v1/resumes', '/api/v1/jobs/:id/resume'], express.json({ limit: '3mb' }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'jobbuddy-api', node: process.version });
  });

  app.use('/api/v1/auth', authRoutes(core, { rateLimit: opts.rateLimit ?? true }));
  app.use('/api/v1/jobs', jobRoutes(core));
  app.use('/api/v1', companyRoutes(core));
  app.use('/api/v1', contactRoutes(core));
  app.use('/api/v1', jobResumeRoutes(core));
  app.use('/api/v1', outreachRoutes(core));
  app.use(
    '/api/v1',
    systemRoutes(core, { logs: opts.logs ?? createLogBuffer(), logsEnabled: opts.logsEnabled ?? true }),
  );
  app.use('/api/v1', accountRoutes(core, log, { rateLimit: opts.rateLimit ?? true }));

  app.use(notFound);
  app.use(errorHandler(log));
  return app;
}
