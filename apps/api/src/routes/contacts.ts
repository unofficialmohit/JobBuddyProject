import { Router } from 'express';
import type { Core } from '@jobbuddy/core';
import {
  contactImportSchema,
  contactInputSchema,
  contactListQuerySchema,
  discoverSchema,
  emailFindersSchema,
} from '@jobbuddy/shared';
import { bodyOf, idParam as idOf, requireAuth, userIdOf } from '@api/http/middleware';
import { streamProgress } from '@api/http/sse';

/** HR contacts: discovery for a job's company, the contact list, manual add and CSV import. */
export function contactRoutes(core: Core) {
  const r = Router();
  r.use(['/contacts', '/jobs'], requireAuth(core));

  r.post('/jobs/:id/contacts/discover', async (req, res) => {
    const { force } = bodyOf(req, discoverSchema);
    res.json({ result: await core.contacts.discover(userIdOf(req), idOf(req, 'Job'), force) });
  });

  /** Which source a running lookup for this job is checking: a stream of `{ step }` events while it runs, closed with `event: done` (see sse.ts). */
  r.get('/jobs/:id/contacts/discover/stream', (req, res) => {
    const userId = userIdOf(req);
    const jobId = idOf(req, 'Job');
    streamProgress(req, res, {
      field: 'step',
      current: () => core.contacts.lookupProgress(userId, jobId).step,
      subscribe: fn => core.contacts.onLookupProgress(userId, jobId, fn),
    });
  });

  r.get('/jobs/:id/contacts', async (req, res) => {
    res.json({ contacts: await core.contacts.forJob(userIdOf(req), idOf(req, 'Job')) });
  });

  /** Each email finder: on/off and whether it can run. */
  r.get('/contacts/finders', async (req, res) => {
    res.json({ finders: await core.contacts.finders(userIdOf(req)) });
  });

  r.put('/contacts/finders', async (req, res) => {
    res.json({ finders: await core.contacts.setDisabledFinders(userIdOf(req), bodyOf(req, emailFindersSchema)) });
  });

  r.get('/contacts', async (req, res) => {
    res.json(await core.contacts.list(userIdOf(req), contactListQuerySchema.parse(req.query)));
  });

  r.post('/contacts', async (req, res) => {
    res.status(201).json({ contact: await core.contacts.add(userIdOf(req), bodyOf(req, contactInputSchema)) });
  });

  r.post('/contacts/import', async (req, res) => {
    res.json({ result: await core.contacts.importCsv(userIdOf(req), bodyOf(req, contactImportSchema).csv) });
  });

  r.delete('/contacts/:id', async (req, res) => {
    await core.contacts.remove(userIdOf(req), idOf(req, 'Contact'));
    res.status(204).end();
  });

  return r;
}
