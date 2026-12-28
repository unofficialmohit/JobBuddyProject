import { randomUUID } from 'node:crypto';
import type { Db } from '@jobbuddy/db';
import {
  type JobSourcesInput,
  FETCH_SOURCES,
  type FetchSource,
  type JobSourceStatus,
  MATCH_BUCKETS,
  SCRAPER_SOURCES,
  type ScraperSource,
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
import { companySites, pickCatalogBoards, type CompanySite } from '@core/modules/jobs/career-pages';
import { discoverHnBoards, pickHnBoards, type FoundBoard } from '@core/modules/jobs/hn-boards';
import { canonicalJobHash, dedupeBatch, gapsToFill } from '@core/modules/jobs/dedupe';
import { createScraperRun, SCRAPY_SOURCES } from '@core/modules/jobs/sources/scraper';
import type { ScraperClient } from '@core/modules/scraper/client';
import type { Http } from '@core/modules/jobs/http';
import { importJob, nameFromSlug } from '@core/modules/jobs/import';
import { createJobsRepository, type JobRow, type ListedRow } from '@core/modules/jobs/repository';
import { SEED_BOARDS } from '@core/modules/jobs/seed-boards';
import { createSiteScan } from '@core/modules/jobs/site-scan';
import { JOB_SOURCE_ADAPTERS } from '@core/modules/jobs/sources';
import {
  ashby,
  greenhouse,
  lever,
  pinpoint,
  recruitee,
  smartrecruiters,
  teamtailor,
  workable,
  workday,
} from '@core/modules/jobs/sources/ats';
import { hasJobsFor, remoteOnly } from '@core/modules/jobs/sources/countries';
import type { Board, BrowserBridge, NormalizedJob, SourceContext } from '@core/modules/jobs/types';
import { canonicalSkills, isRelevant, scoreJob, type MatchResult } from '@core/modules/matching/score';
import type { ResumeService } from '@core/modules/profile/resume';
import type { createProfileService } from '@core/modules/profile/service';
import type { createSettingsService } from '@core/modules/settings/service';

/**
 * A refresh holds its lock for 90 s and renews it every 30 s while it runs. If the process dies mid-refresh
 * (the app is closed or reinstalled), the lock frees itself within 90 s instead of blocking new refreshes.
 */
const REFRESH_LOCK_MS = 90_000;
const REFRESH_LOCK_RENEW_MS = 30_000;
const SCORE_BATCH = 200;
/** Boards found on Hacker News: how long one search is reused, and how many one refresh reads. */
const HN_BOARDS_TTL_MS = 12 * 60 * 60 * 1000;
const HN_BOARDS_PER_REFRESH = 40;

/** A finished scan of all company sites is not repeated by a refresh sooner than this. */
const SITE_SCAN_AGE_MS = { manual: 6 * 3_600_000, schedule: 24 * 3_600_000 };

type Deps = {
  http: Http;
  scraper?: ScraperClient | null;
  browser?: BrowserBridge;
  profile: ReturnType<typeof createProfileService>;
  settings: Pick<
    ReturnType<typeof createSettingsService>,
    'resolveProviderKeys' | 'getAiCredentials' | 'disabledSources' | 'saveDisabledSources' | 'hidesEmailedJobs'
  >;
  resume: Pick<ResumeService, 'file'>;
  log: (msg: string) => void;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** replaces the shipped list of company sites in the background scan (tests) */
  companySites?: CompanySite[];
};

const toView = ({ job, match }: ListedRow): JobView => ({
  id: job.id,
  source: job.source,
  companyId: job.companyId,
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

/** Company job boards: they run once the user has (or the catalog picks) boards of their type. */
const BOARD_SOURCES = new Set<JobSource>([
  'greenhouse',
  'lever',
  'ashby',
  'workday',
  'workable',
  'pinpoint',
  'recruitee',
  'smartrecruiters',
  'teamtailor',
]);

const boardKey = (b: Pick<Board, 'type' | 'slug'>) => `${b.type}:${b.slug.toLowerCase()}`;

/** How many past refreshes to look through for each source's latest outcome. */
const RECENT_RUNS = 20;

/** Why a source cannot run for this user. */
function needsOf(source: JobSource, ctx: SourceContext): JobSourceStatus['needs'] {
  if ((SCRAPER_SOURCES as readonly string[]).includes(source) && !ctx.scraper) return 'scraper';
  if (source === 'adzuna' && !(ctx.keys.adzuna?.appId && ctx.keys.adzuna.appKey)) return 'key';
  if (!hasJobsFor(source, ctx)) return 'country';
  if (BOARD_SOURCES.has(source)) return 'boards';
  return 'key';
}

const isFetchSource = (s: string): s is FetchSource => (FETCH_SOURCES as readonly string[]).includes(s);
/** A running refresh: the sources still reading, how many are done, and how many there are (0 while preparing). */
export type RefreshProgress = { running: string[]; done: number; total: number };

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

  /** Scores these jobs again for the user, where their titles are relevant to them. */
  async function rescore(userId: string, profile: Profile, jobIds: string[]): Promise<void> {
    const skills = canonicalSkills(profile.skills);
    for (let i = 0; i < jobIds.length; i += SCORE_BATCH) {
      const rows = (await repo.jobsByIds(jobIds.slice(i, i + SCORE_BATCH))).filter(j =>
        isRelevant(j.title, profile, skills),
      );
      if (rows.length) await scoreRows(userId, profile, rows);
    }
  }

  /**
   * Scores every active job this user has not seen yet whose title is relevant to them. Jobs of blocked companies are
   * scored too, so they are there if the company is unblocked, but they are not in the results.
   */
  async function scoreNewJobs(userId: string, profile: Profile): Promise<MatchResult[]> {
    const skills = canonicalSkills(profile.skills);
    const blocked = await repo.blockedCompanyIds(userId);
    const wanted = (await repo.unmatchedTitles(userId))
      .filter(j => isRelevant(j.title, profile, skills))
      .map(j => j.id);
    const results: MatchResult[] = [];
    for (let i = 0; i < wanted.length; i += SCORE_BATCH) {
      const rows = await repo.jobsByIds(wanted.slice(i, i + SCORE_BATCH));
      const scored = await scoreRows(userId, profile, rows);
      results.push(...scored.filter((_, n) => !blocked.has(rows[n]!.companyId)));
    }
    return results;
  }

  /** Company boards linked from recent Hacker News posts, searched at most every 12 h (a failed search: none). */
  let hnBoards: { at: number; boards: FoundBoard[] } | null = null;
  async function boardsFromHn(): Promise<FoundBoard[]> {
    const at = now().getTime();
    if (hnBoards && at - hnBoards.at < HN_BOARDS_TTL_MS) return hnBoards.boards;
    try {
      const boards = await discoverHnBoards(deps.http, Math.floor(at / 1000));
      deps.log(`[jobs] Hacker News: found ${boards.length} company job boards`);
      hnBoards = { at, boards };
    } catch (err) {
      deps.log(`[jobs] Hacker News board search failed: ${err instanceof Error ? err.message : String(err)}`);
      // try again in an hour rather than on every refresh
      hnBoards = { at: at - HN_BOARDS_TTL_MS + 3_600_000, boards: hnBoards?.boards ?? [] };
    }
    return hnBoards.boards;
  }

  /** What every source needs to run for this user: their search, company boards and API keys. */
  async function contextFor(userId: string, profile: Profile): Promise<SourceContext> {
    const keys: Record<string, Record<string, string>> = {};
    for (const provider of ['adzuna', 'jooble', 'findwork'] as const) {
      const k = await deps.settings.resolveProviderKeys(userId, provider);
      if (k) keys[provider] = k;
    }
    // a small rotating slice of the shipped company boards, on top of the ones the user saved
    const picked = pickCatalogBoards({
      known: await repo.companyKeys(),
      country: profile.country,
      cities: profile.cities,
      day: Math.floor(now().getTime() / 86_400_000),
    });
    const boards = await allBoards();
    const have = new Set(boards.map(boardKey));
    for (const b of picked) {
      if (have.has(boardKey(b))) continue;
      have.add(boardKey(b));
      boards.push({ ...b, seeded: false });
    }
    // startups' own Greenhouse, Lever and Ashby boards, linked from Hacker News
    const fromHn = (await boardsFromHn()).filter(b => !have.has(boardKey(b)));
    for (const { seenAt: _seenAt, ...b } of pickHnBoards(
      fromHn,
      HN_BOARDS_PER_REFRESH,
      Math.floor(now().getTime() / 86_400_000),
    )) {
      have.add(boardKey(b));
      boards.push({ ...b, seeded: false });
    }
    return { ...searchContext(profile), boards, keys };
  }

  /** The user's search, before any boards and keys are added to it. */
  function searchContext(profile: Profile): SourceContext {
    const skills = canonicalSkills(profile.skills);
    return {
      http: deps.http,
      query: {
        designations: profile.designations,
        skills: profile.skills,
        country: profile.country,
        cities: profile.cities,
        workModes: profile.workModes,
      },
      boards: [],
      scraper: deps.scraper ?? null,
      careerPages: [],
      relevant: title => isRelevant(title, profile, skills),
      keys: {},
      log: deps.log,
      ...(deps.browser ? { browser: deps.browser } : {}),
    };
  }

  /** What the background scan reads for this user: every company site of a source they have on. */
  async function siteSearch(userId: string) {
    const profile = await profileOf(userId);
    const ctx = searchContext(profile);
    const [disabled, known, boards, pages] = await Promise.all([
      deps.settings.disabledSources(userId),
      repo.companyKeys(),
      repo.boards(),
      repo.careerPages(),
    ]);
    const { country, cities } = profile;
    return {
      ctx,
      sites: companySites({ known, country, cities, boards, pages, shipped: deps.companySites }).filter(s =>
        s.board
          ? !disabled.includes(s.board.type)
          : ctx.scraper && !disabled.includes('careers') && (!s.inBrowser || ctx.browser),
      ),
      async save(jobs: NormalizedJob[]): Promise<number> {
        const { ids, added } = await repo.storeJobs(dedupeBatch(jobs));
        await rescore(userId, profile, [...ids.values()]);
        return added;
      },
    };
  }

  /** Live state of each user's running refresh: sources still reading, and how many are done. */
  const progress = new Map<string, { running: Set<string>; done: number; total: number }>();
  /** Listeners per user, told on every change (null: the refresh ended). Feeds the live stream to the app. */
  const listeners = new Map<string, Set<(p: RefreshProgress | null) => void>>();
  const snapshot = (userId: string): RefreshProgress | null => {
    const live = progress.get(userId);
    return live ? { running: [...live.running], done: live.done, total: live.total } : null;
  };
  const notify = (userId: string) => {
    const now = snapshot(userId);
    for (const fn of listeners.get(userId) ?? []) fn(now);
  };

  const siteScan = createSiteScan({
    repo,
    search: siteSearch,
    refreshing: userId => progress.has(userId),
    log: deps.log,
    now,
    sleep: deps.sleep ?? (ms => new Promise(r => setTimeout(r, ms))),
  });

  /** How the scan's latest read of the career pages went, shaped like a source's run (for the sources screen). */
  async function careersRun(userId: string): Promise<JobSourceStatus['last']> {
    const pages = new Set((await siteSearch(userId)).sites.filter(s => !s.board).map(s => s.key));
    const checks = (await repo.siteChecks(userId)).filter(c => pages.has(c.site));
    if (!checks.length) return null;
    const jobs = checks.reduce((n, c) => n + c.jobs, 0);
    const at = new Date(Math.max(...checks.map(c => c.checkedAt.getTime()))).toISOString();
    return { source: 'careers', fetched: jobs, kept: jobs, ms: 0, at };
  }

  async function runSources(
    userId: string,
    ctx: SourceContext,
    disabled: readonly string[],
  ): Promise<{ jobs: NormalizedJob[]; stats: SourceRunStat[] }> {
    // career pages are read by the background scan, not by a refresh
    const enabled = JOB_SOURCE_ADAPTERS.filter(
      a => a.name !== 'careers' && !disabled.includes(a.name) && a.enabled(ctx),
    );
    const live = { running: new Set(enabled.map(a => a.name as string)), done: 0, total: enabled.length };
    progress.set(userId, live);
    notify(userId);
    const finish = (name: string) => {
      live.running.delete(name);
      live.done++;
      notify(userId);
    };
    if (ctx.scraper) {
      const wanted = enabled
        .map(a => a.name)
        .filter((n): n is ScraperSource => SCRAPER_SOURCES.includes(n as ScraperSource))
        // Naukri is read through the host's browser when there is one, so the worker skips it
        .filter(n => !(n === 'naukri' && ctx.browser));
      if (wanted.length) ctx = { ...ctx, scraperRun: createScraperRun(ctx.scraper, ctx, wanted) };
    }
    const runs = await Promise.all(
      enabled.map(async adapter => {
        const started = Date.now();
        try {
          const found = await adapter.fetchJobs(ctx);
          const jobs = remoteOnly(adapter.name, ctx) ? found.filter(j => j.workMode === 'remote') : found;
          finish(adapter.name);
          return {
            jobs,
            stat: { source: adapter.name, fetched: jobs.length, kept: 0, ms: Date.now() - started },
          };
        } catch (err) {
          const error = err instanceof Error ? err.message : String(err);
          deps.log(`source ${adapter.name} failed: ${error}`);
          finish(adapter.name);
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
     * It also starts the scan of every company site, which goes on in the background after the refresh.
     */
    async refresh(userId: string, trigger: 'manual' | 'schedule' = 'manual'): Promise<RefreshResult> {
      const profile = await profileOf(userId);
      const lock = `refresh:${userId}`;
      const holder = randomUUID();
      if (!(await repo.claimLock(lock, holder, REFRESH_LOCK_MS)))
        throw new AppError('BUSY', 'A refresh is already running');
      // visible from the start: preparing the sources can take a while before the first one is read
      progress.set(userId, { running: new Set(), done: 0, total: 0 });
      notify(userId);
      siteScan.start(userId, SITE_SCAN_AGE_MS[trigger]);
      const heartbeat = setInterval(() => {
        repo.claimLock(lock, holder, REFRESH_LOCK_MS).catch(() => undefined);
      }, REFRESH_LOCK_RENEW_MS);
      heartbeat.unref();
      const startedAt = now();
      try {
        const ctx = await contextFor(userId, profile);
        const { jobs, stats } = await runSources(userId, ctx, await deps.settings.disabledSources(userId));
        const batch = dedupeBatch(jobs);
        const kept = new Map<JobSource, number>();
        for (const j of batch.values()) kept.set(j.source, (kept.get(j.source) ?? 0) + 1);
        for (const s of stats) s.kept = kept.get(s.source) ?? 0;

        const { added, filled } = await repo.storeJobs(batch);
        const results = await scoreNewJobs(userId, profile);
        // jobs that just got a description or salary are scored again (status and notes are kept)
        if (filled.length) await rescore(userId, profile, filled);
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
        clearInterval(heartbeat);
        progress.delete(userId);
        notify(userId);
        await repo.releaseLock(lock, holder);
      }
    },

    /** The running refresh: sources still reading and how many are done, or null when none is running. */
    refreshProgress: (userId: string): RefreshProgress | null => snapshot(userId),

    /** Calls `fn` on every progress change of this user's refresh (null when it ends). Returns the unsubscribe. */
    onRefreshProgress(userId: string, fn: (p: RefreshProgress | null) => void): () => void {
      const set = listeners.get(userId) ?? new Set();
      set.add(fn);
      listeners.set(userId, set);
      return () => {
        set.delete(fn);
        if (!set.size) listeners.delete(userId);
      };
    },

    /** Every job source with its on/off state, whether it can run, and its latest outcome (to spot broken ones). */
    async sources(userId: string): Promise<JobSourceStatus[]> {
      const [ctx, disabled, runs, careers, scrapy] = await Promise.all([
        contextFor(userId, await profileOf(userId)),
        deps.settings.disabledSources(userId),
        repo.recentRuns(userId, RECENT_RUNS),
        careersRun(userId),
        deps.scraper?.usesScrapy() ?? false,
      ]);
      return JOB_SOURCE_ADAPTERS.flatMap(adapter => {
        const source = adapter.name;
        if (!isFetchSource(source)) return [];
        const ready = adapter.enabled(ctx);
        let last: JobSourceStatus['last'] = source === 'careers' ? careers : null;
        for (const run of last ? [] : runs) {
          const stat = run.result.stats.find(s => s.source === source);
          if (stat) {
            last = { ...stat, at: run.at.toISOString() };
            break;
          }
        }
        return [
          {
            source,
            enabled: !disabled.includes(source),
            ready,
            needs: ready ? null : needsOf(source, ctx),
            remoteOnly: ready && remoteOnly(source, ctx),
            scrapy: scrapy && SCRAPY_SOURCES.includes(source),
            last,
          },
        ];
      });
    },

    async setDisabledSources(userId: string, input: JobSourcesInput): Promise<JobSourceStatus[]> {
      await deps.settings.saveDisabledSources(userId, input);
      return this.sources(userId);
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
      const hideEmailed = await deps.settings.hidesEmailedJobs(userId);
      const { rows, nextCursor, total } = await repo.list(userId, query, { hideEmailed });
      return { jobs: rows.map(toView), nextCursor, total };
    },

    async get(userId: string, jobId: string): Promise<JobDetail> {
      const row = await repo.get(userId, jobId);
      if (!row) throw new AppError('NOT_FOUND', 'Job not found');
      const company = await repo.companyState(userId, row.job.companyId);
      return {
        ...toView(row),
        description: row.job.description,
        companyBlocked: company.blocked,
        companyWaiting: company.waiting,
      };
    },

    /** The AI fit score (1–5) for one job, saved with the match. Needs AI set up in settings. */
    async aiScore(userId: string, jobId: string): Promise<AiFit> {
      const row = await repo.get(userId, jobId);
      if (!row) throw new AppError('NOT_FOUND', 'Job not found');
      const creds = await deps.settings.getAiCredentials(userId);
      if (!creds) throw new AppError('SETUP_REQUIRED', 'Set up an AI provider in settings first.');
      const profile = await profileOf(userId);
      const resume = await deps.resume.file(userId, row.match.resumeId);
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

    /**
     * Reads the job's own posting page now (the detail screen asks when a job has no description) and fills what
     * the stored copy lacks: description, salary, place, date. The job is then scored again; its status is kept.
     */
    async fetchDetails(userId: string, jobId: string): Promise<JobDetail> {
      const profile = await profileOf(userId);
      const [row] = await repo.jobsByIds([jobId]);
      if (!row) throw new AppError('NOT_FOUND', 'Job not found');
      if (!/^https?:\/\//.test(row.url)) throw new AppError('VALIDATION', 'This job has no posting link to read.');
      let page: NormalizedJob;
      try {
        page = await importJob(deps.http, { url: row.url, company: row.company, title: row.title });
      } catch (err) {
        deps.log(`[jobs] could not read ${row.url}: ${err instanceof Error ? err.message : String(err)}`);
        throw new AppError('IMPORT_FAILED', 'Could not read the posting page. Open it in the browser instead.');
      }
      const gaps = gapsToFill(row, page);
      if (gaps) {
        await repo.fillJob(jobId, gaps);
        await scoreRows(userId, profile, await repo.jobsByIds([jobId]));
      }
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
      const adapter = { greenhouse, lever, ashby, workday, workable, pinpoint, recruitee, smartrecruiters, teamtailor }[
        link.type
      ];
      await adapter.fetchJobs({
        http: deps.http,
        query: { designations: [], skills: [], country: '', cities: [], workModes: [] },
        boards: [board],
        scraper: null,
        careerPages: [],
        relevant: () => false,
        keys: {},
        log: msg => errors.push(msg),
      });
      if (errors.length)
        throw new AppError('VALIDATION', "Couldn't read that careers page. Check the link.", 400, { errors });
      await repo.addBoard(board, input.url);
      return { type: board.type, slug: board.slug, company: board.company, seeded: false };
    },

    /** The background scan of every company site: status, results per site, live progress. */
    siteScan,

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
