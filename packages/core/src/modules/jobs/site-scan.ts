import { randomUUID } from 'node:crypto';
import type { SiteCheck, SiteScanEvent, SiteScanStatus } from '@jobbuddy/shared';
import { parseAtsUrl } from '@core/modules/jobs/ats-url';
import type { CompanySite } from '@core/modules/jobs/career-pages';
import { HttpError } from '@core/modules/jobs/http';
import {
  MAX_JOB_AGE_MS,
  type JobsRepository,
  type SiteCheckRow,
  type SiteScanRow,
} from '@core/modules/jobs/repository';
import { fetchBoard } from '@core/modules/jobs/sources/ats';
import { createScraperRun, readInBrowser } from '@core/modules/jobs/sources/scraper';
import type { AtsType, NormalizedJob, SourceContext } from '@core/modules/jobs/types';

/*
 * The background scan of every company website, one site at a time. A refresh starts it and does not wait for it.
 * Each site's result is saved as it is read, so a scan cut short (the app closed, the phone offline) continues
 * where it stopped. One scan per user at a time, on one device (a lock row, as for refreshes).
 */

const LOCK_MS = 90_000;
const LOCK_RENEW_MS = 30_000;
/** Offline, the database or the worker down: wait and try again, at most this many times in a row. */
const PAUSE_MS = 30_000;
const MAX_PAUSES = 20;
/** After "too many requests", the boards of that type rest while the other sites go on. */
const RATE_LIMIT_REST_MS = 120_000;
/** Re-read the profile and the sources that are on every so many sites, so edits count during a long scan. */
const SEARCH_EVERY = 20;
const REFRESH_POLL_MS = 2_000;

type Search = {
  ctx: SourceContext;
  /** every site to read, in order */
  sites: CompanySite[];
  /** stores and scores jobs for the user; returns how many were new */
  save: (jobs: NormalizedJob[]) => Promise<number>;
};

type Deps = {
  repo: JobsRepository;
  search: (userId: string) => Promise<Search>;
  /** true while a refresh of this user runs: the scan waits, so the two never compete for the network */
  refreshing: (userId: string) => boolean;
  log: (msg: string) => void;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
};

const NEVER: SiteScanStatus = {
  state: 'never',
  total: 0,
  done: 0,
  failed: 0,
  added: 0,
  current: null,
  startedAt: null,
  finishedAt: null,
};

const isUnfinished = (row: SiteScanRow) => !row.finishedAt || row.finishedAt < row.startedAt;

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Why a site could not be read, in words for the user. */
function siteError(err: unknown): string {
  const m = messageOf(err);
  if (/HTTP (404|410)/.test(m)) return 'Page not found';
  if (/bot protection|HTTP (401|403|406)/.test(m)) return 'The site blocks automated visits';
  if (/robots\.txt/.test(m)) return 'The site asks not to be read automatically';
  if (/HTTP 429/.test(m)) return 'The site is limiting visits right now';
  const status = /HTTP (5\d\d)/.exec(m)?.[1];
  if (status) return `The site has a problem (error ${status})`;
  if (/resolve|DNS|ENOTFOUND|getaddrinfo/i.test(m)) return 'The web address no longer exists';
  if (/time budget|time[d-]? ?out|aborted/i.test(m)) return 'The site took too long to answer';
  if (/SSL|TLS|certificate/i.test(m)) return 'No secure connection to the site';
  return m.length > 160 ? `${m.slice(0, 157)}…` : m || 'Could not be read';
}

/**
 * The site gave a definite answer (not found, blocked) or none for the whole time it had (too slow to wait for twice).
 * Anything else may be a bad connection: worth a second try.
 */
const isFinal = (err: unknown) => /HTTP 4(?!29)\d\d|robots\.txt|bot protection|time budget/.test(messageOf(err));

/** One site's openings that suit the user. Throws when the site cannot be read. */
async function readSite(ctx: SourceContext, site: CompanySite): Promise<NormalizedJob[]> {
  if (site.board) return fetchBoard(ctx, site.board);
  const page = { ...ctx, careerPages: [site.url], ignoreRobots: !!site.ignoreRobots };
  const found = site.inBrowser
    ? await readInBrowser(ctx, site.url)
    : await createScraperRun(ctx.scraper!, page, ['careers']).search('careers');
  // most career pages only link to the company's job board: read the board itself for the real openings. A page
  // that links to several boards (an investor's portfolio) lists other companies, so its links stay as they are.
  const links = new Map(found.flatMap(j => parseAtsUrl(j.url) ?? []).map(l => [`${l.type}:${l.slug}`, l]));
  const [link] = links.values();
  if (link && links.size === 1) {
    const board = { type: link.type, slug: link.slug, company: site.name, domain: found[0]?.companyDomain ?? null };
    try {
      return await fetchBoard(ctx, board);
    } catch (err) {
      ctx.log(`${site.name}: its ${link.type} board failed: ${messageOf(err)}`);
    }
  }
  return found.filter(j => ctx.relevant(j.title));
}

export function createSiteScan(deps: Deps) {
  const { repo, now, sleep, log } = deps;
  /** Scans of this process. null: waiting for another device's scan to end. */
  const live = new Map<string, SiteScanStatus | null>();
  const listeners = new Map<string, Set<(e: SiteScanEvent | null) => void>>();
  const lockOf = (userId: string) => `site-scan:${userId}`;

  const notify = (userId: string, site: SiteCheck | null = null) => {
    const status = live.get(userId);
    for (const fn of listeners.get(userId) ?? []) fn(status ? { status: { ...status }, site } : null);
  };

  const toView = (site: CompanySite, check: SiteCheckRow | undefined, startedAt: Date | undefined): SiteCheck => ({
    id: site.key,
    name: site.name,
    url: site.url,
    status: check && startedAt && check.checkedAt >= startedAt ? check.status : 'waiting',
    jobs: check?.jobs ?? 0,
    error: check?.error ?? null,
    checkedAt: check?.checkedAt.toISOString() ?? null,
  });

  /** Reads every site that this scan has not read yet. `lost` turns true when another device took the scan over. */
  async function scan(userId: string, row: SiteScanRow, first: Search, lost: () => boolean): Promise<void> {
    let search = first;
    const checks = await repo.siteChecks(userId);
    const read = new Map(checks.filter(c => c.checkedAt >= row.startedAt).map(c => [c.site, c.status]));
    const resting = new Map<AtsType, number>();
    /** sites that failed once for a reason that may pass: read again after all the others */
    const again = new Set<string>();
    const status: SiteScanStatus = {
      ...NEVER,
      state: 'running',
      added: row.added,
      startedAt: row.startedAt.toISOString(),
      finishedAt: row.finishedAt?.toISOString() ?? null,
    };
    const count = () => {
      const results = search.sites.map(s => read.get(s.key));
      status.total = results.length;
      status.done = results.filter(Boolean).length;
      status.failed = results.filter(r => r === 'failed').length;
    };
    count();
    live.set(userId, status);
    notify(userId);

    let pauses = 0;
    const pause = async (why: string) => {
      if (++pauses > MAX_PAUSES) throw new Error(`stopped for now: ${why}`);
      status.state = 'paused';
      status.current = null;
      notify(userId);
      await sleep(PAUSE_MS);
      status.state = 'running';
      notify(userId);
    };

    /** Reads the next site and saves the result; throws when it cannot be saved (then the site is read again). */
    const step = async (n: number) => {
      if (n % SEARCH_EVERY === 0 && n > 0) {
        search = await deps.search(userId);
        count();
      }
      const { ctx, sites, save } = search;
      const workerUp = !!ctx.scraper && (await ctx.scraper.healthy());
      const at = now().getTime();
      const ready = sites.filter(
        s => !read.has(s.key) && (s.board ? (resting.get(s.board.type) ?? 0) <= at : workerUp),
      );
      const site = ready.find(s => !again.has(s.key)) ?? ready[0];
      if (!site) return pause(workerUp ? 'job boards are limiting requests' : 'the scraper is not reachable');

      status.current = site.name;
      notify(userId);
      const check: SiteCheckRow = { site: site.key, status: 'ok', jobs: 0, error: null, checkedAt: now() };
      let added = 0;
      try {
        const oldest = now().getTime() - MAX_JOB_AGE_MS;
        const jobs = (await readSite(ctx, site)).filter(j => !j.postedAt || j.postedAt.getTime() >= oldest);
        check.jobs = jobs.length;
        if (jobs.length) added = await save(jobs);
      } catch (err) {
        if (site.board && err instanceof HttpError && err.status === 429)
          resting.set(site.board.type, now().getTime() + RATE_LIMIT_REST_MS);
        if (!isFinal(err) && !again.has(site.key)) {
          await repo.lockHeld(lockOf(userId)); // throws when offline: then it is not the site's fault
          again.add(site.key);
          return;
        }
        check.status = 'failed';
        check.error = siteError(err);
      }
      check.checkedAt = now();
      await repo.saveSiteCheck(userId, check, added);
      pauses = 0;
      read.set(site.key, check.status);
      status.added += added;
      count();
      notify(userId, toView(site, check, row.startedAt));
    };

    for (let n = 0; !lost(); n++) {
      while (deps.refreshing(userId)) await sleep(REFRESH_POLL_MS);
      try {
        if (status.done >= status.total) {
          await repo.finishSiteScan(userId, now(), status.total);
          log(`company sites: ${status.total} read, ${status.failed} failed, ${status.added} new jobs`);
          return;
        }
        await step(n);
      } catch (err) {
        // the phone is offline or the database is away: the site stays unread and is tried again
        await pause(messageOf(err));
      }
    }
  }

  async function run(userId: string, minAgeMs: number): Promise<void> {
    if (live.has(userId)) return;
    live.set(userId, null);
    const lock = lockOf(userId);
    const holder = randomUUID();
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let lost = false;
    try {
      // another device of this account may be scanning: wait in line, so a scan it leaves unfinished goes on here
      let waited = false;
      while (!(await repo.claimLock(lock, holder, LOCK_MS))) {
        const theirs = await repo.siteScan(userId);
        if (!theirs || !isUnfinished(theirs)) return;
        waited = true;
        await sleep(LOCK_RENEW_MS);
      }
      heartbeat = setInterval(() => {
        repo.claimLock(lock, holder, LOCK_MS).then(
          held => (lost = !held),
          () => undefined,
        );
      }, LOCK_RENEW_MS);
      heartbeat.unref();

      const last = await repo.siteScan(userId);
      const search = await deps.search(userId);
      let row = last;
      if (!row || !isUnfinished(row)) {
        const age = last?.finishedAt ? now().getTime() - last.finishedAt.getTime() : Infinity;
        if (waited || age < minAgeMs) return;
        row = await repo.beginSiteScan(userId, now(), search.sites.length);
      }
      await scan(userId, row, search, () => lost);
    } catch (err) {
      log(`company sites: ${messageOf(err)}`);
    } finally {
      clearInterval(heartbeat);
      live.delete(userId);
      notify(userId);
      await repo.releaseLock(lock, holder).catch(() => undefined);
    }
  }

  return {
    /**
     * Starts the scan in the background, or continues an unfinished one. A finished scan is done again only when it
     * ended more than `minAgeMs` ago. Never throws; does nothing while one is running.
     */
    start(userId: string, minAgeMs: number): void {
      void run(userId, minAgeMs);
    },

    /** Continues every scan that was cut short (the app was closed). For the scheduler. */
    async resumeAll(): Promise<void> {
      for (const userId of await repo.unfinishedSiteScans()) void run(userId, Infinity);
    },

    async status(userId: string): Promise<SiteScanStatus> {
      const here = live.get(userId);
      if (here) return { ...here };
      const row = await repo.siteScan(userId);
      if (!row) return NEVER;
      const unfinished = isUnfinished(row);
      return {
        state: !unfinished ? 'done' : (await repo.lockHeld(lockOf(userId))) ? 'running' : 'paused',
        total: row.total,
        done: row.done,
        failed: row.failed,
        added: row.added,
        current: null,
        startedAt: row.startedAt.toISOString(),
        finishedAt: row.finishedAt?.toISOString() ?? null,
      };
    },

    /** Every site with how its latest read went. */
    async sites(userId: string): Promise<SiteCheck[]> {
      const [{ sites }, row, checks] = await Promise.all([
        deps.search(userId),
        repo.siteScan(userId),
        repo.siteChecks(userId),
      ]);
      const byKey = new Map(checks.map(c => [c.site, c]));
      return sites.map(s => toView(s, byKey.get(s.key), row?.startedAt));
    },

    /** Where the scan running in this process stands, or null. */
    progress(userId: string): SiteScanEvent | null {
      const status = live.get(userId);
      return status ? { status: { ...status }, site: null } : null;
    },

    /** Calls `fn` on every change of this user's scan (null when it ends). Returns the unsubscribe. */
    onProgress(userId: string, fn: (e: SiteScanEvent | null) => void): () => void {
      const set = listeners.get(userId) ?? new Set();
      set.add(fn);
      listeners.set(userId, set);
      return () => {
        set.delete(fn);
        if (!set.size) listeners.delete(userId);
      };
    },
  };
}
