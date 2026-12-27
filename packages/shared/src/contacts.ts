import { z } from 'zod';

/* ---------- enums ---------- */

/** Where a contact came from. Discovery steps run in this order (manual and csv are added by the user). */
export const CONTACT_SOURCES = [
  'job_post',
  'website',
  'scraper',
  'hunter',
  'tomba',
  'snov',
  'apollo',
  'getprospect',
  'skrap',
  'leadmagic',
  'prospeo',
  'ai',
  'pattern',
  'manual',
  'csv',
] as const;
export type ContactSource = (typeof CONTACT_SOURCES)[number];

export const DISCOVERY_STEPS = [
  'job_post',
  'website',
  'scraper',
  'hunter',
  'tomba',
  'snov',
  'apollo',
  'getprospect',
  'skrap',
  'leadmagic',
  'prospeo',
  'ai',
  'pattern',
] as const;
export type DiscoveryStepName = (typeof DISCOVERY_STEPS)[number];

/** high: written by the company for hiring (job post, recruiter) · medium: a likely inbox · low: a guess */
export const CONFIDENCES = ['high', 'medium', 'low'] as const;
export type Confidence = (typeof CONFIDENCES)[number];

/* ---------- what the API returns ---------- */

export type ContactView = {
  id: string;
  companyId: string;
  company: string;
  name: string | null;
  role: string | null;
  email: string;
  source: ContactSource;
  confidence: Confidence;
  /** a provider verified the mailbox, or the user marked it */
  verified: boolean;
  /** the page or posting the email was read from */
  sourceUrl: string | null;
  createdAt: string;
};

export type DiscoveryStep = {
  step: DiscoveryStepName;
  /** cached: ran for this company recently, not repeated (saves API credits) */
  status: 'found' | 'none' | 'skipped' | 'cached' | 'error';
  found: number;
  note?: string;
};

export type DiscoveryResult = {
  companyId: string;
  company: string;
  domain: string | null;
  contacts: ContactView[];
  steps: DiscoveryStep[];
};

export type ContactListResponse = { contacts: ContactView[]; nextCursor: string | null };

export type ContactImportResult = { added: number; skipped: number; errors: { line: number; message: string }[] };

/* ---------- requests ---------- */

const domain = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^(?!-)[a-z0-9-]+(\.[a-z0-9-]+)+$/, 'Use a domain like acme.com')
  .max(253);

export const contactInputSchema = z.object({
  email: z.email().max(254).toLowerCase(),
  name: z.string().trim().min(1).max(120).optional(),
  role: z.string().trim().min(1).max(120).optional(),
  company: z.string().trim().min(1).max(200),
  domain: domain.optional(),
});
export type ContactInput = z.output<typeof contactInputSchema>;

/** CSV text with a header row: email (required), name, role, company (required), domain */
export const contactImportSchema = z.object({ csv: z.string().min(1).max(1_000_000) });

export const discoverSchema = z.object({
  /** run paid steps again even if they ran for this company in the last 30 days */
  force: z.boolean().default(false),
});

export const contactListQuerySchema = z.object({
  company: z.uuid().optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ContactListQuery = z.output<typeof contactListQuerySchema>;

/* ---------- email finders (discovery steps the user can turn off) ---------- */

/** Every step except reading the posting itself, which is free and always on. */
export const EMAIL_FINDERS = DISCOVERY_STEPS.filter(
  (s): s is Exclude<DiscoveryStepName, 'job_post'> => s !== 'job_post',
);
export type EmailFinder = (typeof EMAIL_FINDERS)[number];

export const emailFindersSchema = z.object({
  disabled: z.array(z.enum(EMAIL_FINDERS as [EmailFinder, ...EmailFinder[]])).max(EMAIL_FINDERS.length),
});
export type EmailFindersInput = z.infer<typeof emailFindersSchema>;

/** One finder with its on/off state and whether it can run now (`needs`: what is missing). */
export type EmailFinderStatus = {
  finder: EmailFinder;
  enabled: boolean;
  ready: boolean;
  needs: 'key' | 'ai' | 'scraper' | null;
  /** it fetches with Scrapy: the worker reads its pages, and Scrapy runs there */
  scrapy: boolean;
};

/* ---------- company inboxes ---------- */

/** Shared mailboxes worth checking at a company, best first: hiring ones, then general ones. */
export const COMPANY_INBOXES = [
  'hr',
  'careers',
  'jobs',
  'recruitment',
  'recruiting',
  'talent',
  'hiring',
  'people',
  'hello',
  'info',
  'contact',
  'sales',
  'support',
  'admin',
  'team',
  'office',
] as const;

/** Sources that show the address really exists on the web (not a guess). */
const SEEN_SOURCES: ReadonlySet<ContactSource> = new Set(['job_post', 'website', 'scraper']);

/**
 * Position of a contact among the company inboxes (0 = best), or -1 when it is not one. A shared mailbox counts
 * only when the mail server confirmed it or it was seen on the posting or the company's site: never a pure guess.
 */
export function companyInboxRank(c: { email: string; verified: boolean; source: ContactSource }): number {
  if (!c.verified && !SEEN_SOURCES.has(c.source)) return -1;
  return (COMPANY_INBOXES as readonly string[]).indexOf((c.email.split('@')[0] ?? '').toLowerCase());
}

/** Splits contacts into people and other contacts, and the company inboxes (hr@, careers@ first). */
export function splitCompanyInboxes<T extends { email: string; verified: boolean; source: ContactSource }>(
  contacts: T[],
): { others: T[]; inboxes: T[] } {
  const inboxes = contacts
    .filter(c => companyInboxRank(c) >= 0)
    .sort((a, b) => companyInboxRank(a) - companyInboxRank(b));
  const set = new Set(inboxes);
  return { others: contacts.filter(c => !set.has(c)), inboxes };
}
