import { Router } from 'express';
import type { Core } from '@jobbuddy/core';
import { jobResumePickSchema, optimizeResumeSchema, resumeMatchSchema, resumeUploadSchema } from '@jobbuddy/shared';
import { bodyOf, idParam, requireAuth, userIdOf } from '@api/http/middleware';

/** The resume of one job: which one is sent for it, one made for it alone, and how well a resume fits the posting. */
export function jobResumeRoutes(core: Core) {
  const r = Router();
  r.use('/jobs', requireAuth(core));

  r.get('/jobs/:id/resume', async (req, res) => {
    res.json({ resume: await core.jobResumes.get(userIdOf(req), idParam(req, 'Job')) });
  });

  r.put('/jobs/:id/resume', async (req, res) => {
    const { resumeId } = bodyOf(req, jobResumePickSchema);
    res.json({ resume: await core.jobResumes.pick(userIdOf(req), idParam(req, 'Job'), resumeId) });
  });

  /** Uploads a resume for this job only, in place of an earlier one, and picks it. */
  r.post('/jobs/:id/resume', async (req, res) => {
    const id = idParam(req, 'Job');
    res.status(201).json({ resume: await core.jobResumes.upload(userIdOf(req), id, bodyOf(req, resumeUploadSchema)) });
  });

  r.delete('/jobs/:id/resume', async (req, res) => {
    res.json({ resume: await core.jobResumes.remove(userIdOf(req), idParam(req, 'Job')) });
  });

  /** Writes a resume for this job with AI; when the AI cannot, the result is a prompt for another AI. */
  r.post('/jobs/:id/resume/optimize', async (req, res) => {
    const { resumeId } = bodyOf(req, optimizeResumeSchema);
    res.json({ result: await core.jobResumes.optimize(userIdOf(req), idParam(req, 'Job'), resumeId) });
  });

  r.post('/jobs/:id/resume/prompt', async (req, res) => {
    const { resumeId } = bodyOf(req, optimizeResumeSchema);
    res.json({ prompt: await core.jobResumes.prompt(userIdOf(req), idParam(req, 'Job'), resumeId) });
  });

  r.get('/jobs/:id/resume-matches', async (req, res) => {
    res.json({ matches: await core.jobResumes.checks(userIdOf(req), idParam(req, 'Job')) });
  });

  r.post('/jobs/:id/resume-match', async (req, res) => {
    const { resumeId } = bodyOf(req, resumeMatchSchema);
    res.json({ match: await core.jobResumes.check(userIdOf(req), idParam(req, 'Job'), resumeId) });
  });

  return r;
}
