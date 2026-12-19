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

  r.get('/refresh/last', async (req, res) => {
    res.json({ last: await core.jobs.lastRun(userIdOf(req)) });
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

  r.post('/:id/ai-score', async (req, res) => {
    res.json({ ai: await core.jobs.aiScore(userIdOf(req), jobIdOf(req)) });
  });

  r.patch('/:id/match', async (req, res) => {
    const { action } = bodyOf(req, matchActionSchema);
    res.json({ job: await core.jobs.act(userIdOf(req), jobIdOf(req), action) });
  });

  return r;
}
