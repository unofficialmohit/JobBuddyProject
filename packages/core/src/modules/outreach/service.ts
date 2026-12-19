import { uuidv7, type Db } from '@jobbuddy/db';
import {
  localTime,
  templateInputSchema,
  type ApproveInput,
  type CampaignInput,
  type CampaignUpdate,
  type CampaignView,
  type DashboardSummary,
  type DraftRequest,
  type DraftResult,
  type EmailDetail,
  type EmailListQuery,
  type EmailListResponse,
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
import { cleanOpener, OPENER_SYSTEM, openerPrompt, ruleOpener } from '@core/modules/ai/prompts';
import { contactRank } from '@core/modules/contacts/emails';
import { createContactsRepository } from '@core/modules/contacts/repository';
import type { Http } from '@core/modules/jobs/http';
import { createOutreachRepository } from '@core/modules/outreach/repository';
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

  async function checkResume(userId: string, resumeId: string | null | undefined) {
    if (resumeId && !(await deps.resume.owns(userId, resumeId))) {
      throw new AppError('VALIDATION', 'That resume does not exist.');
    }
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
      const resume = await deps.resume.file(userId, campaign.resumeId);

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

      // a job joins one campaign only
      const joined = await repo.jobCampaigns(
        userId,
        candidates.map(c => c.job.id),
      );
      for (let i = candidates.length - 1; i >= 0; i--) {
        const c = candidates[i]!;
        const inCampaign = joined.get(c.job.id);
        if (!inCampaign) continue;
        skipped.push({
          jobId: c.job.id,
          ...(c.contactId ? { contactId: c.contactId } : {}),
          reason: `This job is already in the campaign "${inCampaign.campaignName}".`,
        });
        candidates.splice(i, 1);
      }

      const allEmails = [...new Set(candidates.flatMap(c => c.options.map(o => o.email)))];
      const [suppressed, inUse, recent] = await Promise.all([
        repo.suppressed(userId, allEmails),
        repo.addressesInUse(userId, allEmails),
        rules.companyCooldownDays
          ? repo.companiesContactedSince(
              userId,
              candidates.map(c => c.job.companyId),
              new Date(now().getTime() - rules.companyCooldownDays * 86_400_000),
            )
          : Promise.resolve(new Set<string>()),
      ]);

      const created: string[] = [];
      let aiFallbacks = 0;
      const batchCompanies = new Set<string>();
      for (const { job, options, contactId } of candidates) {
        const skip = (reason: string) => skipped.push({ jobId: job.id, ...(contactId ? { contactId } : {}), reason });
        if (recent.has(job.companyId) || (rules.companyCooldownDays && batchCompanies.has(job.companyId))) {
          skip(`${job.company} was contacted in the last ${rules.companyCooldownDays} days.`);
          continue;
        }
        const contact = options.find(o => !suppressed.has(o.email) && !inUse.has(o.email));
        if (!contact) {
          skip(
            options.some(o => suppressed.has(o.email))
              ? 'The contact asked not to be emailed or the address bounced.'
              : 'This address was already emailed.',
          );
          continue;
        }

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
        inUse.add(contact.email);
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
      return { created: views, skipped, aiFallbacks };
    },

    /** The campaign a job is in, or null. */
    async jobCampaign(userId: string, jobId: string): Promise<JobCampaign | null> {
      return (await repo.jobCampaigns(userId, [jobId])).get(jobId) ?? null;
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
      const campaign = await requireCampaign(userId, email.campaignId);
      const profile = await requireProfile(userId);
      const job = email.jobId ? await repo.jobForDraft(userId, email.jobId) : null;
      const contact = email.contactId ? await repo.contact(userId, email.contactId) : null;
      const template = await repo.template(userId, campaign.templateId);
      if (!job || !contact || !template) {
        throw new AppError('VALIDATION', 'The job, contact or template of this draft no longer exists.');
      }
      const resume = await deps.resume.file(userId, campaign.resumeId);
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
      return { ...view, events: await repo.events(id) };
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
