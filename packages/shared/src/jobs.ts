import { z } from 'zod';
import { WORK_MODES, type WorkMode } from '@shared/enums';

/* ---------- enums ---------- */

export const JOB_SOURCES = [
  'greenhouse',
  'lever',
  'ashby',
  'workday',
  'workable',
  'pinpoint',
  'recruitee',
  'smartrecruiters',
  'teamtailor',
  'remotive',
  'remoteok',
  'jobicy',
  'himalayas',
  'arbeitnow',
  'weworkremotely',
  'hackernews',
  'getonbrd',
  'mycareersfuture',
  'adzuna',
  'careerjet',
  'themuse',
  'jooble',
  'devitjobs',
  'findwork',
  'linkedin',
  'naukri',
  'wellfound',
  'careers',
  'builtin',
  'jobbank',
  'jobberman',
  'brightermonday',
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
  companyId: string;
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

export type JobDetail = JobView & {
  description: string;
  /** the user blocked this company: its jobs are left out of the lists */
  companyBlocked: boolean;
  /** drafts and approved emails that still wait to go to this company */
  companyWaiting: number;
};

/** Cursor pagination: pass `nextCursor` back as `cursor` to get the next page; null means the end. */
export type JobListResponse = { jobs: JobView[]; nextCursor: string | null; total: number };

/** A company whose jobs the user does not want to see. */
export type BlockedCompany = { id: string; name: string; blockedAt: string };

export const blockCompanySchema = z.object({
  /** also cancel the drafts and approved emails that still wait to go to this company */
  cancelEmails: z.boolean().default(false),
});

/** A company job board the refresh scans (seeded or added by a user). */
export type BoardView = {
  type:
    | 'greenhouse'
    | 'lever'
    | 'ashby'
    | 'workday'
    | 'workable'
    | 'pinpoint'
    | 'recruitee'
    | 'smartrecruiters'
    | 'teamtailor';
  slug: string;
  company: string;
  seeded: boolean;
};

export type SourceRunStat = { source: JobSource; fetched: number; kept: number; ms: number; error?: string };

/** Sources read by the optional scraper worker (they need SCRAPER_URL). */
export const SCRAPER_SOURCES = [
  'linkedin',
  'naukri',
  'wellfound',
  'careers',
  'builtin',
  'jobbank',
  'jobberman',
  'brightermonday',
] as const;
export type ScraperSource = (typeof SCRAPER_SOURCES)[number];

/** Sources that are no longer fetched; kept in JOB_SOURCES only so jobs stored from them still load. */
const RETIRED_SOURCES = ['careerjet', 'themuse', 'devitjobs'] as const;
type NotFetched = 'manual' | (typeof RETIRED_SOURCES)[number];

/** Sources a refresh fetches from ('manual' is pasted jobs, not a source to fetch). */
export const FETCH_SOURCES = JOB_SOURCES.filter(
  (s): s is Exclude<JobSource, NotFetched> => s !== 'manual' && !(RETIRED_SOURCES as readonly string[]).includes(s),
) as [Exclude<JobSource, NotFetched>, ...Exclude<JobSource, NotFetched>[]];
export type FetchSource = (typeof FETCH_SOURCES)[number];

/** One job source on the sources screen: whether it is on, whether it can run, and how its last run went. */
export type JobSourceStatus = {
  source: FetchSource;
  /** the user has not turned it off */
  enabled: boolean;
  /** it can run: its API key is set, it covers the user's country (or they want remote work), or (company boards) there are boards to read */
  ready: boolean;
  /** what it needs to be ready, when it is not */
  needs: 'key' | 'boards' | 'country' | 'scraper' | null;
  /** it does not cover the user's country, so only its remote jobs are fetched */
  remoteOnly: boolean;
  /** it fetches with Scrapy: the worker reads its pages, and Scrapy runs there */
  scrapy: boolean;
  /** the most recent refresh that ran it; null if no refresh has run it yet */
  last: (SourceRunStat & { at: string }) | null;
};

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

/* ---------- company website scan ---------- */

/** One company website in the background scan. `waiting`: not read yet in the current scan. */
export type SiteCheck = {
  /** stable id of the company */
  id: string;
  name: string;
  url: string;
  status: 'waiting' | 'ok' | 'failed';
  /** openings found that suit the user (of the last time it was read) */
  jobs: number;
  /** why it failed, in plain words */
  error: string | null;
  checkedAt: string | null;
};

/**
 * The scan of every company website, one at a time in the background.
 * never: not run yet · running · paused: cut short, continues by itself · done
 */
export type SiteScanStatus = {
  state: 'never' | 'running' | 'paused' | 'done';
  total: number;
  /** sites read so far (ok and failed) */
  done: number;
  failed: number;
  /** jobs new to the app that this scan found */
  added: number;
  /** the site being read now */
  current: string | null;
  startedAt: string | null;
  /** when the last complete scan ended */
  finishedAt: string | null;
};

/** One event of the scan's live stream: where it stands, and the site that was just read. */
export type SiteScanEvent = { status: SiteScanStatus; site: SiteCheck | null };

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

/** Turn job sources off (or back on). The full list of sources that are off. */
export const jobSourcesSchema = z.object({ disabled: z.array(z.enum(FETCH_SOURCES)).max(FETCH_SOURCES.length) });
export type JobSourcesInput = z.infer<typeof jobSourcesSchema>;

/* ---------- resume match (AI) ---------- */

export const resumeMatchSchema = z.object({ resumeId: z.uuid() });

/** What one resume is missing for one job, so the user can tailor it. */
export type ResumeMatch = {
  resumeId: string;
  /** 0–100: how well this resume, as written, covers the posting */
  score: number;
  summary: string;
  /** what the posting asks for that the resume covers well */
  strengths: string[];
  /** what to add or change, most important first */
  gaps: { item: string; why: string; fix: string; importance: 'high' | 'medium' | 'low' }[];
  /** posting keywords the resume never mentions (ATS filters look for them) */
  missingKeywords: string[];
  /** when this result was made (the last successful check is kept) */
  checkedAt: string;
};
