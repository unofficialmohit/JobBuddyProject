import { Router } from 'express';
import type { Core } from '@jobbuddy/core';
import {
  approveSchema,
  composeRequestSchema,
  rephraseSchema,
  directSendSchema,
  campaignInputSchema,
  campaignUpdateSchema,
  draftRequestSchema,
  emailListQuerySchema,
  emailUpdateSchema,
  replySchema,
  resumeCreateSchema,
  resumeRenameSchema,
  resumeUploadSchema,
  suppressionInputSchema,
  templateInputSchema,
} from '@jobbuddy/shared';
import { bodyOf, idParam, requireAuth, userIdOf } from '@api/http/middleware';

/** Cold email: resume, templates, campaigns, drafts and review, the do-not-email list and the dashboard. */
export function outreachRoutes(core: Core) {
  const r = Router();
  r.use(
    ['/resume', '/resumes', '/templates', '/campaigns', '/emails', '/suppressions', '/dashboard'],
    requireAuth(core),
  );

  /* ---------- resume ---------- */

  r.get('/resume', async (req, res) => {
    res.json({ resume: await core.resume.get(userIdOf(req)) });
  });

  r.put('/resume', async (req, res) => {
    res.json({ resume: await core.resume.save(userIdOf(req), bodyOf(req, resumeUploadSchema)) });
  });

  /* several resumes: one is the default, each campaign may pick its own */

  r.get('/resumes', async (req, res) => {
    res.json({ resumes: await core.resume.list(userIdOf(req)) });
  });

  r.post('/resumes', async (req, res) => {
    res.status(201).json({ resume: await core.resume.add(userIdOf(req), bodyOf(req, resumeCreateSchema)) });
  });

  r.patch('/resumes/:id', async (req, res) => {
    const id = idParam(req, 'Resume');
    res.json({ resume: await core.resume.rename(userIdOf(req), id, bodyOf(req, resumeRenameSchema).name) });
  });

  r.post('/resumes/:id/default', async (req, res) => {
    res.json({ resume: await core.resume.setDefault(userIdOf(req), idParam(req, 'Resume')) });
  });

  r.get('/resumes/:id/file', async (req, res) => {
    const file = await core.resume.fileById(userIdOf(req), idParam(req, 'Resume'));
    res
      .type('application/pdf')
      .set('Content-Disposition', `inline; filename="${file.fileName.replace(/[^\w.-]+/g, '_')}"`)
      .send(file.content);
  });

  r.delete('/resumes/:id', async (req, res) => {
    await core.resume.remove(userIdOf(req), idParam(req, 'Resume'));
    res.status(204).end();
  });

  r.post('/resume/parse', async (req, res) => {
    res.json({ result: await core.parseResume(userIdOf(req)) });
  });

  /* ---------- templates ---------- */

  r.get('/templates', async (req, res) => {
    res.json({ templates: await core.outreach.templates(userIdOf(req)) });
  });

  r.post('/templates', async (req, res) => {
    res
      .status(201)
      .json({ template: await core.outreach.addTemplate(userIdOf(req), bodyOf(req, templateInputSchema)) });
  });

  r.put('/templates/:id', async (req, res) => {
    const id = idParam(req, 'Template');
    res.json({ template: await core.outreach.updateTemplate(userIdOf(req), id, bodyOf(req, templateInputSchema)) });
  });

  r.delete('/templates/:id', async (req, res) => {
    await core.outreach.removeTemplate(userIdOf(req), idParam(req, 'Template'));
    res.status(204).end();
  });

  /* ---------- campaigns ---------- */

  r.get('/campaigns', async (req, res) => {
    res.json({ campaigns: await core.outreach.campaigns(userIdOf(req)) });
  });

  r.post('/campaigns', async (req, res) => {
    res
      .status(201)
      .json({ campaign: await core.outreach.addCampaign(userIdOf(req), bodyOf(req, campaignInputSchema)) });
  });

  r.patch('/campaigns/:id', async (req, res) => {
    const id = idParam(req, 'Campaign');
    res.json({ campaign: await core.outreach.updateCampaign(userIdOf(req), id, bodyOf(req, campaignUpdateSchema)) });
  });

  r.post('/campaigns/:id/drafts', async (req, res) => {
    const id = idParam(req, 'Campaign');
    res.json({ result: await core.outreach.draft(userIdOf(req), id, bodyOf(req, draftRequestSchema)) });
  });

  r.get('/jobs/:id/campaigns', async (req, res) => {
    res.json({ campaigns: await core.outreach.jobCampaigns(userIdOf(req), idParam(req, 'Job')) });
  });

  /** older apps: the first campaign the job joined */
  r.get('/jobs/:id/campaign', async (req, res) => {
    res.json({ campaign: (await core.outreach.jobCampaigns(userIdOf(req), idParam(req, 'Job')))[0] ?? null });
  });

  /* ---------- one job: history, conversation, direct email ---------- */

  r.get('/jobs/:id/emails', async (req, res) => {
    res.json({ emails: await core.outreach.jobEmails(userIdOf(req), idParam(req, 'Job')) });
  });

  /** Every email sent and received about the job. */
  r.get('/jobs/:id/conversation', async (req, res) => {
    res.json({ conversation: await core.outreach.jobConversation(userIdOf(req), idParam(req, 'Job')) });
  });

  r.get('/jobs/:id/emailed', async (req, res) => {
    res.json({ emailed: await core.outreach.emailedForJob(userIdOf(req), idParam(req, 'Job')) });
  });

  r.post('/jobs/:id/compose', async (req, res) => {
    const id = idParam(req, 'Job');
    res.json({ email: await core.outreach.compose(userIdOf(req), id, bodyOf(req, composeRequestSchema)) });
  });

  r.post('/jobs/:id/rephrase', async (req, res) => {
    const id = idParam(req, 'Job');
    res.json({ email: await core.outreach.rephrase(userIdOf(req), id, bodyOf(req, rephraseSchema)) });
  });

  r.post('/jobs/:id/send', async (req, res) => {
    const id = idParam(req, 'Job');
    res.json({ email: await core.sendJobEmail(userIdOf(req), id, bodyOf(req, directSendSchema)) });
  });

  /* ---------- emails ---------- */

  r.get('/emails', async (req, res) => {
    res.json(await core.outreach.list(userIdOf(req), emailListQuerySchema.parse(req.query)));
  });

  r.post('/emails/approve', async (req, res) => {
    res.json(await core.outreach.approve(userIdOf(req), bodyOf(req, approveSchema)));
  });

  r.get('/emails/:id', async (req, res) => {
    res.json({ email: await core.outreach.get(userIdOf(req), idParam(req, 'Email')) });
  });

  r.patch('/emails/:id', async (req, res) => {
    const id = idParam(req, 'Email');
    res.json({ email: await core.outreach.edit(userIdOf(req), id, bodyOf(req, emailUpdateSchema)) });
  });

  /** The conversation an email is part of: its whole job's, or its thread's when the job no longer exists. */
  r.get('/emails/:id/conversation', async (req, res) => {
    res.json({ conversation: await core.outreach.conversation(userIdOf(req), idParam(req, 'Email')) });
  });

  /** Answers in the email's thread now. */
  r.post('/emails/:id/reply', async (req, res) => {
    const id = idParam(req, 'Email');
    res.status(201).json({ message: await core.replyToEmail(userIdOf(req), id, bodyOf(req, replySchema)) });
  });

  r.post('/emails/:id/rewrite', async (req, res) => {
    res.json({ email: await core.outreach.rewrite(userIdOf(req), idParam(req, 'Email')) });
  });

  r.post('/emails/:id/send-now', async (req, res) => {
    const id = idParam(req, 'Email');
    await core.engine.sendNow(userIdOf(req), id);
    res.json({ email: await core.outreach.get(userIdOf(req), id) });
  });

  r.post('/emails/:id/cancel', async (req, res) => {
    res.json({ email: await core.outreach.cancel(userIdOf(req), idParam(req, 'Email')) });
  });

  /* ---------- do-not-email list ---------- */

  r.get('/suppressions', async (req, res) => {
    res.json({ suppressions: await core.outreach.suppressions(userIdOf(req)) });
  });

  r.post('/suppressions', async (req, res) => {
    await core.outreach.suppress(userIdOf(req), bodyOf(req, suppressionInputSchema).email);
    res.status(204).end();
  });

  r.delete('/suppressions/:email', async (req, res) => {
    const { email } = suppressionInputSchema.parse({ email: req.params.email });
    await core.outreach.unsuppress(userIdOf(req), email);
    res.status(204).end();
  });

  /* ---------- dashboard ---------- */

  r.get('/dashboard/summary', async (req, res) => {
    res.json({ summary: await core.outreach.summary(userIdOf(req)) });
  });

  return r;
}
