import { Router } from 'express';
import type { Core } from '@jobbuddy/core';
import { blockCompanySchema } from '@jobbuddy/shared';
import { bodyOf, idParam, requireAuth, userIdOf } from '@api/http/middleware';

/** Companies the user blocked: their jobs are left out of the job lists. */
export function companyRoutes(core: Core) {
  const r = Router();
  r.use('/companies', requireAuth(core));

  r.get('/companies/blocked', async (req, res) => {
    res.json({ blocked: await core.companies.blocked(userIdOf(req)) });
  });

  r.put('/companies/:id/block', async (req, res) => {
    const id = idParam(req, 'Company');
    res.json(await core.companies.block(userIdOf(req), id, bodyOf(req, blockCompanySchema)));
  });

  r.delete('/companies/:id/block', async (req, res) => {
    res.json({ blocked: await core.companies.unblock(userIdOf(req), idParam(req, 'Company')) });
  });

  return r;
}
