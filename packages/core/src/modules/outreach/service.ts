import { uuidv7, type Db } from '@jobbuddy/db';
import {
  localTime,
  rephraseSchema,
  type RephraseInput,
  templateInputSchema,
  type ApproveInput,
  type CampaignInput,
  type CampaignUpdate,
  type CampaignView,
  type Conversation,
  type ConversationThread,
  type DashboardSummary,
  type DraftRequest,
  type DraftResult,
  type EmailDetail,
  type EmailListQuery,
  type EmailListResponse,
  type EmailView,
  type ComposeRequest,
  type ComposedEmail,
  type EmailedAddress,
  type DirectSendInput,
  type EmailUpdate,
  type JobCampaign,
  type MatchReason,
  type Profile,
  type SuppressionView,
  type TemplateInput,
  type TemplateView,
} from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import { complete } from '@core/modules/ai/client';
import { aiJsonError, completeJson, schemaIssues } from '@core/modules/ai/json';
import { cleanOpener, OPENER_SYSTEM, openerPrompt, ruleOpener } from '@core/modules/ai/prompts';
import { contactRank } from '@core/modules/contacts/emails';
import { createContactsRepository } from '@core/modules/contacts/repository';
import type { Http } from '@core/modules/jobs/http';
import { createOutreachRepository, toMailMessage } from '@core/modules/outreach/repository';
import { dailyCap } from '@core/modules/outreach/schedule';
import {
  firstNameOf,
  render,
  signatureOf,
  skillsLine,
  STARTER_TEMPLATES,
  type TemplateValues,
} from '@core/modules/outreach/templates';
import type { createProfileService } from '@core/modules/profile/service';
import type { ResumeService } from '@core/modules/profile/resume';
import type { createSettingsService } from '@core/modules/settings/service';

type Deps = {
  http: Http;
  settings: Pick<ReturnType<typeof createSettingsService>, 'getAiCredentials' | 'sendingRules' | 'getSmtpCredentials'>;
  profile: Pick<ReturnType<typeof createProfileService>, 'get'>;
  resume: Pick<ResumeService, 'file' | 'owns'>;
  now?: () => Date;
};

type DraftJob = NonNullable<Awaited<ReturnType<ReturnType<typeof createOutreachRepository>['jobForDraft']>>>;
type DraftContact = { id: string; name: string | null; role: string | null; email: string };

const day = (d: Date) => d.toISOString().slice(0, 10);
const emailedBefore = (email: string, at: Date) => `You already emailed ${email} on ${day(at)}.`;

const topReasons = (reasons: MatchReason[]) =>
  reasons
    .filter(r => r.points > 0 && r.factor !== 'freshness')
    .sort((a, b) => b.points - a.points)
    .slice(0, 2)
    .map(r => r.text)
    .join('; ');

export function createOutreachService(db: Db, deps: Deps) {
  const contactsRepo = createContactsRepository(db);
  const now = deps.now ?? (() => new Date());
  const repo = createOutreachRepository(db, now);

  async function requireProfile(userId: string): Promise<Profile> {
    const profile = await deps.profile.get(userId);
    if (!profile) throw new AppError('PROFILE_REQUIRED', 'Fill in your profile first.');
    return profile;
  }

  async function requireCampaign(userId: string, id: string) {
    const campaign = await repo.campaign(userId, id);
    if (!campaign) throw new AppError('NOT_FOUND', 'Campaign not found');
    return campaign;
  }

  /** The resume must be one of the user's, or the one made for `jobId`. */
  async function checkResume(userId: string, resumeId: string | null | undefined, jobId?: string) {
    if (resumeId && !(await deps.resume.owns(userId, resumeId, jobId))) {
      throw new AppError('VALIDATION', 'That resume does not exist.');
    }
  }

  /** What a campaign sends for one job: the resume picked for the job, else the campaign's own or the default one. */
  async function resumeFor(
    userId: string,
    campaign: { attachResume: boolean; resumeId: string | null },
    job: Pick<DraftJob, 'resumeId'>,
  ) {
    // a campaign that only links to a resume keeps its link: the job's own resume has none
    return deps.resume.file(userId, (campaign.attachResume && job.resumeId) || campaign.resumeId);
  }

  /** When something last happened in a thread: the latest mail either way, else when it was written. */
  const lastActivity = (t: ConversationThread) =>
    [...t.emails.map(e => e.sentAt ?? e.createdAt), ...t.messages.map(m => m.at)].sort().at(-1) ?? '';

  /** Threads with their timeline and received mail, the most recently active one first. */
  async function threadsOf(userId: string, emails: EmailView[]): Promise<ConversationThread[]> {
    const ids = [...new Set(emails.map(e => e.threadId))];
    const [events, messages] = await Promise.all([repo.events(emails.map(e => e.id)), repo.messages(userId, ids)]);
    return ids
      .map(id => ({
        id,
        emails: emails.filter(e => e.threadId === id).map(e => ({ ...e, events: events.get(e.id) ?? [] })),
        messages: messages.filter(m => m.threadId === id).map(toMailMessage),
      }))
      .sort((a, b) => lastActivity(b).localeCompare(lastActivity(a)));
  }

  async function checkTemplates(userId: string, templateId?: string, followUpIds?: string[]) {
    if (templateId) {
      const t = await repo.template(userId, templateId);
      if (!t || t.kind !== 'initial') {
        throw new AppError('VALIDATION', 'Pick a first-email template.', 400, { field: 'templateId' });
      }
    }
    for (const id of followUpIds ?? []) {
      const t = await repo.template(userId, id);
      if (!t || t.kind !== 'follow_up') {
        throw new AppError('VALIDATION', 'Follow-ups must use follow-up templates.', 400, {
          field: 'followUpTemplateIds',
        });
      }
    }
  }

  /** The opener for one job: AI when asked for and set up, else the built-in one. `aiFailed` tells which. */
  async function openerFor(
    userId: string,
    useAi: boolean,
    profile: Profile,
    resumeText: string | null,
    job: DraftJob,
    contact: DraftContact,
  ): Promise<{ opener: string; aiFailed: boolean }> {
    const fallback = ruleOpener(profile, job.title, job.matchedSkills);
    if (!useAi) return { opener: fallback, aiFailed: false };
    const creds = await deps.settings.getAiCredentials(userId);
    if (!creds) return { opener: fallback, aiFailed: true };
    try {
      const text = await complete(deps.http, creds, {
        system: OPENER_SYSTEM,
        prompt: openerPrompt({
          profile,
          resumeText,
          job: { title: job.title, company: job.company, description: job.description },
          matchedSkills: job.matchedSkills,
          contactRole: contact.role,
        }),
        maxTokens: 200,
      });
      const opener = cleanOpener(text);
      return opener ? { opener, aiFailed: false } : { opener: fallback, aiFailed: true };
    } catch {
      return { opener: fallback, aiFailed: true };
    }
  }

  function valuesFor(
    profile: Profile,
    job: DraftJob,
    contact: DraftContact,
    opener: string,
    resume: { publicLink: string | null } | null,
    attachResume: boolean,
  ): TemplateValues {
    const link = resume?.publicLink ?? '';
    return {
      firstName: firstNameOf(contact.name) ?? 'there',
      company: job.company,
      role: job.title,
      opener,
      mySkills: skillsLine(job.matchedSkills.length ? job.matchedSkills : profile.skills),
      matchReasons: topReasons(job.reasons),
      resumeLine: attachResume && resume ? 'My resume is attached.' : link ? `My resume: ${link}` : '',
      resumeLink: link,
      myName: profile.name,
      signature: signatureOf(profile),
    };
  }

  return {
    /* ---------- templates ---------- */

    /** The user's templates; the starter set is copied in the first time. */
    async templates(userId: string): Promise<TemplateView[]> {
      const list = await repo.templates(userId);
      if (list.length) return list;
      await repo.addTemplates(userId, STARTER_TEMPLATES);
      return repo.templates(userId);
    },

    async addTemplate(userId: string, input: TemplateInput): Promise<TemplateView> {
      const [t] = await repo.addTemplates(userId, [templateInputSchema.parse(input)]);
      return t!;
    },

    async updateTemplate(userId: string, id: string, input: TemplateInput): Promise<TemplateView> {
      const values = templateInputSchema.parse(input);
      const current = await repo.template(userId, id);
      if (!current) throw new AppError('NOT_FOUND', 'Template not found');
      if (current.kind !== values.kind && (await repo.campaignsUsingTemplate(userId, id)).length) {
        throw new AppError('VALIDATION', 'A template in use by a campaign cannot change its kind.');
      }
      return (await repo.updateTemplate(userId, id, values))!;
    },

    async removeTemplate(userId: string, id: string): Promise<void> {
      const using = await repo.campaignsUsingTemplate(userId, id);
      if (using.length) {
        throw new AppError('VALIDATION', `This template is used by: ${using.join(', ')}.`, 409, { campaigns: using });
      }
      if (!(await repo.deleteTemplate(userId, id))) throw new AppError('NOT_FOUND', 'Template not found');
    },

    /* ---------- campaigns ---------- */

    async campaigns(userId: string): Promise<CampaignView[]> {
      return repo.campaigns(userId);
    },

    async addCampaign(userId: string, input: Required<CampaignInput>): Promise<CampaignView> {
      await checkTemplates(userId, input.templateId, input.followUpTemplateIds);
      await checkResume(userId, input.resumeId);
      const id = await repo.addCampaign({ ...input, userId });
      return (await repo.campaigns(userId)).find(c => c.id === id)!;
    },

    async updateCampaign(userId: string, id: string, input: CampaignUpdate): Promise<CampaignView> {
      await requireCampaign(userId, id);
      await checkTemplates(userId, input.templateId, input.followUpTemplateIds);
      await checkResume(userId, input.resumeId);
      await repo.updateCampaign(userId, id, input);
      return (await repo.campaigns(userId)).find(c => c.id === id)!;
    },

    /* ---------- drafts ---------- */

    /**
     * Drafts one thread per job: the first email and its follow-ups, all waiting for review. A job is skipped when
     * it has no usable contact, the address was emailed before or is suppressed, or the company was contacted
     * within the cooldown.
     */
    async draft(userId: string, campaignId: string, req: DraftRequest): Promise<DraftResult> {
      const campaign = await requireCampaign(userId, campaignId);
      const profile = await requireProfile(userId);
      const rules = await deps.settings.sendingRules(userId);
      const initial = await repo.template(userId, campaign.templateId);
      if (!initial) throw new AppError('VALIDATION', "The campaign's template was deleted.");
      const followUps = (await Promise.all(campaign.followUpTemplateIds.map(id => repo.template(userId, id)))).filter(
        (t): t is TemplateView => !!t,
      );
      const steps = followUps.slice(0, rules.followUps.length);

      const skipped: DraftResult['skipped'] = [];
      const candidates: { job: DraftJob; options: DraftContact[]; contactId?: string }[] = [];
      for (const item of req.items) {
        const job = await repo.jobForDraft(userId, item.jobId);
        if (!job) {
          skipped.push({ ...item, reason: 'This job is not in your list.' });
          continue;
        }
        if (item.contactId) {
          const c = await repo.contact(userId, item.contactId);
          if (!c) {
            skipped.push({ ...item, reason: 'Contact not found.' });
            continue;
          }
          candidates.push({ job, options: [c], contactId: c.id });
        } else {
          const list = (await contactsRepo.forCompany(userId, job.companyId)).sort(
            (a, b) => contactRank(a) - contactRank(b),
          );
          if (!list.length) {
            skipped.push({ ...item, reason: 'No contact for this company yet. Run contact discovery first.' });
            continue;
          }
          candidates.push({ job, options: list });
        }
      }

      // a job joins each campaign once (it may be in other campaigns too)
      const joined = await repo.jobCampaigns(
        userId,
        candidates.map(c => c.job.id),
      );
      for (let i = candidates.length - 1; i >= 0; i--) {
        const c = candidates[i]!;
        if (!joined.get(c.job.id)?.some(j => j.campaignId === campaignId)) continue;
        skipped.push({
          jobId: c.job.id,
          ...(c.contactId ? { contactId: c.contactId } : {}),
          reason: 'This job is already in this campaign.',
        });
        candidates.splice(i, 1);
      }

      const allEmails = [...new Set(candidates.flatMap(c => c.options.map(o => o.email)))];
      const [suppressed, inUse, recent] = await Promise.all([
        repo.suppressed(userId, allEmails),
        repo.lastEmailedTo(userId, allEmails),
        rules.companyCooldownDays
          ? repo.companiesContactedSince(
              userId,
              candidates.map(c => c.job.companyId),
              new Date(now().getTime() - rules.companyCooldownDays * 86_400_000),
            )
          : Promise.resolve(new Set<string>()),
      ]);

      const created: string[] = [];
      const warnings: DraftResult['warnings'] = [];
      let aiFallbacks = 0;
      const batchCompanies = new Set<string>();
      // most jobs share the campaign's resume: each file is read once
      const files = new Map<string | null, ReturnType<typeof resumeFor>>();
      for (const { job, options, contactId } of candidates) {
        const skip = (reason: string) => skipped.push({ jobId: job.id, ...(contactId ? { contactId } : {}), reason });
        const cooling = recent.has(job.companyId) || (rules.companyCooldownDays && batchCompanies.has(job.companyId));
        // the cooldown keeps you from emailing several people at one company; the same job in another campaign
        // is a deliberate second try, so it only warns
        const sameJobBefore = !!joined.get(job.id)?.length;
        if (cooling && !sameJobBefore) {
          skip(`${job.company} was contacted in the last ${rules.companyCooldownDays} days.`);
          continue;
        }
        // an address not emailed before is preferred; an emailed one is still used, with a warning
        const usable = options.filter(o => !suppressed.has(o.email));
        const contact = usable.find(o => !inUse.has(o.email)) ?? usable[0];
        if (!contact) {
          skip('The contact asked not to be emailed or the address bounced.');
          continue;
        }
        const before = inUse.get(contact.email);
        if (before) warnings.push({ jobId: job.id, reason: emailedBefore(contact.email, before) });
        else if (cooling)
          warnings.push({
            jobId: job.id,
            reason: `You emailed someone at ${job.company} in the last ${rules.companyCooldownDays} days.`,
          });

        if (!files.has(job.resumeId)) files.set(job.resumeId, resumeFor(userId, campaign, job));
        const resume = await files.get(job.resumeId)!;
        const { opener, aiFailed } = await openerFor(
          userId,
          campaign.useAi,
          profile,
          resume?.text || null,
          job,
          contact,
        );
        if (aiFailed) aiFallbacks++;
        const values = valuesFor(profile, job, contact, opener, resume, campaign.attachResume);
        const subject = render(initial.subject, values);
        const threadId = uuidv7();
        const base = { userId, campaignId, threadId, contactId: contact.id, companyId: job.companyId, jobId: job.id };
        const ok = await repo.insertThread([
          { ...base, id: threadId, step: 0, toEmail: contact.email, subject, body: render(initial.body, values) },
          ...steps.map((t, i) => ({
            ...base,
            step: i + 1,
            toEmail: contact.email,
            subject: /^re:/i.test(subject) ? subject : `Re: ${subject}`,
            body: render(t.body, values),
          })),
        ]);
        if (!ok) {
          skip('This address was already emailed.');
          continue;
        }
        inUse.set(contact.email, now());
        batchCompanies.add(job.companyId);
        created.push(threadId);
      }

      // report skips in the order the jobs were asked for
      const order = new Map(req.items.map((item, i) => [item.jobId, i]));
      skipped.sort((a, b) => (order.get(a.jobId) ?? 0) - (order.get(b.jobId) ?? 0));
      // and drafts in the order they were made (ids from the same millisecond need not sort in order)
      const made = new Map(created.map((id, i) => [id, i]));
      const views = await repo.views(userId, created);
      views.sort((a, b) => (made.get(a.id) ?? 0) - (made.get(b.id) ?? 0));
      return { created: views, skipped, warnings, aiFallbacks };
    },

    /** The campaigns a job is in, oldest first. */
    async jobCampaigns(userId: string, jobId: string): Promise<JobCampaign[]> {
      return (await repo.jobCampaigns(userId, [jobId])).get(jobId) ?? [];
    },

    /** Every email about one job, campaign and direct, newest first. */
    async jobEmails(userId: string, jobId: string): Promise<EmailView[]> {
      return repo.jobEmails(userId, jobId);
    },

    /** Every email sent and received about one job, by recipient. */
    async jobConversation(userId: string, jobId: string): Promise<Conversation> {
      const job = await repo.jobForDraft(userId, jobId);
      if (!job) throw new AppError('NOT_FOUND', 'Job not found');
      return {
        job: { id: job.id, title: job.title },
        companyId: job.companyId,
        company: job.company,
        threads: await threadsOf(userId, await repo.conversationEmails(userId, { jobId })),
      };
    },

    /** The conversation an email is part of: its whole job's, or only its thread's when the job no longer exists. */
    async conversation(userId: string, emailId: string): Promise<Conversation> {
      const [email] = await repo.views(userId, [emailId]);
      if (!email) throw new AppError('NOT_FOUND', 'Email not found');
      const by = email.job ? { jobId: email.job.id } : { threadId: email.threadId };
      return {
        job: email.job,
        companyId: email.companyId,
        company: email.company,
        threads: await threadsOf(userId, await repo.conversationEmails(userId, by)),
      };
    },

    /**
     * Prefills an email for one job, sent outside a campaign: a template filled in for the contact (AI opener when
     * AI is set up), and warnings when the address or company was emailed before. Nothing is saved.
     */
    async compose(userId: string, jobId: string, req: ComposeRequest): Promise<ComposedEmail> {
      const job = await repo.jobForDraft(userId, jobId);
      if (!job) throw new AppError('NOT_FOUND', 'Job not found');
      const profile = await requireProfile(userId);
      let contact: DraftContact;
      if (req.contactId) {
        const c = await repo.contact(userId, req.contactId);
        if (!c) throw new AppError('NOT_FOUND', 'Contact not found');
        contact = c;
      } else {
        contact = { id: '', name: null, role: null, email: req.to! };
      }
      await checkResume(userId, req.resumeId, jobId);
      const resume = await deps.resume.file(userId, req.resumeId ?? job.resumeId);
      const templates = (await repo.templates(userId)).filter(t => t.kind === 'initial');
      const template = req.templateId ? templates.find(t => t.id === req.templateId) : templates[0];
      if (!template) throw new AppError('VALIDATION', 'Create an email template first.');

      const aiOn = !!(await deps.settings.getAiCredentials(userId));
      const { opener, aiFailed } = await openerFor(userId, aiOn, profile, resume?.text || null, job, contact);
      const values = valuesFor(profile, job, contact, opener, resume, !!resume);
      return {
        to: contact.email,
        contactId: req.contactId ?? null,
        subject: render(template.subject, values),
        body: render(template.body, values),
        resumeId: resume?.id ?? null,
        warnings: await this.sendWarnings(userId, contact.email, job.companyId, job.company),
        aiFallback: aiOn && aiFailed,
      };
    },

    /** Rewrites a drafted email with the user's AI: same facts, links and names; clearer and more natural. */
    async rephrase(userId: string, jobId: string, input: RephraseInput): Promise<RephraseInput> {
      const job = await repo.jobForDraft(userId, jobId);
      if (!job) throw new AppError('NOT_FOUND', 'Job not found');
      const creds = await deps.settings.getAiCredentials(userId);
      if (!creds) throw new AppError('VALIDATION', 'Set up an AI provider in Settings first.');
      const raw = await completeJson(deps.http, creds, {
        system:
          'You rewrite job-application emails. Reply with ONLY one JSON object, no prose, no code fences: ' +
          '{"subject": string, "body": string}. Keep every fact, name, link, number and the sign-off; do not invent ' +
          'anything. Make it clear, warm, confident and concise; keep plain-text line breaks. Same language as the input. ' +
          'If you cannot do it, reply {"error": "why"}.',
        prompt: `Job: ${job.title} at ${job.company}\n\nSubject: ${input.subject}\n\nBody:\n${input.body}`,
        maxTokens: 3000,
      });
      const parsed = rephraseSchema.safeParse(raw);
      if (!parsed.success) {
        throw aiJsonError(
          { kind: 'schema', reason: 'answer is not {subject, body}', issues: schemaIssues(parsed.error.issues) },
          JSON.stringify(raw),
        );
      }
      return parsed.data;
    },

    /** Why sending to this address might be a second email: the address or the company was emailed before. */
    async sendWarnings(userId: string, email: string, companyId: string, company: string): Promise<string[]> {
      const rules = await deps.settings.sendingRules(userId);
      const [before, atCompany] = await Promise.all([
        repo.lastEmailedTo(userId, [email]),
        repo.emailedAtCompany(userId, companyId),
      ]);
      const at = before.get(email);
      if (at) return [emailedBefore(email, at)];
      // someone else at the company: name who, when it is within the cooldown
      const since = now().getTime() - rules.companyCooldownDays * 86_400_000;
      const recent = rules.companyCooldownDays ? atCompany.filter(e => e.at.getTime() >= since) : [];
      if (!recent.length) return [];
      const who = recent
        .slice(0, 3)
        .map(e => `${e.email} on ${day(e.at)}`)
        .join(', ');
      const more = recent.length > 3 ? ` and ${recent.length - 3} more` : '';
      return [
        `You already emailed someone at ${company} in the last ${rules.companyCooldownDays} days: ${who}${more}.`,
      ];
    },

    /** Addresses at this job's company that were emailed before, newest first (for "already emailed" badges). */
    async emailedForJob(userId: string, jobId: string): Promise<EmailedAddress[]> {
      const job = await repo.jobForDraft(userId, jobId);
      if (!job) throw new AppError('NOT_FOUND', 'Job not found');
      return (await repo.emailedAtCompany(userId, job.companyId)).map(e => ({
        email: e.email,
        at: e.at.toISOString(),
      }));
    },

    /** Checks a direct email before it is sent: the job, contact and resume must be the user's. */
    async directEmail(userId: string, jobId: string, input: DirectSendInput) {
      const job = await repo.jobForDraft(userId, jobId);
      if (!job) throw new AppError('NOT_FOUND', 'Job not found');
      if (input.contactId && !(await repo.contact(userId, input.contactId)))
        throw new AppError('NOT_FOUND', 'Contact not found');
      let attach = null;
      if (input.resumeId) {
        await checkResume(userId, input.resumeId, jobId);
        attach = await deps.resume.file(userId, input.resumeId);
      }
      return {
        row: {
          companyId: job.companyId,
          jobId: job.id,
          contactId: input.contactId ?? null,
          toEmail: input.to,
          subject: input.subject,
          body: input.body,
        },
        attach,
      };
    },

    /** Writes the opener again with AI and re-renders a first-email draft (manual edits to it are replaced). */
    async rewrite(userId: string, emailId: string): Promise<EmailDetail> {
      const email = await repo.email(userId, emailId);
      if (!email) throw new AppError('NOT_FOUND', 'Email not found');
      if (email.status !== 'draft' || email.step !== 0) {
        throw new AppError('VALIDATION', 'Only a first-email draft can be rewritten.');
      }
      if (!(await deps.settings.getAiCredentials(userId))) {
        throw new AppError('SETUP_REQUIRED', 'Set up an AI provider in settings first.');
      }
      if (!email.campaignId) throw new AppError('VALIDATION', 'Only a campaign draft can be rewritten.');
      const campaign = await requireCampaign(userId, email.campaignId);
      const profile = await requireProfile(userId);
      const job = email.jobId ? await repo.jobForDraft(userId, email.jobId) : null;
      const contact = email.contactId ? await repo.contact(userId, email.contactId) : null;
      const template = await repo.template(userId, campaign.templateId);
      if (!job || !contact || !template) {
        throw new AppError('VALIDATION', 'The job, contact or template of this draft no longer exists.');
      }
      const resume = await resumeFor(userId, campaign, job);
      const { opener, aiFailed } = await openerFor(userId, true, profile, resume?.text || null, job, contact);
      if (aiFailed) throw new AppError('AI_FAILED', 'The AI could not write an opener. Check the AI settings.');
      const values = valuesFor(profile, job, contact, opener, resume, campaign.attachResume);
      await repo.updateContent(userId, emailId, {
        subject: render(template.subject, values),
        body: render(template.body, values),
      });
      return this.get(userId, emailId);
    },

    /* ---------- review ---------- */

    async list(userId: string, query: EmailListQuery): Promise<EmailListResponse> {
      return repo.list(userId, query);
    },

    async get(userId: string, id: string): Promise<EmailDetail> {
      const [view] = await repo.views(userId, [id]);
      if (!view) throw new AppError('NOT_FOUND', 'Email not found');
      return { ...view, events: (await repo.events([id])).get(id) ?? [] };
    },

    async edit(userId: string, id: string, input: EmailUpdate): Promise<EmailDetail> {
      if (!(await repo.updateContent(userId, id, input))) {
        const email = await repo.email(userId, id);
        if (!email) throw new AppError('NOT_FOUND', 'Email not found');
        throw new AppError('VALIDATION', 'Only drafts and queued emails can be edited.');
      }
      return this.get(userId, id);
    },

    /** Approves drafts; each approved first email may go out at the next sending slot. */
    async approve(userId: string, input: ApproveInput): Promise<{ approved: number }> {
      if (!(await deps.settings.getSmtpCredentials(userId))) {
        throw new AppError('SETUP_REQUIRED', 'Set up your email account (SMTP) in settings first.');
      }
      if (input.campaignId) await requireCampaign(userId, input.campaignId);
      const threads = await repo.draftThreads(userId, input);
      const firstIds = await repo.approveThreads(userId, threads, now());
      await repo.addEvents(userId, firstIds, 'approved');
      return { approved: firstIds.length };
    },

    /** Cancels an email that has not gone out, and the follow-ups after it. */
    async cancel(userId: string, id: string): Promise<EmailDetail> {
      const email = await repo.email(userId, id);
      if (!email) throw new AppError('NOT_FOUND', 'Email not found');
      if (email.status === 'sending') throw new AppError('BUSY', 'This email is being sent right now.');
      if (email.status !== 'draft' && email.status !== 'queued') {
        throw new AppError('VALIDATION', 'Only drafts and queued emails can be cancelled.');
      }
      const ids = await repo.cancelThread(userId, email.threadId, email.step, 'Cancelled by you');
      await repo.addEvents(userId, ids, 'cancelled', { by: 'user' });
      return this.get(userId, id);
    },

    /** The resume file to attach to an answer in this email's thread. */
    async replyAttachment(userId: string, emailId: string, resumeId: string | null | undefined) {
      if (!resumeId) return null;
      const email = await repo.email(userId, emailId);
      await checkResume(userId, resumeId, email?.jobId ?? undefined);
      return deps.resume.file(userId, resumeId);
    },

    /** Cancels everything that still waits to go to a company (the user blocked it). Returns how many emails. */
    async cancelForCompany(userId: string, companyId: string): Promise<number> {
      const ids = await repo.cancelCompany(userId, companyId, 'You blocked this company');
      await repo.addEvents(userId, ids, 'cancelled', { by: 'block' });
      return ids.length;
    },

    /* ---------- suppression ---------- */

    async suppressions(userId: string): Promise<SuppressionView[]> {
      return repo.suppressions(userId);
    },

    async suppress(userId: string, email: string): Promise<void> {
      await repo.suppress(userId, email, 'manual');
      const ids = await repo.cancelTo(userId, email, 'Address is on your do-not-email list');
      await repo.addEvents(userId, ids, 'cancelled', { by: 'suppression' });
    },

    async unsuppress(userId: string, email: string): Promise<void> {
      if (!(await repo.unsuppress(userId, email))) throw new AppError('NOT_FOUND', 'Address not on the list');
    },

    /* ---------- dashboard ---------- */

    async summary(userId: string): Promise<DashboardSummary> {
      const rules = await deps.settings.sendingRules(userId);
      const { midnightUtc } = localTime(now(), rules.timezone);
      const [sent, events, statuses, funnel, firstSent] = await Promise.all([
        repo.sentSince(userId, midnightUtc),
        repo.eventsSince(userId, ['replied', 'bounced'], midnightUtc),
        repo.statusCounts(userId),
        repo.funnel(userId),
        repo.firstSent(userId),
      ]);
      // today's real limit: the warm-up ramp keeps it below dailyLimit for a new sender
      const limit = dailyCap(rules, firstSent, now());
      return {
        today: {
          sent,
          limit,
          remaining: Math.max(0, limit - sent),
          replies: events.get('replied') ?? 0,
          bounces: events.get('bounced') ?? 0,
        },
        drafts: statuses.get('draft')?.first ?? 0,
        queued: statuses.get('queued')?.all ?? 0,
        campaigns: funnel,
      };
    },
  };
}

export type OutreachService = ReturnType<typeof createOutreachService>;
