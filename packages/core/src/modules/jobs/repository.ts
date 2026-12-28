import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  notExists,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import {
  blockedCompanies,
  companies,
  jobMatches,
  jobs,
  outboundEmails,
  profiles,
  refreshRuns,
  siteChecks,
  siteScans,
  type Db,
} from '@jobbuddy/db';
import type { JobListQuery, MatchStatus, RefreshResult } from '@jobbuddy/shared';
import type { AtsType, Board, NormalizedJob } from '@core/modules/jobs/types';
import { companyKey } from '@core/modules/jobs/text';
import { findSameOpening, gapsToFill, isRepost, repostPatch } from '@core/modules/jobs/dedupe';
import { createLocks } from '@core/modules/scheduler/locks';
import type { MatchResult } from '@core/modules/matching/score';

/** Rows per INSERT: keeps statements well under Postgres' 65k bind-parameter limit. */
const CHUNK = 300;
const chunks = <T>(items: readonly T[], size = CHUNK): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/** Jobs posted longer ago than this are archived (and not stored by the site scan). */
export const MAX_JOB_AGE_MS = 30 * 86_400_000;

/** A user's site scan, with how many sites it has read since it started. */
export type SiteScanRow = typeof siteScans.$inferSelect & { done: number; failed: number };
export type SiteCheckRow = Omit<typeof siteChecks.$inferSelect, 'userId'>;

export type JobRow = typeof jobs.$inferSelect & { company: string };
type MatchRow = typeof jobMatches.$inferSelect;
export type ListedRow = { job: JobRow; match: MatchRow };

const jobColumns = {
  id: jobs.id,
  source: jobs.source,
  externalId: jobs.externalId,
  companyId: jobs.companyId,
  title: jobs.title,
  location: jobs.location,
  workMode: jobs.workMode,
  salaryMin: jobs.salaryMin,
  salaryMax: jobs.salaryMax,
  salaryCurrency: jobs.salaryCurrency,
  salaryPeriod: jobs.salaryPeriod,
  description: jobs.description,
  url: jobs.url,
  postedAt: jobs.postedAt,
  hash: jobs.hash,
  fetchedAt: jobs.fetchedAt,
  lastSeenAt: jobs.lastSeenAt,
  repostedAt: jobs.repostedAt,
  archived: jobs.archived,
  createdAt: jobs.createdAt,
  company: companies.name,
};

/* ---------- list cursor: opaque base64url of the sort key + id ---------- */

type Cursor = { k: number | string; id: string };
const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString('base64url');
function decodeCursor(raw: string | undefined): Cursor | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString()) as Cursor;
    return typeof c.id === 'string' &&
      /^[0-9a-f-]{36}$/i.test(c.id) &&
      (typeof c.k === 'number' || typeof c.k === 'string')
      ? c
      : null;
  } catch {
    return null;
  }
}

export function createJobsRepository(db: Db) {
  const locks = createLocks(db);

  /** The job's company is not one the user blocked (for a query over jobs). */
  const notBlocked = (userId: string) =>
    notExists(
      db
        .select({ one: sql`1` })
        .from(blockedCompanies)
        .where(and(eq(blockedCompanies.userId, userId), eq(blockedCompanies.companyId, jobs.companyId))),
    );

  /**
   * No email about the job reached the company yet. A bounced email did not, and an email about an earlier posting
   * of the same opening does not count for the new one.
   */
  const notEmailed = (userId: string) =>
    notExists(
      db
        .select({ one: sql`1` })
        .from(outboundEmails)
        .where(
          and(
            eq(outboundEmails.userId, userId),
            eq(outboundEmails.jobId, jobs.id),
            inArray(outboundEmails.status, ['sent', 'replied']),
            or(isNull(jobs.repostedAt), gte(outboundEmails.sentAt, jobs.repostedAt)),
          ),
        ),
    );

  return {
    /* ---------- companies & boards ---------- */

    /** Upserts companies by normalized key and returns key → id. Board info only fills empty columns. */
    async upsertCompanies(
      rows: { name: string; domain: string | null; ats?: { type: AtsType; slug: string } }[],
    ): Promise<Map<string, string>> {
      const byKey = new Map<string, (typeof rows)[number]>();
      for (const r of rows) {
        const key = companyKey(r.name);
        const seen = byKey.get(key);
        if (key && (!seen || (!seen.ats && r.ats))) byKey.set(key, r);
      }
      const ids = new Map<string, string>();
      for (const batch of chunks([...byKey.entries()])) {
        const out = await db
          .insert(companies)
          .values(
            batch.map(([key, r]) => ({
              key,
              name: r.name,
              domain: r.domain,
              atsType: r.ats?.type ?? null,
              atsSlug: r.ats?.slug ?? null,
            })),
          )
          .onConflictDoUpdate({
            target: companies.key,
            set: {
              domain: sql`coalesce(${companies.domain}, excluded.domain)`,
              atsType: sql`coalesce(${companies.atsType}, excluded.ats_type)`,
              atsSlug: sql`case when ${companies.atsType} is null then excluded.ats_slug else ${companies.atsSlug} end`,
            },
          })
          .returning({ id: companies.id, key: companies.key });
        for (const r of out) ids.set(r.key, r.id);
      }
      return ids;
    },

    async addBoard(board: Board, careersUrl: string): Promise<void> {
      const key = companyKey(board.company);
      await db
        .insert(companies)
        .values({
          key,
          name: board.company,
          domain: board.domain,
          atsType: board.type,
          atsSlug: board.slug,
          careersUrl,
        })
        .onConflictDoUpdate({ target: companies.key, set: { atsType: board.type, atsSlug: board.slug, careersUrl } });
    },

    /** Boards users added (the seed list lives in code). */
    async boards(): Promise<Board[]> {
      const rows = await db
        .select({ type: companies.atsType, slug: companies.atsSlug, company: companies.name, domain: companies.domain })
        .from(companies)
        .where(and(isNotNull(companies.atsType), isNotNull(companies.atsSlug), isNotNull(companies.careersUrl)));
      return rows.map(r => ({ type: r.type as AtsType, slug: r.slug!, company: r.company, domain: r.domain }));
    },

    /** Keys of every company the app already knows (from jobs and contacts). */
    async companyKeys(): Promise<Set<string>> {
      return new Set((await db.select({ key: companies.key }).from(companies)).map(r => r.key));
    },

    /** Career pages saved for companies that are not on a known ATS (read by the scraper worker). */
    async careerPages(): Promise<{ name: string; url: string }[]> {
      const rows = await db
        .select({ name: companies.name, url: companies.careersUrl })
        .from(companies)
        .where(and(isNull(companies.atsType), isNotNull(companies.careersUrl)));
      return rows.flatMap(({ name, url }) => (url ? [{ name, url }] : []));
    },

    /* ---------- jobs ---------- */

    /**
     * Stores a deduped batch. New jobs are inserted; ones already stored (same fingerprint, or same source id)
     * are only marked as seen again, or as posted again when the company opened a new listing for them. Returns
     * hash → job id for every job in the batch, and how many were new.
     */
    async storeJobs(
      batch: Map<string, NormalizedJob>,
    ): Promise<{ ids: Map<string, string>; added: number; filled: string[] }> {
      const ids = new Map<string, string>();
      if (!batch.size) return { ids, added: 0, filled: [] };
      const entries = [...batch.entries()];
      const companyIds = await this.upsertCompanies(
        entries.map(([, j]) => ({ name: j.company, domain: j.companyDomain ?? null, ats: j.ats })),
      );

      let added = 0;
      /** stored jobs whose fields changed (a description they lacked, a new listing…): their scores are out of date */
      const filled: string[] = [];
      for (const part of chunks(entries)) {
        const hashes = part.map(([h]) => h);
        // existing rows by fingerprint, or by (source, external id) when the title or place was edited since
        const existing = await db
          .select()
          .from(jobs)
          .where(
            or(
              inArray(jobs.hash, hashes),
              inArray(
                sql`(${jobs.source} || ':' || ${jobs.externalId})`,
                part.map(([, j]) => `${j.source}:${j.externalId}`),
              ),
            ),
          );
        const byHash = new Map(existing.map(r => [r.hash, r]));
        const bySourceId = new Map(existing.map(r => [`${r.source}:${r.externalId}`, r]));
        // the same opening stored from another board, with a different place wording (or remote vs a city)
        const companyIdsOfPart = [...new Set(part.flatMap(([, j]) => companyIds.get(companyKey(j.company)) ?? []))];
        const sameCompany = companyIdsOfPart.length
          ? await db.select().from(jobs).where(inArray(jobs.companyId, companyIdsOfPart))
          : [];
        const byCompany = new Map<string, (typeof sameCompany)[number][]>();
        for (const r of sameCompany) byCompany.set(r.companyId, [...(byCompany.get(r.companyId) ?? []), r]);

        const fresh: (typeof jobs.$inferInsert)[] = [];
        const seenIds: string[] = [];
        for (const [hash, j] of part) {
          const companyId = companyIds.get(companyKey(j.company));
          const stored =
            byHash.get(hash) ??
            bySourceId.get(`${j.source}:${j.externalId}`) ??
            (companyId ? findSameOpening(j, byCompany.get(companyId) ?? []) : null);
          if (stored) {
            ids.set(hash, stored.id);
            seenIds.push(stored.id);
            // the new listing's id may already belong to another stored job: then that one stands for it
            const taken = bySourceId.get(`${j.source}:${j.externalId}`);
            if (isRepost(stored, j) && (!taken || taken.id === stored.id)) {
              await db
                .update(jobs)
                .set({ ...repostPatch(stored, j), repostedAt: new Date() })
                .where(eq(jobs.id, stored.id));
              filled.push(stored.id);
              continue;
            }
            // a later copy (another board's, or the same board's read in more detail) may know what the stored one
            // does not: salary, full text, date. Only empty or much shorter fields are filled.
            const gaps = gapsToFill(stored, j);
            if (gaps) {
              await db.update(jobs).set(gaps).where(eq(jobs.id, stored.id));
              filled.push(stored.id);
            }
            continue;
          }
          if (!companyId) continue;
          fresh.push({
            source: j.source,
            externalId: j.externalId,
            companyId,
            title: j.title,
            location: j.location,
            workMode: j.workMode,
            salaryMin: j.salaryMin,
            salaryMax: j.salaryMax,
            salaryCurrency: j.salaryCurrency,
            salaryPeriod: j.salaryPeriod,
            description: j.description,
            url: j.url,
            postedAt: j.postedAt,
            hash,
          });
        }
        if (seenIds.length)
          await db.update(jobs).set({ lastSeenAt: new Date(), archived: false }).where(inArray(jobs.id, seenIds));
        if (fresh.length) {
          // a concurrent refresh may have inserted the same job a moment ago: skip it, then look its id up
          const inserted = await db
            .insert(jobs)
            .values(fresh)
            .onConflictDoNothing()
            .returning({ id: jobs.id, hash: jobs.hash });
          added += inserted.length;
          for (const r of inserted) ids.set(r.hash, r.id);
          const missing = fresh.map(f => f.hash).filter(h => !ids.has(h));
          if (missing.length) {
            const late = await db
              .select({ id: jobs.id, hash: jobs.hash })
              .from(jobs)
              .where(inArray(jobs.hash, missing));
            for (const r of late) ids.set(r.hash, r.id);
          }
        }
      }
      return { ids, added, filled };
    },

    /** Titles of active jobs this user has no match for yet: the cheap first pass before scoring. */
    async unmatchedTitles(userId: string): Promise<{ id: string; title: string }[]> {
      return db
        .select({ id: jobs.id, title: jobs.title })
        .from(jobs)
        .leftJoin(jobMatches, and(eq(jobMatches.jobId, jobs.id), eq(jobMatches.userId, userId)))
        .where(and(eq(jobs.archived, false), isNull(jobMatches.jobId)));
    },

    /** Fills fields a stored job lacks (see gapsToFill). */
    async fillJob(id: string, patch: Partial<typeof jobs.$inferInsert>): Promise<void> {
      await db.update(jobs).set(patch).where(eq(jobs.id, id));
    },

    async jobsByIds(ids: string[]): Promise<JobRow[]> {
      const out: JobRow[] = [];
      for (const part of chunks(ids, 500)) {
        out.push(
          ...(await db
            .select(jobColumns)
            .from(jobs)
            .innerJoin(companies, eq(companies.id, jobs.companyId))
            .where(inArray(jobs.id, part))),
        );
      }
      return out;
    },

    /** Active job ids this user has a match for, in id order from `after` (for rescoring in batches). */
    async matchedJobIds(userId: string, after: string | null, limit: number): Promise<string[]> {
      const rows = await db
        .select({ id: jobMatches.jobId })
        .from(jobMatches)
        .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
        .where(
          and(
            eq(jobMatches.userId, userId),
            eq(jobs.archived, false),
            after ? sql`${jobMatches.jobId} > ${after}` : undefined,
          ),
        )
        .orderBy(jobMatches.jobId)
        .limit(limit);
      return rows.map(r => r.id);
    },

    /** Archives jobs that are old or have not been seen in a while. Shortlisted ones stay visible (see list). */
    async archiveStale(now: Date): Promise<number> {
      const day = 86_400_000;
      const rows = await db
        .update(jobs)
        .set({ archived: true })
        .where(
          and(
            eq(jobs.archived, false),
            or(
              lt(sql`coalesce(${jobs.postedAt}, ${jobs.createdAt})`, new Date(now.getTime() - MAX_JOB_AGE_MS)),
              lt(jobs.lastSeenAt, new Date(now.getTime() - 21 * day)),
            ),
          ),
        )
        .returning({ id: jobs.id });
      return rows.length;
    },

    /* ---------- matches ---------- */

    /** Insert or refresh scores; the user's status (shortlisted / dismissed) is never touched here. */
    async upsertMatches(userId: string, rows: { jobId: string; result: MatchResult }[]): Promise<void> {
      for (const part of chunks(rows)) {
        await db
          .insert(jobMatches)
          .values(
            part.map(({ jobId, result: r }) => ({
              userId,
              jobId,
              score: r.score,
              bucket: r.bucket,
              reasons: r.reasons,
              matchedSkills: r.matchedSkills,
              missingSkills: r.missingSkills,
            })),
          )
          .onConflictDoUpdate({
            target: [jobMatches.userId, jobMatches.jobId],
            set: {
              score: sql`excluded.score`,
              bucket: sql`excluded.bucket`,
              reasons: sql`excluded.reasons`,
              matchedSkills: sql`excluded.matched_skills`,
              missingSkills: sql`excluded.missing_skills`,
              updatedAt: new Date(),
            },
          });
      }
    },

    async list(
      userId: string,
      q: JobListQuery,
      opts: { hideEmailed: boolean },
    ): Promise<{ rows: ListedRow[]; nextCursor: string | null; total: number }> {
      const filters: (SQL | undefined)[] = [
        eq(jobMatches.userId, userId),
        notBlocked(userId),
        opts.hideEmailed ? notEmailed(userId) : undefined,
        or(eq(jobs.archived, false), eq(jobMatches.status, 'shortlisted')),
        q.bucket?.length ? inArray(jobMatches.bucket, q.bucket) : undefined,
        // dismissed jobs are hidden unless asked for
        q.status?.length ? inArray(jobMatches.status, q.status) : inArray(jobMatches.status, ['new', 'shortlisted']),
        q.mode?.length ? inArray(jobs.workMode, q.mode) : undefined,
        q.q
          ? sql`(${jobs.title} ilike ${`%${escapeLike(q.q)}%`} or ${companies.name} ilike ${`%${escapeLike(q.q)}%`})`
          : undefined,
        q.city ? sql`${jobs.location} ilike ${`%${escapeLike(q.city)}%`}` : undefined,
      ];
      const where = and(...filters);

      const recent = q.sort === 'recent';
      const sortKey = recent ? sql`coalesce(${jobs.postedAt}, ${jobs.createdAt})` : sql`${jobMatches.score}`;
      const cursor = decodeCursor(q.cursor);
      const after = cursor
        ? recent
          ? sql`(${sortKey}, ${jobs.id}) < (${new Date(String(cursor.k)).toISOString()}::timestamptz, ${cursor.id}::uuid)`
          : sql`(${sortKey}, ${jobs.id}) < (${Number(cursor.k)}, ${cursor.id}::uuid)`
        : undefined;

      const [page, [count]] = await Promise.all([
        db
          .select({ job: jobColumns, match: jobMatches, sortKey: sql<string | number>`${sortKey}` })
          .from(jobMatches)
          .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
          .innerJoin(companies, eq(companies.id, jobs.companyId))
          .where(and(where, after))
          .orderBy(desc(sortKey), desc(jobs.id))
          .limit(q.limit + 1),
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(jobMatches)
          .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
          .innerJoin(companies, eq(companies.id, jobs.companyId))
          .where(where),
      ]);
      const more = page.length > q.limit;
      const rows = page.slice(0, q.limit);
      const last = rows.at(-1);
      const k = last ? (recent ? new Date(last.sortKey).toISOString() : Number(last.sortKey)) : 0;
      return {
        rows: rows.map(r => ({ job: r.job, match: r.match })),
        nextCursor: more && last ? encodeCursor({ k, id: last.job.id }) : null,
        total: count?.n ?? 0,
      };
    },

    async get(userId: string, jobId: string): Promise<ListedRow | null> {
      const [row] = await db
        .select({ job: jobColumns, match: jobMatches })
        .from(jobMatches)
        .innerJoin(jobs, eq(jobs.id, jobMatches.jobId))
        .innerJoin(companies, eq(companies.id, jobs.companyId))
        .where(and(eq(jobMatches.userId, userId), eq(jobMatches.jobId, jobId)))
        .limit(1);
      return row ?? null;
    },

    /** Where the user stands with a company: blocked or not, and how many emails still wait to go to it. */
    async companyState(userId: string, companyId: string): Promise<{ blocked: boolean; waiting: number }> {
      const [blocked, [waiting]] = await Promise.all([
        db
          .select({ companyId: blockedCompanies.companyId })
          .from(blockedCompanies)
          .where(and(eq(blockedCompanies.userId, userId), eq(blockedCompanies.companyId, companyId))),
        db
          .select({ n: count() })
          .from(outboundEmails)
          .where(
            and(
              eq(outboundEmails.userId, userId),
              eq(outboundEmails.companyId, companyId),
              inArray(outboundEmails.status, ['draft', 'queued']),
            ),
          ),
      ]);
      return { blocked: blocked.length > 0, waiting: waiting?.n ?? 0 };
    },

    async blockedCompanyIds(userId: string): Promise<Set<string>> {
      const rows = await db
        .select({ id: blockedCompanies.companyId })
        .from(blockedCompanies)
        .where(eq(blockedCompanies.userId, userId));
      return new Set(rows.map(r => r.id));
    },

    async setAiScore(userId: string, jobId: string, score: number, reason: string): Promise<void> {
      await db
        .update(jobMatches)
        .set({ aiScore: score, aiReason: reason, aiScoredAt: new Date() })
        .where(and(eq(jobMatches.userId, userId), eq(jobMatches.jobId, jobId)));
    },

    /** shortlist / dismiss remember the previous status; undo restores it. */
    async setStatus(userId: string, jobId: string, action: 'shortlist' | 'dismiss' | 'undo'): Promise<boolean> {
      const now = new Date();
      const next: Partial<typeof jobMatches.$inferInsert> =
        action === 'undo'
          ? {
              status: sql`coalesce(${jobMatches.previousStatus}, 'new')` as unknown as MatchStatus,
              previousStatus: null,
              statusChangedAt: now,
            }
          : {
              status: action === 'shortlist' ? 'shortlisted' : 'dismissed',
              previousStatus: sql`${jobMatches.status}` as unknown as MatchStatus,
              statusChangedAt: now,
            };
      const rows = await db
        .update(jobMatches)
        .set(next)
        .where(and(eq(jobMatches.userId, userId), eq(jobMatches.jobId, jobId)))
        .returning({ jobId: jobMatches.jobId });
      return rows.length > 0;
    },

    /* ---------- refresh runs & locks ---------- */

    async recordRun(userId: string, trigger: 'manual' | 'schedule', result: RefreshResult): Promise<void> {
      await db.insert(refreshRuns).values({ userId, trigger, result });
    },

    /** The latest refresh runs, newest first (each source's latest outcome is found in these). */
    async recentRuns(userId: string, limit: number): Promise<{ at: Date; result: RefreshResult }[]> {
      return db
        .select({ at: refreshRuns.createdAt, result: refreshRuns.result })
        .from(refreshRuns)
        .where(eq(refreshRuns.userId, userId))
        .orderBy(desc(refreshRuns.createdAt))
        .limit(limit);
    },

    async lastRun(userId: string): Promise<{ at: Date; trigger: string; result: RefreshResult } | null> {
      const [row] = await db
        .select({ at: refreshRuns.createdAt, trigger: refreshRuns.trigger, result: refreshRuns.result })
        .from(refreshRuns)
        .where(eq(refreshRuns.userId, userId))
        .orderBy(desc(refreshRuns.createdAt))
        .limit(1);
      return row ?? null;
    },

    /** Users with a profile whose last refresh is older than `before` (or who never refreshed). */
    async usersDueForRefresh(before: Date): Promise<string[]> {
      const recent = db
        .select({ one: sql`1` })
        .from(refreshRuns)
        .where(and(eq(refreshRuns.userId, profiles.userId), gt(refreshRuns.createdAt, before)));
      const rows = await db.select({ userId: profiles.userId }).from(profiles).where(notExists(recent));
      return rows.map(r => r.userId);
    },

    /* ---------- company website scan ---------- */

    async siteScan(userId: string): Promise<SiteScanRow | null> {
      const [row] = await db.select().from(siteScans).where(eq(siteScans.userId, userId));
      if (!row) return null;
      const [read] = await db
        .select({
          done: sql<number>`count(*)::int`,
          failed: sql<number>`(count(*) filter (where ${siteChecks.status} = 'failed'))::int`,
        })
        .from(siteChecks)
        .where(and(eq(siteChecks.userId, userId), gte(siteChecks.checkedAt, row.startedAt)));
      return { ...row, done: read?.done ?? 0, failed: read?.failed ?? 0 };
    },

    /** Starts a new scan; the time of the last complete one is kept. */
    async beginSiteScan(userId: string, startedAt: Date, total: number): Promise<SiteScanRow> {
      const [row] = await db
        .insert(siteScans)
        .values({ userId, startedAt, total })
        .onConflictDoUpdate({ target: siteScans.userId, set: { startedAt, total, added: 0 } })
        .returning();
      return { ...row!, done: 0, failed: 0 };
    },

    async finishSiteScan(userId: string, finishedAt: Date, total: number): Promise<void> {
      await db.update(siteScans).set({ finishedAt, total }).where(eq(siteScans.userId, userId));
    },

    async siteChecks(userId: string): Promise<SiteCheckRow[]> {
      const { userId: _userId, ...columns } = getTableColumns(siteChecks);
      return db.select(columns).from(siteChecks).where(eq(siteChecks.userId, userId));
    },

    /** Saves how one site's read went, and counts the new jobs it gave. */
    async saveSiteCheck(userId: string, row: SiteCheckRow, added: number): Promise<void> {
      const { site: _site, ...result } = row;
      await db
        .insert(siteChecks)
        .values({ userId, ...row })
        .onConflictDoUpdate({ target: [siteChecks.userId, siteChecks.site], set: result });
      if (added)
        await db
          .update(siteScans)
          .set({ added: sql`${siteScans.added} + ${added}` })
          .where(eq(siteScans.userId, userId));
    },

    /** Users whose scan was cut short. */
    async unfinishedSiteScans(): Promise<string[]> {
      const rows = await db
        .select({ userId: siteScans.userId })
        .from(siteScans)
        .where(or(isNull(siteScans.finishedAt), lt(siteScans.finishedAt, siteScans.startedAt)));
      return rows.map(r => r.userId);
    },

    lockHeld: (name: string) => locks.held(name),
    claimLock: (name: string, holder: string, ttlMs: number) => locks.claim(name, holder, ttlMs),
    releaseLock: (name: string, holder: string) => locks.release(name, holder),
  };
}

export type JobsRepository = ReturnType<typeof createJobsRepository>;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, m => `\\${m}`);
