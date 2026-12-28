import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  campaigns,
  companies,
  contacts,
  emailEvents,
  emailMessages,
  jobMatches,
  jobs,
  outboundEmails,
  resumes,
  suppressions,
  templates,
  type Db,
} from '@jobbuddy/db';
import type {
  CampaignUpdate,
  CampaignView,
  EmailEventType,
  EmailEventView,
  EmailListQuery,
  EmailStatus,
  EmailView,
  JobCampaign,
  MailMessage,
  SuppressionReason,
  SuppressionView,
  TemplateView,
} from '@jobbuddy/shared';
import type { SentRef } from '@core/modules/outreach/tracking';

type EmailRow = typeof outboundEmails.$inferSelect;
type NewEmail = typeof outboundEmails.$inferInsert;
export type MessageRow = typeof emailMessages.$inferSelect;
export type NewMessage = typeof emailMessages.$inferInsert;

/** A thread counts as "live" (blocks another email to the same address) unless it was cancelled or failed. */
const DEAD: EmailStatus[] = ['cancelled', 'failed'];

const iso = (d: Date | null) => (d ? d.toISOString() : null);

const toTemplate = (t: typeof templates.$inferSelect): TemplateView => ({
  id: t.id,
  name: t.name,
  kind: t.kind,
  subject: t.subject,
  body: t.body,
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});

const emailView = {
  id: outboundEmails.id,
  threadId: outboundEmails.threadId,
  campaignId: outboundEmails.campaignId,
  campaign: campaigns.name,
  step: outboundEmails.step,
  to: outboundEmails.toEmail,
  contactId: contacts.id,
  contactName: contacts.name,
  contactRole: contacts.role,
  companyId: outboundEmails.companyId,
  company: companies.name,
  jobId: jobs.id,
  jobTitle: jobs.title,
  subject: outboundEmails.subject,
  body: outboundEmails.body,
  status: outboundEmails.status,
  scheduledAt: outboundEmails.scheduledAt,
  sentAt: outboundEmails.sentAt,
  error: outboundEmails.error,
  attempts: outboundEmails.attempts,
  attachmentName: outboundEmails.attachmentName,
  repliedAt: sql<Date | null>`(
    select max(${emailMessages.at}) from ${emailMessages}
    where ${emailMessages.userId} = ${outboundEmails.userId} and ${emailMessages.threadId} = ${outboundEmails.threadId}
      and ${emailMessages.direction} = 'in' and not ${emailMessages.auto}
  )`.mapWith((v: string | Date) => new Date(v)),
  createdAt: outboundEmails.createdAt,
};

type EmailViewRow = {
  id: string;
  threadId: string;
  campaignId: string | null;
  campaign: string | null;
  step: number;
  to: string;
  contactId: string | null;
  contactName: string | null;
  contactRole: string | null;
  companyId: string;
  company: string;
  jobId: string | null;
  jobTitle: string | null;
  subject: string;
  body: string;
  status: EmailStatus;
  scheduledAt: Date | null;
  sentAt: Date | null;
  error: string | null;
  attempts: number;
  attachmentName: string | null;
  repliedAt: Date | null;
  createdAt: Date;
};

const toEmailView = (r: EmailViewRow): EmailView => ({
  id: r.id,
  threadId: r.threadId,
  campaignId: r.campaignId,
  campaign: r.campaign,
  step: r.step,
  to: r.to,
  contact: r.contactId ? { id: r.contactId, name: r.contactName, role: r.contactRole } : null,
  companyId: r.companyId,
  company: r.company,
  job: r.jobId && r.jobTitle ? { id: r.jobId, title: r.jobTitle } : null,
  subject: r.subject,
  body: r.body,
  status: r.status,
  scheduledAt: iso(r.scheduledAt),
  sentAt: iso(r.sentAt),
  error: r.error,
  attempts: r.attempts,
  attachmentName: r.attachmentName,
  repliedAt: iso(r.repliedAt),
  createdAt: r.createdAt.toISOString(),
});

export const toMailMessage = (m: MessageRow): MailMessage => ({
  id: m.id,
  emailId: m.emailId,
  threadId: m.threadId,
  direction: m.direction,
  address: m.address,
  name: m.name,
  subject: m.subject,
  body: m.body,
  auto: m.auto,
  attachments: m.attachments,
  at: m.at.toISOString(),
});

/** `now` stamps events, so the timeline follows the same clock as the sending engine. */
export function createOutreachRepository(db: Db, now: () => Date = () => new Date()) {
  const selectEmails = () =>
    db
      .select(emailView)
      .from(outboundEmails)
      // direct emails have no campaign
      .leftJoin(campaigns, eq(campaigns.id, outboundEmails.campaignId))
      .innerJoin(companies, eq(companies.id, outboundEmails.companyId))
      .leftJoin(contacts, eq(contacts.id, outboundEmails.contactId))
      .leftJoin(jobs, eq(jobs.id, outboundEmails.jobId));

  return {
    /* ---------- templates ---------- */

    async templates(userId: string): Promise<TemplateView[]> {
      const rows = await db
        .select()
        .from(templates)
        .where(eq(templates.userId, userId))
        .orderBy(asc(templates.kind), asc(templates.createdAt));
      return rows.map(toTemplate);
    },

    async template(userId: string, id: string): Promise<TemplateView | null> {
      const [row] = await db
        .select()
        .from(templates)
        .where(and(eq(templates.userId, userId), eq(templates.id, id)))
        .limit(1);
      return row ? toTemplate(row) : null;
    },

    async addTemplates(
      userId: string,
      rows: { name: string; kind: TemplateView['kind']; subject: string; body: string }[],
    ): Promise<TemplateView[]> {
      const out = await db
        .insert(templates)
        .values(rows.map(r => ({ ...r, userId })))
        .returning();
      return out.map(toTemplate);
    },

    async updateTemplate(
      userId: string,
      id: string,
      values: { name: string; kind: TemplateView['kind']; subject: string; body: string },
    ): Promise<TemplateView | null> {
      const [row] = await db
        .update(templates)
        .set(values)
        .where(and(eq(templates.userId, userId), eq(templates.id, id)))
        .returning();
      return row ? toTemplate(row) : null;
    },

    /** Campaigns that use a template, as the first email or a follow-up. */
    async campaignsUsingTemplate(userId: string, templateId: string): Promise<string[]> {
      const rows = await db
        .select({ name: campaigns.name })
        .from(campaigns)
        .where(
          and(
            eq(campaigns.userId, userId),
            or(eq(campaigns.templateId, templateId), sql`${templateId}::uuid = any(${campaigns.followUpTemplateIds})`),
          ),
        );
      return rows.map(r => r.name);
    },

    async deleteTemplate(userId: string, id: string): Promise<boolean> {
      const rows = await db
        .delete(templates)
        .where(and(eq(templates.userId, userId), eq(templates.id, id)))
        .returning({ id: templates.id });
      return rows.length > 0;
    },

    /* ---------- campaigns ---------- */

    async campaigns(userId: string): Promise<CampaignView[]> {
      const [rows, counts, mine] = await Promise.all([
        db.select().from(campaigns).where(eq(campaigns.userId, userId)).orderBy(desc(campaigns.createdAt)),
        db
          .select({
            campaignId: outboundEmails.campaignId,
            status: outboundEmails.status,
            n: count(),
            first: sql<number>`count(*) filter (where ${outboundEmails.step} = 0)`.mapWith(Number),
          })
          .from(outboundEmails)
          .where(eq(outboundEmails.userId, userId))
          .groupBy(outboundEmails.campaignId, outboundEmails.status),
        db
          .select({ id: resumes.id, name: resumes.name, fileName: resumes.fileName, isPrimary: resumes.isPrimary })
          .from(resumes)
          .where(eq(resumes.userId, userId)),
      ]);
      const label = (r: { name: string; fileName: string } | undefined) => (r ? r.name || r.fileName : null);
      const fallback = mine.find(r => r.isPrimary);
      const of = (id: string, key: 'n' | 'first') =>
        Object.fromEntries(counts.filter(x => x.campaignId === id && x[key]).map(x => [x.status, x[key]]));
      return rows.map(c => ({
        id: c.id,
        name: c.name,
        status: c.status,
        templateId: c.templateId,
        followUpTemplateIds: c.followUpTemplateIds,
        attachResume: c.attachResume,
        resumeId: c.resumeId,
        resumeName: label(mine.find(r => r.id === c.resumeId) ?? fallback),
        useAi: c.useAi,
        createdAt: c.createdAt.toISOString(),
        counts: of(c.id, 'n'),
        threads: of(c.id, 'first'),
      }));
    },

    async campaign(userId: string, id: string) {
      const [row] = await db
        .select()
        .from(campaigns)
        .where(and(eq(campaigns.userId, userId), eq(campaigns.id, id)))
        .limit(1);
      return row ?? null;
    },

    async addCampaign(values: typeof campaigns.$inferInsert): Promise<string> {
      const [row] = await db.insert(campaigns).values(values).returning({ id: campaigns.id });
      return row!.id;
    },

    async updateCampaign(userId: string, id: string, values: CampaignUpdate): Promise<boolean> {
      const rows = await db
        .update(campaigns)
        .set(values)
        .where(and(eq(campaigns.userId, userId), eq(campaigns.id, id)))
        .returning({ id: campaigns.id });
      return rows.length > 0;
    },

    /* ---------- drafting ---------- */

    /** A job from the user's list, with what the match found. */
    async jobForDraft(userId: string, jobId: string) {
      const [row] = await db
        .select({
          id: jobs.id,
          title: jobs.title,
          description: jobs.description,
          companyId: companies.id,
          company: companies.name,
          matchedSkills: jobMatches.matchedSkills,
          reasons: jobMatches.reasons,
          /** the resume picked for this job, if any */
          resumeId: jobMatches.resumeId,
        })
        .from(jobMatches)
        .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
        .innerJoin(companies, eq(companies.id, jobs.companyId))
        .where(and(eq(jobMatches.userId, userId), eq(jobMatches.jobId, jobId)))
        .limit(1);
      return row ?? null;
    },

    async contact(userId: string, id: string) {
      const [row] = await db
        .select()
        .from(contacts)
        .where(and(eq(contacts.userId, userId), eq(contacts.id, id)))
        .limit(1);
      return row ?? null;
    },

    /** Which of these addresses must not be emailed, and why. */
    async suppressed(userId: string, emails: string[]): Promise<Map<string, SuppressionReason>> {
      if (!emails.length) return new Map();
      const rows = await db
        .select({ email: suppressions.email, reason: suppressions.reason })
        .from(suppressions)
        .where(and(eq(suppressions.userId, userId), inArray(suppressions.email, emails)));
      return new Map(rows.map(r => [r.email, r.reason]));
    },

    /** When each address was last emailed (a live first email), for the "emailed before" warning. */
    async lastEmailedTo(userId: string, emails: string[]): Promise<Map<string, Date>> {
      if (!emails.length) return new Map();
      const rows = await db
        .select({
          email: outboundEmails.toEmail,
          at: sql<Date>`max(coalesce(${outboundEmails.sentAt}, ${outboundEmails.createdAt}))`.mapWith(
            (v: string | Date) => new Date(v),
          ),
        })
        .from(outboundEmails)
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.step, 0),
            inArray(outboundEmails.toEmail, emails),
            notInArray(outboundEmails.status, DEAD),
          ),
        )
        .groupBy(outboundEmails.toEmail);
      return new Map(rows.map(r => [r.email, r.at]));
    },

    /** Every address at a company that got a live first email, with when it last did, newest first. */
    async emailedAtCompany(userId: string, companyId: string): Promise<{ email: string; at: Date }[]> {
      const at = sql<Date>`max(coalesce(${outboundEmails.sentAt}, ${outboundEmails.createdAt}))`.mapWith(
        (v: string | Date) => new Date(v),
      );
      const rows = await db
        .select({ email: outboundEmails.toEmail, at })
        .from(outboundEmails)
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.companyId, companyId),
            eq(outboundEmails.step, 0),
            notInArray(outboundEmails.status, DEAD),
          ),
        )
        .groupBy(outboundEmails.toEmail)
        .orderBy(desc(at));
      return rows;
    },

    /** Every email about one job, newest first: campaign and direct, follow-ups included. */
    async jobEmails(userId: string, jobId: string): Promise<EmailView[]> {
      const rows = await selectEmails()
        .where(and(eq(outboundEmails.userId, userId), eq(outboundEmails.jobId, jobId)))
        .orderBy(desc(outboundEmails.createdAt), asc(outboundEmails.step));
      return rows.map(toEmailView);
    },

    /** The resume picked for a job; null when the usual one is sent. */
    async jobResumeId(userId: string, jobId: string): Promise<string | null> {
      const [row] = await db
        .select({ id: jobMatches.resumeId })
        .from(jobMatches)
        .where(and(eq(jobMatches.userId, userId), eq(jobMatches.jobId, jobId)));
      return row?.id ?? null;
    },

    /* ---------- conversations ---------- */

    /** The emails of one job, or of one thread, without drafts: each thread's in step order. */
    async conversationEmails(userId: string, by: { jobId: string } | { threadId: string }): Promise<EmailView[]> {
      const rows = await selectEmails()
        .where(
          and(
            eq(outboundEmails.userId, userId),
            ne(outboundEmails.status, 'draft'),
            'jobId' in by ? eq(outboundEmails.jobId, by.jobId) : eq(outboundEmails.threadId, by.threadId),
          ),
        )
        .orderBy(asc(outboundEmails.threadId), asc(outboundEmails.step));
      return rows.map(toEmailView);
    },

    /** Received mails and the user's answers in these threads, oldest first. */
    async messages(userId: string, threadIds: string[]): Promise<MessageRow[]> {
      if (!threadIds.length) return [];
      return db
        .select()
        .from(emailMessages)
        .where(and(eq(emailMessages.userId, userId), inArray(emailMessages.threadId, threadIds)))
        .orderBy(asc(emailMessages.at), asc(emailMessages.id));
    },

    /** Stores a mail of a conversation; null when it is stored already (the inbox was read again). */
    async addMessage(row: NewMessage): Promise<MessageRow | null> {
      const [saved] = await db.insert(emailMessages).values(row).onConflictDoNothing().returning();
      return saved ?? null;
    },

    /** Cancels every waiting email to a company. Returns the cancelled ids. */
    async cancelCompany(userId: string, companyId: string, reason: string): Promise<string[]> {
      const rows = await db
        .update(outboundEmails)
        .set({ status: 'cancelled', error: reason, scheduledAt: null })
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.companyId, companyId),
            inArray(outboundEmails.status, ['draft', 'queued']),
          ),
        )
        .returning({ id: outboundEmails.id });
      return rows.map(r => r.id);
    },

    /** Companies with a live first email made since `since`. */
    async companiesContactedSince(userId: string, companyIds: string[], since: Date): Promise<Set<string>> {
      if (!companyIds.length) return new Set();
      const rows = await db
        .select({ companyId: outboundEmails.companyId })
        .from(outboundEmails)
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.step, 0),
            inArray(outboundEmails.companyId, companyIds),
            notInArray(outboundEmails.status, DEAD),
            gte(outboundEmails.createdAt, since),
          ),
        );
      return new Set(rows.map(r => r.companyId));
    },

    /** Saves a thread (first email + follow-up drafts) in one transaction. Returns false on a duplicate. */
    async insertThread(rows: NewEmail[]): Promise<boolean> {
      try {
        await db.transaction(async tx => {
          await tx.insert(outboundEmails).values(rows);
        });
        return true;
      } catch (err) {
        const e = err as { code?: string; cause?: { code?: string } };
        if ((e.code ?? e.cause?.code) === '23505') return false;
        throw err;
      }
    },

    /* ---------- review ---------- */

    async list(userId: string, q: EmailListQuery): Promise<{ emails: EmailView[]; nextCursor: string | null }> {
      const where: SQL[] = [eq(outboundEmails.userId, userId)];
      if (q.status.length) where.push(inArray(outboundEmails.status, q.status));
      if (q.campaignId) where.push(eq(outboundEmails.campaignId, q.campaignId));
      if (q.cursor) where.push(lt(outboundEmails.id, q.cursor));
      const rows = await selectEmails()
        .where(and(...where))
        .orderBy(desc(outboundEmails.id))
        .limit(q.limit + 1);
      const page = rows.slice(0, q.limit).map(r => toEmailView(r));
      return { emails: page, nextCursor: rows.length > q.limit ? page[page.length - 1]!.id : null };
    },

    async views(userId: string, ids: string[]): Promise<EmailView[]> {
      if (!ids.length) return [];
      const rows = await selectEmails()
        .where(and(eq(outboundEmails.userId, userId), inArray(outboundEmails.id, ids)))
        .orderBy(asc(outboundEmails.id));
      return rows.map(r => toEmailView(r));
    },

    async email(userId: string, id: string): Promise<EmailRow | null> {
      const [row] = await db
        .select()
        .from(outboundEmails)
        .where(and(eq(outboundEmails.userId, userId), eq(outboundEmails.id, id)))
        .limit(1);
      return row ?? null;
    },

    /** The timeline of each email, oldest first. */
    async events(emailIds: string[]): Promise<Map<string, EmailEventView[]>> {
      const out = new Map<string, EmailEventView[]>(emailIds.map(id => [id, []]));
      if (!emailIds.length) return out;
      const rows = await db
        .select()
        .from(emailEvents)
        .where(inArray(emailEvents.emailId, emailIds))
        .orderBy(asc(emailEvents.id));
      for (const e of rows) out.get(e.emailId)!.push({ type: e.type, detail: e.detail, at: e.createdAt.toISOString() });
      return out;
    },

    async updateContent(userId: string, id: string, values: { subject?: string; body?: string }): Promise<boolean> {
      const rows = await db
        .update(outboundEmails)
        .set(values)
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.id, id),
            inArray(outboundEmails.status, ['draft', 'queued']),
          ),
        )
        .returning({ id: outboundEmails.id });
      return rows.length > 0;
    },

    /** Thread ids for approval: the threads of the given emails, or every thread with drafts in a campaign. */
    async draftThreads(userId: string, by: { ids?: string[]; campaignId?: string }): Promise<string[]> {
      const filter = by.ids ? inArray(outboundEmails.id, by.ids) : eq(outboundEmails.campaignId, by.campaignId!);
      const rows = await db
        .selectDistinct({ threadId: outboundEmails.threadId })
        .from(outboundEmails)
        .where(and(eq(outboundEmails.userId, userId), eq(outboundEmails.status, 'draft'), filter));
      return rows.map(r => r.threadId);
    },

    /** Drafts → queued. The first email may go now; follow-ups wait until the step before them is sent. */
    async approveThreads(userId: string, threadIds: string[], now: Date): Promise<string[]> {
      if (!threadIds.length) return [];
      const rows = await db
        .update(outboundEmails)
        .set({
          status: 'queued',
          scheduledAt: sql`case when ${outboundEmails.step} = 0 then ${now.toISOString()}::timestamptz else null end`,
        })
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.status, 'draft'),
            inArray(outboundEmails.threadId, threadIds),
          ),
        )
        .returning({ id: outboundEmails.id, step: outboundEmails.step });
      return rows.filter(r => r.step === 0).map(r => r.id);
    },

    /** Cancels the waiting emails of a thread from `fromStep` on. Returns the cancelled ids. */
    async cancelThread(userId: string, threadId: string, fromStep: number, reason: string): Promise<string[]> {
      const rows = await db
        .update(outboundEmails)
        .set({ status: 'cancelled', error: reason, scheduledAt: null })
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.threadId, threadId),
            gte(outboundEmails.step, fromStep),
            inArray(outboundEmails.status, ['draft', 'queued']),
          ),
        )
        .returning({ id: outboundEmails.id });
      return rows.map(r => r.id);
    },

    /** Cancels every waiting email to an address (after it is suppressed). */
    async cancelTo(userId: string, email: string, reason: string): Promise<string[]> {
      const rows = await db
        .update(outboundEmails)
        .set({ status: 'cancelled', error: reason, scheduledAt: null })
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.toEmail, email),
            inArray(outboundEmails.status, ['draft', 'queued']),
          ),
        )
        .returning({ id: outboundEmails.id });
      return rows.map(r => r.id);
    },

    async addEvent(userId: string, emailId: string, type: EmailEventType, detail: Record<string, unknown> = {}) {
      await db.insert(emailEvents).values({ userId, emailId, type, detail, createdAt: now() });
    },

    async addEvents(userId: string, emailIds: string[], type: EmailEventType, detail: Record<string, unknown> = {}) {
      if (!emailIds.length) return;
      const at = now();
      await db.insert(emailEvents).values(emailIds.map(emailId => ({ userId, emailId, type, detail, createdAt: at })));
    },

    /* ---------- sending ---------- */

    async usersWithDue(now: Date): Promise<string[]> {
      const rows = await db
        .selectDistinct({ userId: outboundEmails.userId })
        .from(outboundEmails)
        .where(and(eq(outboundEmails.status, 'queued'), lte(outboundEmails.scheduledAt, now)));
      return rows.map(r => r.userId);
    },

    /** A send that never finished (the process died mid-send) is marked failed: it may or may not have gone out. */
    async failStuck(before: Date): Promise<{ id: string; userId: string }[]> {
      return db
        .update(outboundEmails)
        .set({ status: 'failed', error: 'Sending was interrupted. Check your Sent folder before trying again.' })
        .where(and(eq(outboundEmails.status, 'sending'), lt(outboundEmails.updatedAt, before)))
        .returning({ id: outboundEmails.id, userId: outboundEmails.userId });
    },

    /** The next email to send for a user: follow-ups first (they are time-bound), from active campaigns only. */
    async nextDue(userId: string, now: Date): Promise<EmailRow | null> {
      const [row] = await db
        .select({ email: outboundEmails })
        .from(outboundEmails)
        .innerJoin(campaigns, eq(campaigns.id, outboundEmails.campaignId))
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.status, 'queued'),
            lte(outboundEmails.scheduledAt, now),
            eq(campaigns.status, 'active'),
          ),
        )
        .orderBy(desc(outboundEmails.step), asc(outboundEmails.scheduledAt), asc(outboundEmails.id))
        .limit(1);
      return row?.email ?? null;
    },

    async sentSince(userId: string, since: Date): Promise<number> {
      const [row] = await db
        .select({ n: count() })
        .from(outboundEmails)
        .where(and(eq(outboundEmails.userId, userId), gte(outboundEmails.sentAt, since)));
      return row?.n ?? 0;
    },

    /** When this account sent its first email, for the warm-up cap. */
    async firstSent(userId: string): Promise<Date | null> {
      const [row] = await db
        .select({ sentAt: outboundEmails.sentAt })
        .from(outboundEmails)
        .where(and(eq(outboundEmails.userId, userId), isNotNull(outboundEmails.sentAt)))
        .orderBy(asc(outboundEmails.sentAt))
        .limit(1);
      return row?.sentAt ?? null;
    },

    /** The campaigns each job is in, oldest first: its live first emails (not cancelled or failed). */
    async jobCampaigns(userId: string, jobIds: string[]): Promise<Map<string, JobCampaign[]>> {
      if (!jobIds.length) return new Map();
      const rows = await db
        .select({
          jobId: outboundEmails.jobId,
          campaignId: campaigns.id,
          campaignName: campaigns.name,
          emailId: outboundEmails.id,
          toEmail: outboundEmails.toEmail,
          status: outboundEmails.status,
        })
        .from(outboundEmails)
        .innerJoin(campaigns, eq(campaigns.id, outboundEmails.campaignId))
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.step, 0),
            inArray(outboundEmails.jobId, jobIds),
            notInArray(outboundEmails.status, DEAD),
          ),
        )
        .orderBy(asc(outboundEmails.createdAt));
      const out = new Map<string, JobCampaign[]>();
      for (const { jobId, ...r } of rows) if (jobId) out.set(jobId, [...(out.get(jobId) ?? []), r]);
      return out;
    },

    async lastSent(userId: string): Promise<{ id: string; sentAt: Date } | null> {
      const [row] = await db
        .select({ id: outboundEmails.id, sentAt: outboundEmails.sentAt })
        .from(outboundEmails)
        .where(and(eq(outboundEmails.userId, userId), isNotNull(outboundEmails.sentAt)))
        .orderBy(desc(outboundEmails.sentAt))
        .limit(1);
      return row?.sentAt ? { id: row.id, sentAt: row.sentAt } : null;
    },

    /** The thread's emails in step order (the sent ones carry the ids for In-Reply-To / References). */
    async threadSent(
      threadId: string,
    ): Promise<{ id: string; step: number; status: EmailStatus; messageId: string | null }[]> {
      return db
        .select({
          id: outboundEmails.id,
          step: outboundEmails.step,
          status: outboundEmails.status,
          messageId: outboundEmails.messageId,
        })
        .from(outboundEmails)
        .where(eq(outboundEmails.threadId, threadId))
        .orderBy(asc(outboundEmails.step));
    },

    /** Takes a queued email for sending; false when another runner took it first. */
    /** Saves one email that goes out right away (already "sending"); returns its row. */
    async insertSending(row: NewEmail): Promise<EmailRow> {
      const [saved] = await db
        .insert(outboundEmails)
        .values({ ...row, status: 'sending', attempts: 1 })
        .returning();
      return saved!;
    },

    async claim(id: string): Promise<boolean> {
      const rows = await db
        .update(outboundEmails)
        .set({ status: 'sending', attempts: sql`${outboundEmails.attempts} + 1` })
        .where(and(eq(outboundEmails.id, id), eq(outboundEmails.status, 'queued')))
        .returning({ id: outboundEmails.id });
      return rows.length > 0;
    },

    async setStatus(
      id: string,
      values: Partial<Pick<EmailRow, 'status' | 'sentAt' | 'messageId' | 'error' | 'scheduledAt' | 'attachmentName'>>,
    ): Promise<void> {
      await db.update(outboundEmails).set(values).where(eq(outboundEmails.id, id));
    },

    /** Schedules the next follow-up of a thread, if it is waiting. */
    async scheduleStep(threadId: string, step: number, at: Date): Promise<void> {
      await db
        .update(outboundEmails)
        .set({ scheduledAt: at })
        .where(
          and(
            eq(outboundEmails.threadId, threadId),
            eq(outboundEmails.step, step),
            eq(outboundEmails.status, 'queued'),
          ),
        );
    },

    /* ---------- inbox check ---------- */

    /** Users with a conversation that may still get mail: something was sent since then, by the app or as an answer. */
    async usersWithSentSince(since: Date): Promise<string[]> {
      const [emails, answers] = await Promise.all([
        db
          .selectDistinct({ userId: outboundEmails.userId })
          .from(outboundEmails)
          .where(and(inArray(outboundEmails.status, ['sent', 'replied']), gte(outboundEmails.sentAt, since))),
        db
          .selectDistinct({ userId: emailMessages.userId })
          .from(emailMessages)
          .where(and(eq(emailMessages.direction, 'out'), gte(emailMessages.at, since))),
      ]);
      return [...new Set([...emails, ...answers].map(r => r.userId))];
    },

    /**
     * What incoming mail can answer, oldest first: emails sent since then (answered ones too, a conversation goes on)
     * and the user's own answers in their threads.
     */
    async sentRefs(userId: string, since: Date): Promise<SentRef[]> {
      const [emails, answers] = await Promise.all([
        db
          .select({
            id: outboundEmails.id,
            threadId: outboundEmails.threadId,
            toEmail: outboundEmails.toEmail,
            messageId: outboundEmails.messageId,
            at: outboundEmails.sentAt,
          })
          .from(outboundEmails)
          .where(
            and(
              eq(outboundEmails.userId, userId),
              inArray(outboundEmails.status, ['sent', 'replied']),
              isNotNull(outboundEmails.messageId),
              gte(outboundEmails.sentAt, since),
            ),
          ),
        db
          .select({
            id: emailMessages.emailId,
            threadId: emailMessages.threadId,
            toEmail: emailMessages.address,
            messageId: emailMessages.messageId,
            at: emailMessages.at,
          })
          .from(emailMessages)
          .where(
            and(
              eq(emailMessages.userId, userId),
              eq(emailMessages.direction, 'out'),
              isNotNull(emailMessages.messageId),
              gte(emailMessages.at, since),
            ),
          ),
      ]);
      return [...emails, ...answers]
        .sort((a, b) => a.at!.getTime() - b.at!.getTime())
        .map(({ at: _at, ...r }) => ({ ...r, messageId: r.messageId! }));
    },

    /** Who answered since then, by the reply events: their mails are looked up once when their text was not kept. */
    async repliedFrom(userId: string, since: Date): Promise<string[]> {
      const rows = await db
        .select({ detail: emailEvents.detail })
        .from(emailEvents)
        .where(and(eq(emailEvents.userId, userId), eq(emailEvents.type, 'replied'), gte(emailEvents.createdAt, since)));
      return [...new Set(rows.flatMap(r => (typeof r.detail.from === 'string' ? [r.detail.from] : [])))];
    },

    /** Marks every sent email of a thread replied or bounced (the answer may quote any of them). */
    async closeThread(threadId: string, status: 'replied' | 'bounced'): Promise<string[]> {
      const rows = await db
        .update(outboundEmails)
        .set({ status })
        .where(and(eq(outboundEmails.threadId, threadId), eq(outboundEmails.status, 'sent')))
        .returning({ id: outboundEmails.id });
      return rows.map(r => r.id);
    },

    /* ---------- suppression ---------- */

    async suppress(userId: string, email: string, reason: SuppressionReason): Promise<void> {
      await db.insert(suppressions).values({ userId, email, reason }).onConflictDoNothing();
    },

    async unsuppress(userId: string, email: string): Promise<boolean> {
      const rows = await db
        .delete(suppressions)
        .where(and(eq(suppressions.userId, userId), eq(suppressions.email, email)))
        .returning({ email: suppressions.email });
      return rows.length > 0;
    },

    async suppressions(userId: string): Promise<SuppressionView[]> {
      const rows = await db
        .select()
        .from(suppressions)
        .where(eq(suppressions.userId, userId))
        .orderBy(desc(suppressions.createdAt));
      return rows.map(r => ({ email: r.email, reason: r.reason, createdAt: r.createdAt.toISOString() }));
    },

    /* ---------- dashboard ---------- */

    async eventsSince(userId: string, types: EmailEventType[], since: Date): Promise<Map<EmailEventType, number>> {
      const rows = await db
        .select({ type: emailEvents.type, n: count() })
        .from(emailEvents)
        .where(and(eq(emailEvents.userId, userId), inArray(emailEvents.type, types), gte(emailEvents.createdAt, since)))
        .groupBy(emailEvents.type);
      return new Map(rows.map(r => [r.type, r.n]));
    },

    /** Per status: every email, and first emails only (one per thread). */
    async statusCounts(userId: string): Promise<Map<EmailStatus, { all: number; first: number }>> {
      const rows = await db
        .select({
          status: outboundEmails.status,
          all: count(),
          first: sql<number>`count(*) filter (where ${outboundEmails.step} = 0)`.mapWith(Number),
        })
        .from(outboundEmails)
        .where(eq(outboundEmails.userId, userId))
        .groupBy(outboundEmails.status);
      return new Map(rows.map(r => [r.status, { all: r.all, first: r.first }]));
    },

    /** Per campaign: first emails drafted, sent (or answered), replied and bounced. */
    async funnel(userId: string) {
      return db
        .select({
          id: campaigns.id,
          name: campaigns.name,
          drafted: sql<number>`count(${outboundEmails.id}) filter (where ${outboundEmails.step} = 0)`.mapWith(Number),
          sent: sql<number>`count(${outboundEmails.id}) filter (where ${outboundEmails.step} = 0 and ${outboundEmails.status} in ('sent', 'replied', 'bounced'))`.mapWith(
            Number,
          ),
          replied:
            sql<number>`count(${outboundEmails.id}) filter (where ${outboundEmails.step} = 0 and ${outboundEmails.status} = 'replied')`.mapWith(
              Number,
            ),
          bounced:
            sql<number>`count(${outboundEmails.id}) filter (where ${outboundEmails.step} = 0 and ${outboundEmails.status} = 'bounced')`.mapWith(
              Number,
            ),
        })
        .from(campaigns)
        .leftJoin(outboundEmails, eq(outboundEmails.campaignId, campaigns.id))
        .where(eq(campaigns.userId, userId))
        .groupBy(campaigns.id, campaigns.name, campaigns.createdAt)
        .orderBy(desc(campaigns.createdAt));
    },
  };
}
