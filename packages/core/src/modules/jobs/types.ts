import type { JobSource, WorkMode } from '@jobbuddy/shared';
import type { Http } from '@core/modules/jobs/http';

/** One job as every source must return it, before dedupe and storage. */
export type NormalizedJob = {
  source: JobSource;
  /** the source's own id, or the canonical URL when it has none */
  externalId: string;
  company: string;
  title: string;
  location: string | null;
  workMode: WorkMode | null;
  salaryMin: number | null;
  salaryMax: number | null;
  salaryCurrency: string | null;
  salaryPeriod: 'month' | 'year' | null;
  /** plain text */
  description: string;
  url: string;
  postedAt: Date | null;
  /** board info, so the company row can remember where its jobs live */
  ats?: { type: AtsType; slug: string };
  companyDomain?: string | null;
};

/** What the user is looking for, derived from their profile. */
type SearchQuery = {
  designations: string[];
  skills: string[];
  /** ISO-2, lowercase */
  country: string;
  cities: string[];
  workModes: WorkMode[];
};

/** A company job board on an ATS. slug: greenhouse/lever/ashby board token; workday "tenant/wdN/site". */
export type Board = { type: AtsType; slug: string; company: string; domain: string | null };

export type AtsType = 'greenhouse' | 'lever' | 'ashby' | 'workday';

export type SourceContext = {
  http: Http;
  query: SearchQuery;
  /** company boards to scan (ATS sources only) */
  boards: Board[];
  /** cheap title pre-filter; sources use it to skip detail calls for unrelated openings */
  relevant: (title: string) => boolean;
  /** resolved provider keys (user override, then .env) */
  keys: Record<string, Record<string, string>>;
  log: (msg: string) => void;
};

export type JobSourceAdapter = {
  name: JobSource;
  /** false when a required API key is missing: the source is skipped, not failed */
  enabled: (ctx: SourceContext) => boolean;
  fetchJobs: (ctx: SourceContext) => Promise<NormalizedJob[]>;
};
