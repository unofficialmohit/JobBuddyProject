import { z } from 'zod';
import { WORK_MODES, type WorkMode } from '@shared/enums';

/* ---------- enums ---------- */

export const JOB_SOURCES = [
  'greenhouse',
  'lever',
  'ashby',
  'workday',
  'remotive',
  'remoteok',
  'jobicy',
  'himalayas',
  'arbeitnow',
  'weworkremotely',
  'hackernews',
  'adzuna',
  'careerjet',
  'manual',
] as const;
export type JobSource = (typeof JOB_SOURCES)[number];

/** Qualified ≥ 70 · Review 45–69 · Rejected < 45 */
export const MATCH_BUCKETS = ['qualified', 'review', 'rejected'] as const;
export type MatchBucket = (typeof MATCH_BUCKETS)[number];

export const MATCH_STATUSES = ['new', 'shortlisted', 'dismissed'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

/* ---------- what the API returns ---------- */

/** AI fit bands on the 1–5 score: apply from 4.0, consider from 3.0, skip below. */
export const AI_FIT_DECISIONS = ['apply', 'consider', 'skip'] as const;
export type AiFitDecision = (typeof AI_FIT_DECISIONS)[number];
export const aiFitDecision = (score: number): AiFitDecision =>
  score >= 4 ? 'apply' : score >= 3 ? 'consider' : 'skip';

export type AiFit = { score: number; reason: string; decision: AiFitDecision };

export type MatchReason = {
  /** which part of the score this explains */
  factor: 'title' | 'skills' | 'experience' | 'location' | 'salary' | 'freshness' | 'penalty';
  /** points earned for this factor (negative for penalties) */
  points: number;
  max: number;
  text: string;
};

export type JobView = {
  id: string;
  source: JobSource;
  company: string;
  title: string;
  location: string | null;
  workMode: WorkMode | null;
  salary: { min: number | null; max: number | null; currency: string | null; period: 'month' | 'year' | null } | null;
  url: string;
  postedAt: string | null;
  match: {
    score: number;
    bucket: MatchBucket;
    reasons: MatchReason[];
    status: MatchStatus;
    matchedSkills: string[];
    missingSkills: string[];
    /** optional AI fit score (1–5), filled on request */
    ai: AiFit | null;
  };
};

export type JobDetail = JobView & { description: string };

/** Cursor pagination: pass `nextCursor` back as `cursor` to get the next page; null means the end. */
export type JobListResponse = { jobs: JobView[]; nextCursor: string | null; total: number };

/** A company job board the refresh scans (seeded or added by a user). */
export type BoardView = {
  type: 'greenhouse' | 'lever' | 'ashby' | 'workday';
  slug: string;
  company: string;
  seeded: boolean;
};

export type SourceRunStat = { source: JobSource; fetched: number; kept: number; ms: number; error?: string };

export type RefreshResult = {
  startedAt: string;
  finishedAt: string;
  stats: SourceRunStat[];
  /** jobs new to the database in this run */
  added: number;
  /** matches (re)scored for this user */
  scored: number;
  buckets: Record<MatchBucket, number>;
};

/* ---------- requests ---------- */

const csv = <T extends z.ZodType>(item: T) =>
  z.preprocess(v => (typeof v === 'string' ? v.split(',').filter(Boolean) : v), z.array(item).optional());

export const jobListQuerySchema = z.object({
  bucket: csv(z.enum(MATCH_BUCKETS)),
  status: csv(z.enum(MATCH_STATUSES)),
  mode: csv(z.enum(WORK_MODES)),
  q: z.string().trim().max(100).optional(),
  city: z.string().trim().max(80).optional(),
  sort: z.enum(['score', 'recent']).default('score'),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export type JobListQuery = z.output<typeof jobListQuerySchema>;

export const matchActionSchema = z.object({ action: z.enum(['shortlist', 'dismiss', 'undo']) });
export type MatchAction = z.output<typeof matchActionSchema>['action'];

/** The `url` of a job added from pasted text: it has no page to link to. */
export const PASTED_JOB_URL = 'https://jobbuddy.invalid/pasted';

export const importJobSchema = z
  .object({
    url: z.url().max(2000).optional(),
    /** pasted job text, used when there is no link or the page can't be read */
    text: z.string().trim().min(40).max(50_000).optional(),
    company: z.string().trim().min(1).max(200).optional(),
    title: z.string().trim().min(1).max(300).optional(),
  })
  .refine(v => v.url || v.text, { message: 'Paste a job link or the job text', path: ['url'] });
export type ImportJobInput = z.output<typeof importJobSchema>;

export const addBoardSchema = z.object({
  /** a careers page on Greenhouse, Lever, Ashby or Workday */
  url: z.url().max(2000),
  company: z.string().trim().min(1).max(200).optional(),
});
export type AddBoardInput = z.output<typeof addBoardSchema>;
