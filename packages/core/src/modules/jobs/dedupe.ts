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
  himalayas: 2,
  remotive: 2,
  jobicy: 2,
  remoteok: 3,
  weworkremotely: 3,
  arbeitnow: 3,
  hackernews: 3,
  adzuna: 4,
  careerjet: 4,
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

/** Collapse duplicates inside one fetch batch. */
export function dedupeBatch(jobs: NormalizedJob[]): Map<string, NormalizedJob> {
  const out = new Map<string, NormalizedJob>();
  for (const job of jobs) {
    const hash = canonicalJobHash(job);
    const seen = out.get(hash);
    out.set(hash, seen ? mergeJobs(seen, job) : job);
  }
  return out;
}
