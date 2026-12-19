import { randomUUID } from 'node:crypto';
import type { Db } from '@jobbuddy/db';
import {
  MATCH_BUCKETS,
  type AddBoardInput,
  type BoardView,
  type ImportJobInput,
  type JobDetail,
  type JobListQuery,
  type JobListResponse,
  type JobSource,
  type JobView,
  type MatchAction,
  type MatchBucket,
  type Profile,
  type RefreshResult,
  type SourceRunStat,
  aiFitDecision,
  type AiFit,
} from '@jobbuddy/shared';
import { AppError } from '@core/errors';
import { fitPrompt, scoreFit } from '@core/modules/ai/fit';
import { parseAtsUrl } from '@core/modules/jobs/ats-url';
import { canonicalJobHash, dedupeBatch } from '@core/modules/jobs/dedupe';
import type { Http } from '@core/modules/jobs/http';
import { importJob, nameFromSlug } from '@core/modules/jobs/import';
import { createJobsRepository, type JobRow, type ListedRow } from '@core/modules/jobs/repository';
import { SEED_BOARDS } from '@core/modules/jobs/seed-boards';
import { JOB_SOURCE_ADAPTERS } from '@core/modules/jobs/sources';
import { ashby, greenhouse, lever, workday } from '@core/modules/jobs/sources/ats';
import type { Board, NormalizedJob, SourceContext } from '@core/modules/jobs/types';
import { canonicalSkills, isRelevant, scoreJob, type MatchResult } from '@core/modules/matching/score';
import type { ResumeService } from '@core/modules/profile/resume';
import type { createProfileService } from '@core/modules/profile/service';
import type { createSettingsService } from '@core/modules/settings/service';

const REFRESH_LOCK_MS = 15 * 60_000;
const SCORE_BATCH = 200;

type Deps = {
  http: Http;
  profile: ReturnType<typeof createProfileService>;
  settings: Pick<ReturnType<typeof createSettingsService>, 'resolveProviderKeys' | 'getAiCredentials'>;
  resume: Pick<ResumeService, 'file'>;
  log: (msg: string) => void;
  now?: () => Date;
};

const toView = ({ job, match }: ListedRow): JobView => ({
  id: job.id,
  source: job.source,
  company: job.company,
  title: job.title,
  location: job.location,
  workMode: job.workMode,
  salary:
    job.salaryMin == null && job.salaryMax == null
      ? null
      : { min: job.salaryMin, max: job.salaryMax, currency: job.salaryCurrency, period: job.salaryPeriod },
  url: job.url,
  postedAt: job.postedAt?.toISOString() ?? null,
  match: {
    score: match.score,
    bucket: match.bucket,
    reasons: match.reasons,
    status: match.status,
    matchedSkills: match.matchedSkills,
    missingSkills: match.missingSkills,
    ai:
      match.aiScore != null && match.aiReason
        ? { score: match.aiScore, reason: match.aiReason, decision: aiFitDecision(match.aiScore) }
        : null,
  },
});

const boardKey = (b: Pick<Board, 'type' | 'slug'>) => `${b.type}:${b.slug.toLowerCase()}`;

export function createJobsService(db: Db, deps: Deps) {
  const repo = createJobsRepository(db);
  const now = deps.now ?? (() => new Date());

  async function profileOf(userId: string): Promise<Profile> {
    const profile = await deps.profile.get(userId);
    if (!profile) throw new AppError('PROFILE_REQUIRED', 'Fill in your profile (designations and skills) first');
    return profile;
  }

  async function allBoards(): Promise<(Board & { seeded: boolean })[]> {
    const out = new Map<string, Board & { seeded: boolean }>();
    for (const b of SEED_BOARDS) out.set(boardKey(b), { ...b, seeded: true });
    for (const b of await repo.boards()) if (!out.has(boardKey(b))) out.set(boardKey(b), { ...b, seeded: false });
    return [...out.values()];
  }

  /** Scores rows and saves the matches. */
  async function scoreRows(userId: string, profile: Profile, rows: JobRow[]): Promise<MatchResult[]> {
    const skills = canonicalSkills(profile.skills);
    const at = now();
    const scored = rows.map(job => ({ jobId: job.id, result: scoreJob(job, profile, at, skills) }));
    await repo.upsertMatches(userId, scored);
    return scored.map(s => s.result);
  }

  /** Scores every active job this user has not seen yet whose title is relevant to them. */
  async function scoreNewJobs(userId: string, profile: Profile): Promise<MatchResult[]> {
    const skills = canonicalSkills(profile.skills);
    const wanted = (await repo.unmatchedTitles(userId))
      .filter(j => isRelevant(j.title, profile, skills))
      .map(j => j.id);
    const results: MatchResult[] = [];
    for (let i = 0; i < wanted.length; i += SCORE_BATCH) {
      results.push(...(await scoreRows(userId, profile, await repo.jobsByIds(wanted.slice(i, i + SCORE_BATCH)))));
    }
    return results;
  }

  async function runSources(ctx: SourceContext): Promise<{ jobs: NormalizedJob[]; stats: SourceRunStat[] }> {
    const enabled = JOB_SOURCE_ADAPTERS.filter(a => a.enabled(ctx));
    const runs = await Promise.all(
      enabled.map(async adapter => {
        const started = Date.now();
        try {
          const jobs = await adapter.fetchJobs(ctx);
          return {
            jobs,
            stat: { source: adapter.name, fetched: jobs.length, kept: 0, ms: Date.now() - started },
          };
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          deps.log(`source ${adapter.name} failed: ${error}`);
          return {
            jobs: [],
            stat: { source: adapter.name, fetched: 0, kept: 0, ms: Date.now() - started, error },
          };
        }
      }),
    );
    return { jobs: runs.flatMap(r => r.jobs), stats: runs.map(r => r.stat) };
  }

  return {
    /**
     * Fetch every source → dedupe → store → score new jobs for this user → archive stale jobs.
     * One refresh per user at a time (lock row), so a scheduled run and a manual tap never overlap.
     */
    async refresh(userId: string, trigger: 'manual' | 'schedule' = 'manual'): Promise<RefreshResult> {
      const profile = await profileOf(userId);
      const lock = `refresh:${userId}`;
      const holder = randomUUID();
      if (!(await repo.claimLock(lock, holder, REFRESH_LOCK_MS)))
        throw new AppError('BUSY', 'A refresh is already running');
      const startedAt = now();
      try {
        const skills = canonicalSkills(profile.skills);
        const keys: Record<string, Record<string, string>> = {};
        for (const provider of ['adzuna', 'careerjet'] as const) {
          const k = await deps.settings.resolveProviderKeys(userId, provider);
          if (k) keys[provider] = k;
        }
        const ctx: SourceContext = {
          http: deps.http,
          query: {
            designations: profile.designations,
            skills: profile.skills,
            country: profile.country,
            cities: profile.cities,
            workModes: profile.workModes,
          },
          boards: await allBoards(),
          relevant: title => isRelevant(title, profile, skills),
          keys,
          log: deps.log,
        };

        const { jobs, stats } = await runSources(ctx);
        const batch = dedupeBatch(jobs);
        const kept = new Map<JobSource, number>();
        for (const j of batch.values()) kept.set(j.source, (kept.get(j.source) ?? 0) + 1);
        for (const s of stats) s.kept = kept.get(s.source) ?? 0;

        const { added } = await repo.storeJobs(batch);
        const results = await scoreNewJobs(userId, profile);
        await repo.archiveStale(now());

        const buckets = Object.fromEntries(MATCH_BUCKETS.map(b => [b, 0])) as Record<MatchBucket, number>;
        for (const r of results) buckets[r.bucket]++;
        const result: RefreshResult = {
          startedAt: startedAt.toISOString(),
          finishedAt: now().toISOString(),
          stats,
          added,
          scored: results.length,
          buckets,
        };
        await repo.recordRun(userId, trigger, result);
        return result;
      } finally {
        await repo.releaseLock(lock, holder);
      }
    },

    /** Re-scores everything this user has matched (after a profile change), then scores newly relevant jobs. */
    async rescore(userId: string): Promise<number> {
      const profile = await profileOf(userId);
      let count = 0;
      for (let after: string | null = null; ;) {
        const ids = await repo.matchedJobIds(userId, after, SCORE_BATCH);
        if (!ids.length) break;
        count += (await scoreRows(userId, profile, await repo.jobsByIds(ids))).length;
        after = ids.at(-1)!;
      }
      return count + (await scoreNewJobs(userId, profile)).length;
    },

    async list(userId: string, query: JobListQuery): Promise<JobListResponse> {
      const { rows, nextCursor, total } = await repo.list(userId, query);
      return { jobs: rows.map(toView), nextCursor, total };
    },

    async get(userId: string, jobId: string): Promise<JobDetail> {
      const row = await repo.get(userId, jobId);
      if (!row) throw new AppError('NOT_FOUND', 'Job not found');
      return { ...toView(row), description: row.job.description };
    },

    /** The AI fit score (1–5) for one job, saved with the match. Needs AI set up in settings. */
    async aiScore(userId: string, jobId: string): Promise<AiFit> {
      const row = await repo.get(userId, jobId);
      if (!row) throw new AppError('NOT_FOUND', 'Job not found');
      const creds = await deps.settings.getAiCredentials(userId);
      if (!creds) throw new AppError('SETUP_REQUIRED', 'Set up an AI provider in settings first.');
      const profile = await profileOf(userId);
      const resume = await deps.resume.file(userId);
      const view = toView(row);
      const salary = view.salary
        ? `${view.salary.min ?? '?'} to ${view.salary.max ?? '?'} ${view.salary.currency ?? ''} per ${view.salary.period ?? 'year'}`
        : null;
      const fit = await scoreFit(
        deps.http,
        creds,
        fitPrompt(profile, resume?.text || null, {
          title: view.title,
          company: view.company,
          location: view.location,
          workMode: view.workMode,
          salary,
          description: row.job.description,
        }),
      );
      await repo.setAiScore(userId, jobId, fit.score, fit.reason);
      return fit;
    },

    async act(userId: string, jobId: string, action: MatchAction): Promise<JobDetail> {
      if (!(await repo.setStatus(userId, jobId, action))) throw new AppError('NOT_FOUND', 'Job not found');
      return this.get(userId, jobId);
    },

    /** Paste a link or text: stored like any other job and always scored for this user, relevant or not. */
    async importJob(userId: string, input: ImportJobInput): Promise<JobDetail> {
      const profile = await profileOf(userId);
      const job = await importJob(deps.http, input);
      const hash = canonicalJobHash(job);
      const { ids } = await repo.storeJobs(new Map([[hash, job]]));
      const id = ids.get(hash);
      if (!id) throw new AppError('INTERNAL', 'Could not save the job');
      await scoreRows(userId, profile, await repo.jobsByIds([id]));
      return this.get(userId, id);
    },

    async boards(): Promise<BoardView[]> {
      return (await allBoards()).map(b => ({ type: b.type, slug: b.slug, company: b.company, seeded: b.seeded }));
    },

    /** Adds a company careers page on a known ATS. The board is read once first, so typos fail here, not later. */
    async addBoard(input: AddBoardInput): Promise<BoardView> {
      const link = parseAtsUrl(input.url);
      if (!link) throw new AppError('VALIDATION', 'Use a Greenhouse, Lever, Ashby or Workday careers page link');
      const board: Board = {
        type: link.type,
        slug: link.slug,
        company: input.company ?? nameFromSlug(link.slug),
        domain: null,
      };
      const errors: string[] = [];
      const adapter = { greenhouse, lever, ashby, workday }[link.type];
      await adapter.fetchJobs({
        http: deps.http,
        query: { designations: [], skills: [], country: '', cities: [], workModes: [] },
        boards: [board],
        relevant: () => false,
        keys: {},
        log: msg => errors.push(msg),
      });
      if (errors.length)
        throw new AppError('VALIDATION', "Couldn't read that careers page. Check the link.", 400, { errors });
      await repo.addBoard(board, input.url);
      return { type: board.type, slug: board.slug, company: board.company, seeded: false };
    },

    async lastRun(userId: string) {
      return repo.lastRun(userId);
    },

    /** For the scheduler. */
    usersDueForRefresh: (before: Date) => repo.usersDueForRefresh(before),
    claimLock: (name: string, holder: string, ttlMs: number) => repo.claimLock(name, holder, ttlMs),
    releaseLock: (name: string, holder: string) => repo.releaseLock(name, holder),
  };
}

export type JobsService = ReturnType<typeof createJobsService>;
