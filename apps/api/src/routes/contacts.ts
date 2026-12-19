import { Router, type Request } from 'express';
import { z } from 'zod';
import { AppError, type Core } from '@jobbuddy/core';
import { contactImportSchema, contactInputSchema, contactListQuerySchema, discoverSchema } from '@jobbuddy/shared';
import { bodyOf, requireAuth, userIdOf } from '@api/http/middleware';

const idOf = (req: Request, what: string): string => {
  const parsed = z.uuid().safeParse(req.params.id);
  if (!parsed.success) throw new AppError('NOT_FOUND', `${what} not found`);
  return parsed.data;
};

/** HR contacts: discovery for a job's company, the contact list, manual add and CSV import. */
export function contactRoutes(core: Core) {
  const r = Router();
  r.use(['/contacts', '/jobs'], requireAuth(core));

  r.post('/jobs/:id/contacts/discover', async (req, res) => {
    const { force } = bodyOf(req, discoverSchema);
    res.json({ result: await core.contacts.discover(userIdOf(req), idOf(req, 'Job'), force) });
  });

  r.get('/jobs/:id/contacts', async (req, res) => {
    res.json({ contacts: await core.contacts.forJob(userIdOf(req), idOf(req, 'Job')) });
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
