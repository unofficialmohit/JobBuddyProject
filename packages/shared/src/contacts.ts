import { z } from 'zod';

/* ---------- enums ---------- */

/** Where a contact came from. Discovery steps run in this order (manual and csv are added by the user). */
export const CONTACT_SOURCES = [
  'job_post',
  'website',
  'hunter',
  'tomba',
  'snov',
  'apollo',
  'getprospect',
  'pattern',
  'manual',
  'csv',
] as const;
export type ContactSource = (typeof CONTACT_SOURCES)[number];

export const DISCOVERY_STEPS = [
  'job_post',
  'website',
  'hunter',
  'tomba',
  'snov',
  'apollo',
  'getprospect',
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
