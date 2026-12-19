import {
  CONFIDENCES,
  CONTACT_SOURCES,
  DISCOVERY_STEPS,
  JOB_SOURCES,
  MATCH_BUCKETS,
  MATCH_STATUSES,
  WORK_MODES,
  type Confidence,
  type ContactSource,
  type DiscoveryStepName,
  type JobSource,
  type MatchBucket,
  type MatchReason,
  type MatchStatus,
  type RefreshResult,
  type SmtpPreset,
} from '@jobbuddy/shared';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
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
    fileName: text().notNull(),
    mimeType: text().notNull().default('application/pdf'),
    sizeBytes: integer().notNull(),
    contentBase64: text().notNull(), // PDF bytes (resumes are small; keeps everything in one DB)
    text: text().notNull().default(''), // extracted text for matching
    publicLink: text(),
    isPrimary: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  t => [index().on(t.userId)],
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
    /** optional AI rubric score (1–5), filled in Phase 4 */
    aiScore: integer(),
    aiReason: text(),
    status: text().$type<MatchStatus>().notNull().default('new'),
    /** status before the last shortlist/dismiss, so "undo" can restore it */
    previousStatus: text().$type<MatchStatus>(),
    statusChangedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  t => [
    primaryKey({ columns: [t.userId, t.jobId] }),
    index().on(t.userId, t.bucket, t.score),
    index().on(t.jobId), // FK index: fast cascades when jobs are deleted
    check('job_matches_bucket_check', sql`${t.bucket} in ${oneOf(MATCH_BUCKETS)}`),
    check('job_matches_status_check', sql`${t.status} in ${oneOf(MATCH_STATUSES)}`),
    check('job_matches_score_check', sql`${t.score} between 0 and 100`),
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
