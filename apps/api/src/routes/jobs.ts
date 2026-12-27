import { Router, type Request } from 'express';
import { z } from 'zod';
import { AppError, type Core } from '@jobbuddy/core';
import {
  addBoardSchema,
  importJobSchema,
  jobListQuerySchema,
  jobSourcesSchema,
  matchActionSchema,
} from '@jobbuddy/shared';
import { bodyOf, requireAuth, userIdOf } from '@api/http/middleware';
import { streamProgress } from '@api/http/sse';

const jobIdOf = (req: Request): string => {
  const parsed = z.uuid().safeParse(req.params.id);
  if (!parsed.success) throw new AppError('NOT_FOUND', 'Job not found');
  return parsed.data;
};

/** Jobs, matches, refresh, paste-link import and company boards: /jobs/* */
export function jobRoutes(core: Core) {
  const r = Router();
  r.use(requireAuth(core));

  r.get('/', async (req, res) => {
    res.json(await core.jobs.list(userIdOf(req), jobListQuerySchema.parse(req.query)));
  });

  r.post('/refresh', async (req, res) => {
    res.json({ result: await core.jobs.refresh(userIdOf(req), 'manual') });
  });

  /**
   * Live progress as a stream (text/event-stream): one `data:` event per change, then `event: done` when the
   * refresh ends and the stream closes. With none running it waits up to `wait` ms (default 5 s, at most 60 s)
   * for one to start, so the app can open it right as it asks for a refresh, or when it opens.
   */
  r.get('/refresh/stream', (req, res) => {
    const userId = userIdOf(req);
    streamProgress(req, res, {
      field: 'progress',
      current: () => core.jobs.refreshProgress(userId),
      subscribe: fn => core.jobs.onRefreshProgress(userId, fn),
    });
  });

  r.get('/refresh/last', async (req, res) => {
    res.json({ last: await core.jobs.lastRun(userIdOf(req)) });
  });

  /** The background scan of every company site: where it stands, and when the last complete one ended. */
  r.get('/site-scan', async (req, res) => {
    res.json({ scan: await core.jobs.siteScan.status(userIdOf(req)) });
  });

  /** Starts a full scan now, however recent the last one is (a running or unfinished one just goes on). */
  r.post('/site-scan', (req, res) => {
    core.jobs.siteScan.start(userIdOf(req), 0);
    res.status(202).json({ started: true });
  });

  r.get('/site-scan/sites', async (req, res) => {
    res.json({ sites: await core.jobs.siteScan.sites(userIdOf(req)) });
  });

  /** Live progress of the scan, one event per site: the same stream shape as a refresh. */
  r.get('/site-scan/stream', (req, res) => {
    const userId = userIdOf(req);
    streamProgress(req, res, {
      field: 'scan',
      current: () => core.jobs.siteScan.progress(userId),
      subscribe: fn => core.jobs.siteScan.onProgress(userId, fn),
    });
  });

  /** Each job source: on/off, whether it can run, and how its latest run went. */
  r.get('/sources', async (req, res) => {
    res.json({ sources: await core.jobs.sources(userIdOf(req)) });
  });

  r.put('/sources', async (req, res) => {
    res.json({ sources: await core.jobs.setDisabledSources(userIdOf(req), bodyOf(req, jobSourcesSchema)) });
  });

  r.post('/import', async (req, res) => {
    res.status(201).json({ job: await core.jobs.importJob(userIdOf(req), bodyOf(req, importJobSchema)) });
  });

  r.get('/boards', async (_req, res) => {
    res.json({ boards: await core.jobs.boards() });
  });

  r.post('/boards', async (req, res) => {
    res.status(201).json({ board: await core.jobs.addBoard(bodyOf(req, addBoardSchema)) });
  });

  r.get('/:id', async (req, res) => {
    res.json({ job: await core.jobs.get(userIdOf(req), jobIdOf(req)) });
  });

  r.post('/:id/details', async (req, res) => {
    res.json({ job: await core.jobs.fetchDetails(userIdOf(req), jobIdOf(req)) });
  });

  r.post('/:id/ai-score', async (req, res) => {
    res.json({ ai: await core.jobs.aiScore(userIdOf(req), jobIdOf(req)) });
  });

  r.patch('/:id/match', async (req, res) => {
    const { action } = bodyOf(req, matchActionSchema);
    res.json({ job: await core.jobs.act(userIdOf(req), jobIdOf(req), action) });
  });

  return r;
}
