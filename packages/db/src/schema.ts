import {
  CAMPAIGN_STATUSES,
  CONFIDENCES,
  CONTACT_SOURCES,
  DISCOVERY_STEPS,
  EMAIL_EVENT_TYPES,
  EMAIL_STATUSES,
  JOB_SOURCES,
  MATCH_BUCKETS,
  MATCH_STATUSES,
  MAX_FOLLOW_UPS,
  SUPPRESSION_REASONS,
  TEMPLATE_KINDS,
  WORK_MODES,
  type CampaignStatus,
  type Confidence,
  type ContactSource,
  type DiscoveryStepName,
  type EmailEventType,
  type EmailStatus,
  type JobSource,
  type ResumeMatch,
  type MatchBucket,
  type MatchReason,
  type MatchStatus,
  type RefreshResult,
  type ResumeNotes,
  type SmtpPreset,
  type SuppressionReason,
  type TemplateKind,
} from '@jobbuddy/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { uuidv7 } from '@db/uuid';

const id = () => uuid().primaryKey().defaultRandom();
/** time-ordered id for high-volume tables (index-friendly inserts) */
const id7 = () =>
  uuid()
    .primaryKey()
    .$defaultFn(() => uuidv7());
/** SQL list for a check constraint: ('a', 'b') */
const oneOf = (values: readonly string[]) => sql.raw(`(${values.map(v => `'${v}'`).join(', ')})`);
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const userRef = () =>
  uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

/*
 * Every table has Row Level Security ON with no policies. Supabase exposes the public schema through its
 * Data API; with RLS on and no policies, the API roles (anon, authenticated) can read nothing.
 * The backend connects directly as the table owner, which RLS does not restrict.
 */

/* ---------- auth ---------- */

export const users = pgTable('users', {
  id: id(),
  email: text().notNull().unique(),
  passwordHash: text().notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}).enableRLS();

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: id(),
    userId: userRef(),
    tokenHash: text().notNull().unique(), // sha256 of the token; the token itself is never stored
    familyId: uuid().notNull(), // all rotations of one login share a family (reuse detection)
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
  },
  t => [index().on(t.userId), index().on(t.familyId)],
).enableRLS();

/* ---------- profile ---------- */

export const profiles = pgTable('profiles', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  phone: text(),
  links: jsonb().$type<{ linkedin?: string; github?: string; portfolio?: string }>().notNull().default({}),
  designations: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  skills: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  experienceMonths: integer().notNull().default(0),
  country: text().notNull().default('in'),
  cities: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  workModes: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  salaryMin: integer(),
  salaryMax: integer(),
  salaryCurrency: text().notNull().default('INR'),
  salaryPeriod: text().notNull().default('year'),
  jobTypes: text()
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  noticeDays: integer(),
  relocate: boolean().notNull().default(false),
  updatedAt: updatedAt(),
}).enableRLS();

export const resumes = pgTable(
  'resumes',
  {
    id: id(),
    userId: userRef(),
    /** the label shown in pickers, e.g. "Frontend resume" */
    name: text().notNull().default(''),
    fileName: text().notNull(),
    mimeType: text().notNull().default('application/pdf'),
    sizeBytes: integer().notNull(),
    contentBase64: text().notNull(), // PDF bytes (resumes are small; keeps everything in one DB)
    text: text().notNull().default(''), // extracted text for matching
    publicLink: text(),
    /** the default resume: used by campaigns with no resume of their own. One per user at most. */
    isPrimary: boolean().notNull().default(false),
    /** set for a resume made for one job only (one per job): it is not in the user's list of resumes */
    jobId: uuid().references(() => jobs.id, { onDelete: 'cascade' }),
    /** what the AI changed, when it wrote this resume */
    notes: jsonb().$type<ResumeNotes>(),
    createdAt: createdAt(),
  },
  t => [
    index().on(t.userId),
    index().on(t.jobId), // FK index
    uniqueIndex('resumes_one_default')
      .on(t.userId)
      .where(sql`${t.isPrimary}`),
    uniqueIndex('resumes_one_per_job')
      .on(t.userId, t.jobId)
      .where(sql`${t.jobId} is not null`),
    check('resumes_default_check', sql`not (${t.isPrimary} and ${t.jobId} is not null)`),
  ],
).enableRLS();

/* ---------- settings ---------- */

export type StoredSmtp = {
  preset: SmtpPreset;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  passEnc: string; // "v1:<iv>:<tag>:<ciphertext>"
  fromName: string;
  replyTo?: string;
  imapHost: string;
  imapPort: number;
};

/**
 * Where the reply/bounce check stopped reading the inbox. `repliesKept` is set once the text of earlier replies was
 * read too: app versions that did not keep replies save the state without it.
 */
export type StoredImapState = { uidValidity: string; lastUid: number; repliesKept?: boolean };

/** provider → field → encrypted value (user overrides of .env keys) */
export type StoredProviderKeys = Record<string, Record<string, string>>;

export const userSettings = pgTable('user_settings', {
  userId: uuid()
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  aiEnabled: boolean(), // null = not decided yet, false = skipped
  aiProvider: text(),
  aiModel: text(),
  aiKeyEnc: text(),
  smtp: jsonb().$type<StoredSmtp>(),
  sendingRules: jsonb().$type<Record<string, unknown>>(),
  providerKeysEnc: jsonb().$type<StoredProviderKeys>().notNull().default({}),
  imapState: jsonb().$type<StoredImapState>(),
  /** job sources the user turned off; refreshes skip them */
  disabledSources: text().array().notNull().default([]),
  /** email finders (contact discovery steps) the user turned off */
  disabledFinders: text().array().notNull().default([]),
  /** leave jobs the user already sent an email for out of the job lists */
  hideEmailedJobs: boolean().notNull().default(false),
  updatedAt: updatedAt(),
}).enableRLS();

/* ---------- jobs ---------- */

export const companies = pgTable(
  'companies',
  {
    id: id7(),
    /** normalized name, used to link jobs from different sources to one company */
    key: text().notNull().unique(),
    name: text().notNull(),
    domain: text(),
    /** public job board, when known (greenhouse | lever | ashby | workday) */
    atsType: text(),
    atsSlug: text(),
    careersUrl: text(),
    createdAt: createdAt(),
  },
  t => [index().on(t.atsType)],
).enableRLS();

/** Companies whose jobs a user does not want to see. */
export const blockedCompanies = pgTable(
  'blocked_companies',
  {
    userId: userRef(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.companyId] }),
    index().on(t.companyId), // FK index
  ],
).enableRLS();

export const jobs = pgTable(
  'jobs',
  {
    id: id7(),
    source: text().$type<JobSource>().notNull(),
    externalId: text().notNull(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    location: text(),
    workMode: text().$type<'remote' | 'hybrid' | 'office'>(),
    salaryMin: integer(),
    salaryMax: integer(),
    salaryCurrency: text(),
    salaryPeriod: text().$type<'month' | 'year'>(),
    description: text().notNull().default(''),
    url: text().notNull(),
    postedAt: timestamp({ withTimezone: true }),
    /** company + title + location fingerprint: the same opening seen on two sources is stored once */
    hash: text().notNull().unique(),
    fetchedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    /** when the company was last seen to post this opening again, as a new listing */
    repostedAt: timestamp({ withTimezone: true }),
    archived: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  t => [
    uniqueIndex().on(t.source, t.externalId),
    index().on(t.companyId),
    index().on(t.archived, t.postedAt),
    check('jobs_source_check', sql`${t.source} in ${oneOf(JOB_SOURCES)}`),
    check('jobs_work_mode_check', sql`${t.workMode} is null or ${t.workMode} in ${oneOf(WORK_MODES)}`),
    check('jobs_salary_period_check', sql`${t.salaryPeriod} is null or ${t.salaryPeriod} in ('month', 'year')`),
  ],
).enableRLS();

export const jobMatches = pgTable(
  'job_matches',
  {
    userId: userRef(),
    jobId: uuid()
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    score: integer().notNull(),
    bucket: text().$type<MatchBucket>().notNull(),
    reasons: jsonb().$type<MatchReason[]>().notNull().default([]),
    matchedSkills: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    missingSkills: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** optional AI fit score, 1.0–5.0 in steps of 0.1 */
    aiScore: numeric({ precision: 2, scale: 1, mode: 'number' }),
    aiReason: text(),
    aiScoredAt: timestamp({ withTimezone: true }),
    status: text().$type<MatchStatus>().notNull().default('new'),
    /** status before the last shortlist/dismiss, so "undo" can restore it */
    previousStatus: text().$type<MatchStatus>(),
    statusChangedAt: timestamp({ withTimezone: true }),
    /** the resume to send for this job; null: the campaign's, else the default one */
    resumeId: uuid().references(() => resumes.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.jobId] }),
    index().on(t.userId, t.bucket, t.score),
    index().on(t.jobId), // FK index: fast cascades when jobs are deleted
    index().on(t.resumeId), // FK index
    check('job_matches_bucket_check', sql`${t.bucket} in ${oneOf(MATCH_BUCKETS)}`),
    check('job_matches_status_check', sql`${t.status} in ${oneOf(MATCH_STATUSES)}`),
    check('job_matches_score_check', sql`${t.score} between 0 and 100`),
    check('job_matches_ai_score_check', sql`${t.aiScore} is null or ${t.aiScore} between 1 and 5`),
  ],
).enableRLS();

/** The last successful AI resume match per job and resume: what the resume is missing for that posting. */
export const resumeMatches = pgTable(
  'resume_matches',
  {
    userId: userRef(),
    jobId: uuid()
      .notNull()
      .references(() => jobs.id, { onDelete: 'cascade' }),
    resumeId: uuid()
      .notNull()
      .references(() => resumes.id, { onDelete: 'cascade' }),
    result: jsonb().$type<Omit<ResumeMatch, 'resumeId' | 'checkedAt'>>().notNull(),
    checkedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.jobId, t.resumeId] }),
    index().on(t.jobId), // FK indexes
    index().on(t.resumeId),
  ],
).enableRLS();

/** Background jobs take a lock row so only one runner (laptop, server or phone) does the work. */
export const schedulerLocks = pgTable('scheduler_locks', {
  name: text().primaryKey(),
  holder: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
}).enableRLS();

export const refreshRuns = pgTable(
  'refresh_runs',
  {
    id: id7(),
    userId: userRef(),
    trigger: text().$type<'manual' | 'schedule'>().notNull(),
    result: jsonb().$type<RefreshResult>().notNull(),
    createdAt: createdAt(),
  },
  t => [
    index().on(t.userId, t.createdAt),
    check('refresh_runs_trigger_check', sql`${t.trigger} in ('manual', 'schedule')`),
  ],
).enableRLS();

/**
 * The user's latest scan of every company website (one row, reused). It is unfinished while `finishedAt` is empty
 * or older than `startedAt`; `finishedAt` keeps the time of the last complete scan meanwhile.
 */
export const siteScans = pgTable('site_scans', {
  userId: userRef().primaryKey(),
  startedAt: timestamp({ withTimezone: true }).notNull(),
  finishedAt: timestamp({ withTimezone: true }),
  total: integer().notNull(),
  /** jobs new to the database in this scan */
  added: integer().notNull().default(0),
}).enableRLS();

/** How the latest read of each company website went. Read in the current scan when newer than its start. */
export const siteChecks = pgTable(
  'site_checks',
  {
    userId: userRef(),
    /** normalized company name (see companies.key) */
    site: text().notNull(),
    status: text().$type<'ok' | 'failed'>().notNull(),
    jobs: integer().notNull(),
    error: text(),
    checkedAt: timestamp({ withTimezone: true }).notNull(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.site] }),
    check('site_checks_status_check', sql`${t.status} in ('ok', 'failed')`),
  ],
).enableRLS();

/* ---------- contacts ---------- */

/** People and inboxes to email about a company's jobs. Private to the user who found or added them. */
export const contacts = pgTable(
  'contacts',
  {
    id: id7(),
    userId: userRef(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    name: text(),
    role: text(),
    /** lowercased */
    email: text().notNull(),
    source: text().$type<ContactSource>().notNull(),
    confidence: text().$type<Confidence>().notNull(),
    verified: boolean().notNull().default(false),
    sourceUrl: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  t => [
    uniqueIndex().on(t.userId, t.email),
    index().on(t.userId, t.companyId),
    index().on(t.companyId), // FK index
    check('contacts_source_check', sql`${t.source} in ${oneOf(CONTACT_SOURCES)}`),
    check('contacts_confidence_check', sql`${t.confidence} in ${oneOf(CONFIDENCES)}`),
  ],
).enableRLS();

/** When each discovery step last ran for a user + company, so paid lookups are not repeated within 30 days. */
export const contactLookups = pgTable(
  'contact_lookups',
  {
    userId: userRef(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    step: text().$type<DiscoveryStepName>().notNull(),
    found: integer().notNull().default(0),
    checkedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.companyId, t.step] }),
    index().on(t.companyId), // FK index
    check('contact_lookups_step_check', sql`${t.step} in ${oneOf(DISCOVERY_STEPS)}`),
  ],
).enableRLS();

/* ---------- outreach ---------- */

export const templates = pgTable(
  'templates',
  {
    id: id(),
    userId: userRef(),
    name: text().notNull(),
    kind: text().$type<TemplateKind>().notNull(),
    subject: text().notNull().default(''),
    body: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  t => [index().on(t.userId), check('templates_kind_check', sql`${t.kind} in ${oneOf(TEMPLATE_KINDS)}`)],
).enableRLS();

export const campaigns = pgTable(
  'campaigns',
  {
    id: id(),
    userId: userRef(),
    name: text().notNull(),
    status: text().$type<CampaignStatus>().notNull().default('active'),
    /** a template in use cannot be deleted */
    templateId: uuid()
      .notNull()
      .references(() => templates.id, { onDelete: 'restrict' }),
    followUpTemplateIds: uuid()
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    attachResume: boolean().notNull().default(true),
    /** null (or a deleted resume) falls back to the default resume */
    resumeId: uuid().references(() => resumes.id, { onDelete: 'set null' }),
    useAi: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  t => [
    index().on(t.userId),
    index().on(t.templateId), // FK index
    index().on(t.resumeId), // FK index
    check('campaigns_status_check', sql`${t.status} in ${oneOf(CAMPAIGN_STATUSES)}`),
    check(
      'campaigns_follow_ups_check',
      sql`cardinality(${t.followUpTemplateIds}) <= ${sql.raw(String(MAX_FOLLOW_UPS))}`,
    ),
  ],
).enableRLS();

/**
 * Every message, drafts included. A thread is the first email (step 0, thread_id = its own id) plus its follow-ups.
 * The recipient and company are copied in, so the "never twice" rules hold even after a contact is deleted.
 */
export const outboundEmails = pgTable(
  'outbound_emails',
  {
    id: id7(),
    userId: userRef(),
    /** null for an email sent straight from a job, outside any campaign */
    campaignId: uuid().references(() => campaigns.id, { onDelete: 'cascade' }),
    threadId: uuid().notNull(),
    step: integer().notNull().default(0),
    contactId: uuid().references(() => contacts.id, { onDelete: 'set null' }),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    jobId: uuid().references(() => jobs.id, { onDelete: 'set null' }),
    /** lowercased */
    toEmail: text().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    status: text().$type<EmailStatus>().notNull().default('draft'),
    /** when a queued email may go out; null for a follow-up until the step before it is sent */
    scheduledAt: timestamp({ withTimezone: true }),
    sentAt: timestamp({ withTimezone: true }),
    /** our Message-ID header, matched against In-Reply-To / References of incoming mail */
    messageId: text(),
    error: text(),
    attempts: integer().notNull().default(0),
    /** the resume file attached when it was sent (copied, so it survives the resume being deleted) */
    attachmentName: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  t => [
    uniqueIndex().on(t.threadId, t.step),
    // an address may be emailed again (the app warns first); this index finds earlier emails to it
    index('outbound_emails_to').on(t.userId, t.toEmail),
    // the sender's pick: only queued rows are indexed
    index('outbound_emails_due')
      .on(t.scheduledAt)
      .where(sql`${t.status} = 'queued'`),
    index().on(t.userId, t.status),
    index().on(t.userId, t.companyId, t.createdAt),
    index().on(t.userId, t.sentAt),
    index().on(t.messageId),
    index().on(t.campaignId), // FK indexes
    index().on(t.contactId),
    index().on(t.companyId),
    index().on(t.jobId),
    check('outbound_emails_status_check', sql`${t.status} in ${oneOf(EMAIL_STATUSES)}`),
    check('outbound_emails_step_check', sql`${t.step} between 0 and ${sql.raw(String(MAX_FOLLOW_UPS))}`),
    check('outbound_emails_attempts_check', sql`${t.attempts} >= 0`),
  ],
).enableRLS();

export const emailEvents = pgTable(
  'email_events',
  {
    id: id7(),
    emailId: uuid()
      .notNull()
      .references(() => outboundEmails.id, { onDelete: 'cascade' }),
    userId: userRef(),
    type: text().$type<EmailEventType>().notNull(),
    detail: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  t => [
    index().on(t.emailId),
    index().on(t.userId, t.type, t.createdAt),
    check('email_events_type_check', sql`${t.type} in ${oneOf(EMAIL_EVENT_TYPES)}`),
  ],
).enableRLS();

/**
 * The rest of a conversation: replies that came in, and the answers the user wrote to them. The emails of the thread
 * itself (first email and follow-ups) are in outbound_emails.
 */
export const emailMessages = pgTable(
  'email_messages',
  {
    id: id7(),
    userId: userRef(),
    /** the sent email it belongs to */
    emailId: uuid()
      .notNull()
      .references(() => outboundEmails.id, { onDelete: 'cascade' }),
    threadId: uuid().notNull(),
    direction: text().$type<'in' | 'out'>().notNull(),
    /** who wrote it (in) or who it went to (out), lowercased */
    address: text().notNull(),
    name: text(),
    /** where the sender asked for answers to go, when that is another address */
    replyTo: text(),
    subject: text().notNull(),
    body: text().notNull(),
    /** Message-ID header with its angle brackets: an incoming mail is stored once, and answers refer to it */
    messageId: text(),
    /** an automatic answer such as an out-of-office note: it does not count as a reply */
    auto: boolean().notNull().default(false),
    /** file names only */
    attachments: text().array().notNull().default([]),
    /** when it was received or sent */
    at: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  t => [
    uniqueIndex().on(t.userId, t.messageId),
    index().on(t.userId, t.threadId, t.at),
    index().on(t.emailId), // FK index
    check('email_messages_direction_check', sql`${t.direction} in ('in', 'out')`),
  ],
).enableRLS();

/** Addresses never to email again: bounced, opted out by replying "no", or added by the user. */
export const suppressions = pgTable(
  'suppressions',
  {
    userId: userRef(),
    /** lowercased */
    email: text().notNull(),
    reason: text().$type<SuppressionReason>().notNull(),
    createdAt: createdAt(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.email] }),
    check('suppressions_reason_check', sql`${t.reason} in ${oneOf(SUPPRESSION_REASONS)}`),
  ],
).enableRLS();
