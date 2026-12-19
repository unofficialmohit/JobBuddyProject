import cors from 'cors';
import express from 'express';
import type { Core } from '@jobbuddy/core';
import { errorHandler, notFound, securityHeaders } from '@api/http/middleware';
import { accountRoutes } from '@api/routes/account';
import { authRoutes } from '@api/routes/auth';
import { contactRoutes } from '@api/routes/contacts';
import { jobRoutes } from '@api/routes/jobs';
import { outreachRoutes } from '@api/routes/outreach';

export type AppOptions = {
  webOrigin: string;
  rateLimit?: boolean;
  log?: (msg: string, err?: unknown) => void;
};

/** Builds the Express app. Used by main.ts (laptop / hosted) and, later, by the phone entry. */
export function createApp(core: Core, opts: AppOptions) {
  const log = opts.log ?? ((msg, err) => console.error(`[api] ${msg}`, err ?? ''));
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders);
  app.use(cors({ origin: opts.webOrigin.split(',').map(o => o.trim()), credentials: true }));
  // a resume upload is a base64 PDF (up to 5 MB); every other body stays small
  app.use('/api/v1/resume', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'jobbuddy-api', node: process.version });
  });

  app.use('/api/v1/auth', authRoutes(core, { rateLimit: opts.rateLimit ?? true }));
  app.use('/api/v1/jobs', jobRoutes(core));
  app.use('/api/v1', contactRoutes(core));
  app.use('/api/v1', outreachRoutes(core));
  app.use('/api/v1', accountRoutes(core, log));

  app.use(notFound);
  app.use(errorHandler(log));
  return app;
}
