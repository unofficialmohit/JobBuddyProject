import { createHash } from 'node:crypto';
import { companyKey, simplify } from '@core/modules/jobs/text';
import type { NormalizedJob } from '@core/modules/jobs/types';
import { normalizePlace } from '@core/modules/matching/location';

const MODE_WORDS =
  /\b(remote|hybrid|on ?site|onsite|in office|office|wfh|work from home|full ?time|part ?time|contract|permanent)\b/g;

/** Title key: no brackets, no work-mode or employment-type words. Seniority stays: a senior and a junior role are different jobs. */
const titleKey = (title: string) =>
  simplify(title.replace(/\([^)]*\)|\[[^\]]*\]/g, ' '))
    .replace(MODE_WORDS, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Location key: the first place named, with city aliases folded (Bengaluru = Bangalore). */
const locationKey = (location: string | null) => {
  const first = (location ?? '').split(/[,;|/]| - /)[0] ?? '';
  return normalizePlace(first.replace(/\([^)]*\)/g, ' '))
    .replace(MODE_WORDS, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

/** Same opening posted on several boards → same hash. */
export function canonicalJobHash(job: Pick<NormalizedJob, 'company' | 'title' | 'location'>): string {
  const key = [companyKey(job.company), titleKey(job.title), locationKey(job.location)].join('|');
  return createHash('sha256').update(key).digest('hex').slice(0, 32);
}

/** Source preference when the same job arrives twice: company ATS first (most complete, stable URLs), aggregators last. */
const SOURCE_RANK: Record<NormalizedJob['source'], number> = {
  manual: 0,
  greenhouse: 1,
  lever: 1,
  ashby: 1,
  workday: 1,
  workable: 1,
  pinpoint: 1,
  recruitee: 1,
  smartrecruiters: 1,
  teamtailor: 1,
  himalayas: 2,
  remotive: 2,
  jobicy: 2,
  remoteok: 3,
  weworkremotely: 3,
  arbeitnow: 3,
  hackernews: 3,
  getonbrd: 2,
  mycareersfuture: 2,
  builtin: 3,
  jobbank: 3,
  jobberman: 3,
  brightermonday: 3,
  adzuna: 4,
  careerjet: 4,
  careers: 2,
  wellfound: 3,
  naukri: 4,
  linkedin: 4,
  themuse: 2,
  devitjobs: 3,
  findwork: 3,
  jooble: 4,
};

/** Merge two copies of one job: keep the preferred source's identity and fill its gaps from the other copy. */
function mergeJobs(a: NormalizedJob, b: NormalizedJob): NormalizedJob {
  const [main, other] = SOURCE_RANK[a.source] <= SOURCE_RANK[b.source] ? [a, b] : [b, a];
  const hasSalary = main.salaryMin != null || main.salaryMax != null;
  return {
    ...main,
    location: main.location ?? other.location,
    workMode: main.workMode ?? other.workMode,
    description: main.description.length >= other.description.length * 0.6 ? main.description : other.description,
    ...(hasSalary
      ? {}
      : {
          salaryMin: other.salaryMin,
          salaryMax: other.salaryMax,
          salaryCurrency: other.salaryCurrency,
          salaryPeriod: other.salaryPeriod,
        }),
    postedAt:
      main.postedAt && other.postedAt
        ? main.postedAt < other.postedAt
          ? main.postedAt
          : other.postedAt
        : (main.postedAt ?? other.postedAt),
    ats: main.ats ?? other.ats,
    companyDomain: main.companyDomain ?? other.companyDomain,
  };
}

const OPEN_PLACE = /\b(remote|worldwide|anywhere|global(ly)?|flexible|work from home|wfh)\b/i;

/** A location that does not pin the job to one place: empty, remote or worldwide. */
const isOpenPlace = (location: string | null, workMode: NormalizedJob['workMode']) =>
  workMode === 'remote' || !location?.trim() || OPEN_PLACE.test(location) || locationKey(location) === '';

type Identity = Pick<NormalizedJob, 'title' | 'location' | 'workMode'>;

/** Same title, and the places agree: equal, or one side is remote/empty (then the other side's place is not a difference). */
export function sameOpening(a: Identity, b: Identity): boolean {
  if (titleKey(a.title) !== titleKey(b.title)) return false;
  return (
    isOpenPlace(a.location, a.workMode) ||
    isOpenPlace(b.location, b.workMode) ||
    locationKey(a.location) === locationKey(b.location)
  );
}

/** The stored job (of one company) that is the same opening as `job`, if any. */
export function findSameOpening<T extends Identity>(job: Identity, candidates: readonly T[]): T | null {
  return candidates.find(c => sameOpening(c, job)) ?? null;
}

type Stored = Pick<
  NormalizedJob,
  'location' | 'workMode' | 'salaryMin' | 'salaryMax' | 'salaryCurrency' | 'salaryPeriod' | 'description' | 'postedAt'
>;

/** Fields a stored job is missing that another source's copy of it has (null when there is nothing to add). */
export function gapsToFill(stored: Stored, other: Stored): Partial<Stored> | null {
  const patch: Partial<Stored> = {};
  if (!stored.location && other.location) patch.location = other.location;
  if (!stored.workMode && other.workMode) patch.workMode = other.workMode;
  if (stored.salaryMin == null && stored.salaryMax == null && (other.salaryMin != null || other.salaryMax != null)) {
    patch.salaryMin = other.salaryMin;
    patch.salaryMax = other.salaryMax;
    patch.salaryCurrency = other.salaryCurrency;
    patch.salaryPeriod = other.salaryPeriod;
  }
  if (stored.description.length < other.description.length * 0.6) patch.description = other.description;
  if (!stored.postedAt && other.postedAt) patch.postedAt = other.postedAt;
  return Object.keys(patch).length ? patch : null;
}

const DAY_MS = 86_400_000;
type Listing = Pick<NormalizedJob, 'source' | 'externalId' | 'postedAt'>;

/**
 * The company posted a stored opening again. On the board it is stored from, that is a later listing with its own id
 * (a board that only renews a listing's date keeps the id). From another board a later date may just be a copy of the
 * live listing, so it counts only when the opening had not been seen anywhere for days.
 */
export function isRepost(stored: Listing & { createdAt: Date; lastSeenAt: Date }, job: Listing): boolean {
  const posted = job.postedAt?.getTime();
  if (!posted || posted <= (stored.postedAt ?? stored.createdAt).getTime() + DAY_MS) return false;
  if (job.source === stored.source) return job.externalId !== stored.externalId;
  return posted > stored.lastSeenAt.getTime() + 3 * DAY_MS;
}

/** What a stored job takes from its new listing: the link and date always, the rest where the new one has it. */
export function repostPatch(stored: Pick<Stored, 'description'>, job: NormalizedJob) {
  const hasSalary = job.salaryMin != null || job.salaryMax != null;
  return {
    source: job.source,
    externalId: job.externalId,
    url: job.url,
    postedAt: job.postedAt,
    ...(job.description.length >= stored.description.length * 0.6 ? { description: job.description } : {}),
    ...(hasSalary
      ? {
          salaryMin: job.salaryMin,
          salaryMax: job.salaryMax,
          salaryCurrency: job.salaryCurrency,
          salaryPeriod: job.salaryPeriod,
        }
      : {}),
  };
}

/** Collapse duplicates inside one fetch batch: same company, same title, compatible places → one job. */
export function dedupeBatch(jobs: NormalizedJob[]): Map<string, NormalizedJob> {
  const groups = new Map<string, NormalizedJob[]>();
  for (const job of jobs) {
    const key = `${companyKey(job.company)}|${titleKey(job.title)}`;
    const group = groups.get(key) ?? [];
    const i = group.findIndex(g => sameOpening(g, job));
    if (i >= 0) group[i] = mergeJobs(group[i]!, job);
    else group.push(job);
    groups.set(key, group);
  }
  const out = new Map<string, NormalizedJob>();
  for (const job of [...groups.values()].flat()) {
    const hash = canonicalJobHash(job);
    const seen = out.get(hash);
    out.set(hash, seen ? mergeJobs(seen, job) : job);
  }
  return out;
}
