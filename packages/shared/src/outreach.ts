import { z } from 'zod';

/* ---------- enums ---------- */

/**
 * One row per message. Follow-ups are their own rows in the same thread (step 1, 2, …).
 * draft → queued (approved) → sending → sent → replied | bounced; failed / cancelled end a message early.
 */
export const EMAIL_STATUSES = [
  'draft',
  'queued',
  'sending',
  'sent',
  'replied',
  'bounced',
  'failed',
  'cancelled',
] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

export const EMAIL_EVENT_TYPES = [
  'approved',
  'sent',
  'retry',
  'failed',
  'replied',
  'bounced',
  'opted_out',
  'cancelled',
] as const;
export type EmailEventType = (typeof EMAIL_EVENT_TYPES)[number];

export const SUPPRESSION_REASONS = ['bounced', 'opt_out', 'manual'] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];

export const TEMPLATE_KINDS = ['initial', 'follow_up'] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

export const CAMPAIGN_STATUSES = ['active', 'paused'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];

/** Initial email + at most this many follow-ups. */
export const MAX_FOLLOW_UPS = 3;

/** Variables a template may use, written as {{name}}. */
export const TEMPLATE_VARIABLES = {
  firstName: 'Contact first name ("there" when unknown)',
  company: 'Company name',
  role: 'Job title',
  opener: 'One or two sentences on why you fit this job (written by AI when the campaign uses it)',
  mySkills: 'Your skills that this job asks for',
  matchReasons: 'Why the job matched your profile',
  resumeLine: '"My resume is attached." or your resume link, or nothing',
  resumeLink: 'Public link to your resume, if you set one',
  myName: 'Your name',
  signature: 'Your name, phone and links',
} as const;
export type TemplateVariable = keyof typeof TEMPLATE_VARIABLES;

const VARIABLE_RE = /\{\{\s*([a-zA-Z]+)\s*\}\}/g;

/** Unknown {{names}} in a template text. */
export function unknownVariables(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(VARIABLE_RE)) if (!(m[1]! in TEMPLATE_VARIABLES)) out.add(m[1]!);
  return [...out];
}

/* ---------- input schemas ---------- */

const knownVariables = (field: string) => (text: string, ctx: z.RefinementCtx) => {
  const unknown = unknownVariables(text);
  if (unknown.length) {
    ctx.addIssue({
      code: 'custom',
      path: [field],
      message: `Unknown variable: ${unknown.map(v => `{{${v}}}`).join(', ')}`,
    });
  }
};

export const templateInputSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    kind: z.enum(TEMPLATE_KINDS),
    /** follow-ups are sent as "Re: <first subject>" in the same thread, so theirs is ignored */
    subject: z.string().trim().max(200).default(''),
    body: z.string().trim().min(1).max(5000),
  })
  .superRefine((t, ctx) => {
    knownVariables('subject')(t.subject, ctx);
    knownVariables('body')(t.body, ctx);
    if (t.kind === 'initial' && !t.subject) {
      ctx.addIssue({ code: 'custom', path: ['subject'], message: 'Enter a subject' });
    }
  });
export type TemplateInput = z.input<typeof templateInputSchema>;

const campaignFields = {
  name: z.string().trim().min(1).max(80),
  templateId: z.uuid(),
  /** follow-up templates in order; the gaps between them come from the sending rules */
  followUpTemplateIds: z.array(z.uuid()).max(MAX_FOLLOW_UPS).default([]),
  attachResume: z.boolean().default(true),
  /** the resume this campaign sends; none means the default resume */
  resumeId: z.uuid().nullable().default(null),
  /** write each opener with the AI provider from settings */
  useAi: z.boolean().default(false),
};
export const campaignInputSchema = z.object(campaignFields);
export type CampaignInput = z.input<typeof campaignInputSchema>;

export const campaignUpdateSchema = z
  .object({
    name: campaignFields.name,
    templateId: campaignFields.templateId,
    followUpTemplateIds: z.array(z.uuid()).max(MAX_FOLLOW_UPS),
    attachResume: z.boolean(),
    resumeId: z.uuid().nullable(),
    useAi: z.boolean(),
    status: z.enum(CAMPAIGN_STATUSES),
  })
  .partial();
export type CampaignUpdate = z.infer<typeof campaignUpdateSchema>;

/** One draft per job: to the given contact, or the best contact found for the job's company. */
export const draftRequestSchema = z.object({
  items: z
    .array(z.object({ jobId: z.uuid(), contactId: z.uuid().optional() }))
    .min(1)
    .max(100),
});
export type DraftRequest = z.infer<typeof draftRequestSchema>;

export const emailUpdateSchema = z
  .object({
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(10_000),
  })
  .partial()
  .refine(u => u.subject !== undefined || u.body !== undefined, { message: 'Nothing to change' });
export type EmailUpdate = z.infer<typeof emailUpdateSchema>;

/** Approve drafts by id (an initial email approves its follow-ups too) or every draft of a campaign. */
/** A campaign a job is in, through a first email that is not cancelled or failed. A job may be in several. */
export type JobCampaign = {
  campaignId: string;
  campaignName: string;
  emailId: string;
  toEmail: string;
  status: EmailStatus;
};

export const approveSchema = z
  .object({ ids: z.array(z.uuid()).min(1).max(500).optional(), campaignId: z.uuid().optional() })
  .refine(a => !!a.ids !== !!a.campaignId, { message: 'Send either ids or campaignId' });
export type ApproveInput = z.infer<typeof approveSchema>;

const csvOf = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .optional()
    .transform(s => (s ? s.split(',').map(v => v.trim()) : []))
    .pipe(z.array(z.enum(values)));

export const emailListQuerySchema = z.object({
  status: csvOf(EMAIL_STATUSES),
  campaignId: z.uuid().optional(),
  cursor: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type EmailListQuery = z.infer<typeof emailListQuerySchema>;

export const suppressionInputSchema = z.object({ email: z.email().trim().toLowerCase() });

export const resumeUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  /** PDF bytes, base64; resumes are small, 2 MB at most */
  contentBase64: z.base64().max(2_800_000),
  /** a public link to the same resume, for {{resumeLink}} */
  publicLink: z.url().max(300).optional(),
  /** plain text of the resume, used by the AI opener (the client can extract it) */
  text: z.string().max(50_000).optional(),
});
export type ResumeUpload = z.infer<typeof resumeUploadSchema>;

/** A new resume: the upload plus a label. */
export const resumeCreateSchema = resumeUploadSchema.extend({
  name: z.string().trim().min(1).max(60).optional(),
});
export type ResumeCreate = z.infer<typeof resumeCreateSchema>;

export const resumeRenameSchema = z.object({ name: z.string().trim().min(1).max(60) });

/* ---------- what the API returns ---------- */

export type TemplateView = {
  id: string;
  name: string;
  kind: TemplateKind;
  subject: string;
  body: string;
  createdAt: string;
  updatedAt: string;
};

export type CampaignView = {
  id: string;
  name: string;
  status: CampaignStatus;
  templateId: string;
  followUpTemplateIds: string[];
  attachResume: boolean;
  /** the campaign's own resume, null when it uses the default */
  resumeId: string | null;
  /** the resume actually sent: the campaign's, else the default; null when the user has none */
  resumeName: string | null;
  useAi: boolean;
  createdAt: string;
  /** emails per status (initial emails and follow-ups) */
  counts: Partial<Record<EmailStatus, number>>;
  /** threads per status of their first email; `threads.draft` is what waits in Review */
  threads: Partial<Record<EmailStatus, number>>;
};

export type EmailView = {
  id: string;
  threadId: string;
  /** null for an email sent straight from a job */
  campaignId: string | null;
  campaign: string | null;
  step: number;
  to: string;
  contact: { id: string; name: string | null; role: string | null } | null;
  companyId: string;
  company: string;
  job: { id: string; title: string } | null;
  subject: string;
  body: string;
  status: EmailStatus;
  scheduledAt: string | null;
  sentAt: string | null;
  error: string | null;
  attempts: number;
  /** the resume file attached when it was sent */
  attachmentName: string | null;
  /** when the latest answer in its thread came in (automatic answers do not count) */
  repliedAt: string | null;
  createdAt: string;
};

export type EmailEventView = { type: EmailEventType; detail: Record<string, unknown>; at: string };
export type EmailDetail = EmailView & { events: EmailEventView[] };

export type EmailListResponse = { emails: EmailView[]; nextCursor: string | null };

export type DraftResult = {
  /** initial drafts made (their follow-ups are drafted with them) */
  created: EmailView[];
  skipped: { jobId: string; contactId?: string; reason: string }[];
  /** drafted anyway, but worth a look (the address was emailed before) */
  warnings: { jobId: string; reason: string }[];
  /** the AI could not write an opener for these, so the built-in opener was used */
  aiFallbacks: number;
};

export type SuppressionView = { email: string; reason: SuppressionReason; createdAt: string };

/** What a resume says about its owner, read by AI or by patterns. Only what the resume states; empty when it does not. */
export type ResumeData = {
  name: string;
  email: string;
  phone: string;
  location: string;
  links: { linkedin: string; github: string; portfolio: string };
  currentCompany: string;
  /** job titles this person could hold next, in the words postings use, most likely first */
  designations: string[];
  skills: string[];
  experienceMonths: number | null;
  cities: string[];
  /** two sentences: the role and seniority the resume points to */
  summary: string;
};

/** Profile fields filled from the resume, for the user to check before saving. */
export type ResumeParseResult = { data: ResumeData; source: 'ai' | 'patterns' };

export type ResumeView = {
  id: string;
  name: string;
  isDefault: boolean;
  fileName: string;
  sizeBytes: number;
  publicLink: string | null;
  hasText: boolean;
  createdAt: string;
};

export type DashboardSummary = {
  today: { sent: number; limit: number; remaining: number; replies: number; bounces: number };
  /** threads waiting for review (first-email drafts; their follow-ups are approved with them) */
  drafts: number;
  /** emails approved and waiting to be sent, follow-ups included */
  queued: number;
  campaigns: { id: string; name: string; drafted: number; sent: number; replied: number; bounced: number }[];
};

/* ---------- emails sent straight from a job ---------- */

/** Prefill an email for one job: to a saved contact or any address, with a resume and a template. */
export const composeRequestSchema = z
  .object({
    contactId: z.uuid().optional(),
    to: z.email().trim().toLowerCase().optional(),
    /** omit for the default resume */
    resumeId: z.uuid().optional(),
    /** omit for the first initial-email template */
    templateId: z.uuid().optional(),
  })
  .refine(r => !!r.contactId !== !!r.to, { message: 'Pick a contact or type an address', path: ['to'] });
export type ComposeRequest = z.infer<typeof composeRequestSchema>;

export type ComposedEmail = {
  to: string;
  contactId: string | null;
  subject: string;
  body: string;
  resumeId: string | null;
  /** things to know before sending: the address or company was emailed before */
  warnings: string[];
  /** the AI could not write the opener, so the built-in one was used */
  aiFallback: boolean;
};

/** Rewrite a drafted email with AI: clearer and more natural, same facts. */
export const rephraseSchema = z.object({
  subject: z.string().trim().min(1).max(300),
  body: z.string().trim().min(1).max(10000),
});
export type RephraseInput = z.infer<typeof rephraseSchema>;

/** An address that already got an email (the latest first email to it). */
export type EmailedAddress = { email: string; at: string };

/** Send one email for a job right now, outside any campaign. */
export const directSendSchema = z.object({
  to: z.email().trim().toLowerCase(),
  contactId: z.uuid().optional(),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(10_000),
  /** the resume to attach; null sends no attachment */
  resumeId: z.uuid().nullable(),
});
export type DirectSendInput = z.infer<typeof directSendSchema>;
