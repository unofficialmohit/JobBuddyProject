'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApproveInput,
  CampaignInput,
  CampaignUpdate,
  CampaignView,
  ComposeRequest,
  ComposedEmail,
  Conversation,
  DirectSendInput,
  DashboardSummary,
  DraftRequest,
  DraftResult,
  EmailDetail,
  EmailedAddress,
  EmailListResponse,
  EmailStatus,
  EmailUpdate,
  EmailView,
  JobCampaign,
  MailMessage,
  RephraseInput,
  ReplyInput,
  ResumeMatch,
  SuppressionView,
  TemplateInput,
  TemplateView,
} from '@jobbuddy/shared';
import { api } from '@web/lib/api';
import { qk } from '@web/lib/query-keys';

/* ---------- templates ---------- */

export const useTemplates = () =>
  useQuery({
    queryKey: qk.templates,
    queryFn: async () => (await api<{ templates: TemplateView[] }>('/templates')).templates,
  });

export function useSaveTemplate() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id?: string; input: TemplateInput }) =>
      (
        await api<{ template: TemplateView }>(id ? `/templates/${id}` : '/templates', {
          method: id ? 'PUT' : 'POST',
          body: input,
        })
      ).template,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.templates }),
  });
}

export function useDeleteTemplate() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/templates/${id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: qk.templates }),
  });
}

/* ---------- campaigns ---------- */

export const useCampaigns = () =>
  useQuery({
    queryKey: qk.campaigns,
    queryFn: async () => (await api<{ campaigns: CampaignView[] }>('/campaigns')).campaigns,
  });

export function useSaveCampaign() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (args: { id: string; input: CampaignUpdate } | { id?: undefined; input: CampaignInput }) =>
      (
        await api<{ campaign: CampaignView }>(args.id ? `/campaigns/${args.id}` : '/campaigns', {
          method: args.id ? 'PATCH' : 'POST',
          body: args.input,
        })
      ).campaign,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.campaigns }),
  });
}

/** Everything that shows email counts or lists. */
const OUTREACH_KEYS = [
  qk.campaigns,
  qk.emails(),
  qk.summary,
  ['job-campaigns'],
  ['job-emailed'],
  qk.conversation(),
] as const;
function useOutreachMutation<I, O>(fn: (input: I) => Promise<O>, { sends = false } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      // the list may leave out emailed jobs. Not waited for: the job on screen can be one of them, and what is open
      // on it has to finish first
      if (sends) void client.invalidateQueries({ queryKey: qk.jobs() });
      return Promise.all(OUTREACH_KEYS.map(queryKey => client.invalidateQueries({ queryKey })));
    },
  });
}

export const useDraft = () =>
  useOutreachMutation(
    async ({ campaignId, request }: { campaignId: string; request: DraftRequest }) =>
      (await api<{ result: DraftResult }>(`/campaigns/${campaignId}/drafts`, { method: 'POST', body: request })).result,
  );

/** The campaigns a job is in (it may be in several). */
export const useJobCampaigns = (jobId: string) =>
  useQuery({
    queryKey: qk.jobCampaigns(jobId),
    queryFn: async () => (await api<{ campaigns: JobCampaign[] }>(`/jobs/${jobId}/campaigns`)).campaigns,
  });

/** A job, or an email: that opens the conversation of its job. */
export type ConversationSource = { jobId: string } | { emailId: string };

/** Every email sent and received about one job. `live` looks for new answers every minute. */
export const useConversation = (source: ConversationSource | null, { live = false } = {}) =>
  useQuery({
    queryKey: qk.conversation(source ?? {}),
    enabled: !!source,
    refetchInterval: live ? 60_000 : false,
    queryFn: async () => {
      const path = 'jobId' in source! ? `/jobs/${source.jobId}` : `/emails/${source!.emailId}`;
      return (await api<{ conversation: Conversation }>(`${path}/conversation`)).conversation;
    },
  });

/** Answers in the thread of an email, now. */
export const useReply = (emailId: string) =>
  useOutreachMutation(
    async (input: ReplyInput) =>
      (await api<{ message: MailMessage }>(`/emails/${emailId}/reply`, { method: 'POST', body: input })).message,
  );

/** Prefill a direct email for a job. Nothing is saved. */
export const useComposeEmail = (jobId: string) =>
  useMutation({
    mutationFn: async (request: ComposeRequest) =>
      (await api<{ email: ComposedEmail }>(`/jobs/${jobId}/compose`, { method: 'POST', body: request })).email,
  });

/** Has the user's AI write a drafted email in other words. */
export const useRephraseEmail = (jobId: string) =>
  useMutation({
    mutationFn: async (input: RephraseInput) =>
      (await api<{ email: RephraseInput }>(`/jobs/${jobId}/rephrase`, { method: 'POST', body: input })).email,
  });

/** Send one email for a job right now, outside any campaign. */
export const useSendDirect = (jobId: string) =>
  useOutreachMutation(
    async (input: DirectSendInput) =>
      (await api<{ email: EmailDetail }>(`/jobs/${jobId}/send`, { method: 'POST', body: input })).email,
    { sends: true },
  );

/** Send an approved, waiting email now instead of at its scheduled time. */
export const useSendNow = () =>
  useOutreachMutation(
    async (id: string) => (await api<{ email: EmailDetail }>(`/emails/${id}/send-now`, { method: 'POST' })).email,
    { sends: true },
  );

/** Addresses at this job's company that were emailed before, for "already emailed" labels. */
export const useJobEmailed = (jobId: string) =>
  useQuery({
    queryKey: qk.jobEmailed(jobId),
    queryFn: async () => (await api<{ emailed: EmailedAddress[] }>(`/jobs/${jobId}/emailed`)).emailed,
  });

/** The saved resume matches for one job: the last successful check per resume. */
export const useResumeMatches = (jobId: string) =>
  useQuery({
    queryKey: qk.resumeMatches(jobId),
    queryFn: async () => (await api<{ matches: ResumeMatch[] }>(`/jobs/${jobId}/resume-matches`)).matches,
  });

/** What one resume is missing for one job. Runs only on demand; a successful answer is saved on the server. */
export const useResumeMatch = (jobId: string, resumeId: string) =>
  useQuery({
    queryKey: qk.resumeMatch(jobId, resumeId),
    enabled: false,
    retry: false,
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: async () =>
      (await api<{ match: ResumeMatch }>(`/jobs/${jobId}/resume-match`, { method: 'POST', body: { resumeId } })).match,
  });

/* ---------- emails ---------- */

export type EmailFilters = { status: EmailStatus[]; campaignId?: string };

export const useEmails = (filters: EmailFilters, enabled = true) =>
  useInfiniteQuery({
    queryKey: qk.emails(filters),
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api<EmailListResponse>('/emails', { query: { ...filters, cursor: pageParam, limit: 100 } }),
    getNextPageParam: last => last.nextCursor ?? undefined,
  });

export const useEditEmail = () =>
  useOutreachMutation(
    async ({ id, update }: { id: string; update: EmailUpdate }) =>
      (await api<{ email: EmailView }>(`/emails/${id}`, { method: 'PATCH', body: update })).email,
  );

export const useRewriteEmail = () =>
  useOutreachMutation(
    async (id: string) => (await api<{ email: EmailView }>(`/emails/${id}/rewrite`, { method: 'POST' })).email,
  );

export const useApprove = () =>
  useOutreachMutation((input: ApproveInput) =>
    api<{ approved: number }>('/emails/approve', { method: 'POST', body: input }),
  );

export const useCancelEmail = () =>
  useOutreachMutation(
    async (id: string) => (await api<{ email: EmailView }>(`/emails/${id}/cancel`, { method: 'POST' })).email,
  );

/* ---------- suppressions and summary ---------- */

export const useSuppressions = () =>
  useQuery({
    queryKey: qk.suppressions,
    queryFn: async () => (await api<{ suppressions: SuppressionView[] }>('/suppressions')).suppressions,
  });

export function useSuppress() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ email, remove }: { email: string; remove?: boolean }) =>
      remove
        ? api<void>(`/suppressions/${encodeURIComponent(email)}`, { method: 'DELETE' })
        : api<unknown>('/suppressions', { method: 'POST', body: { email } }),
    onSuccess: () =>
      Promise.all([qk.suppressions, qk.emails()].map(queryKey => client.invalidateQueries({ queryKey }))),
  });
}

export const useSummary = () =>
  useQuery({
    queryKey: qk.summary,
    queryFn: async () => (await api<{ summary: DashboardSummary }>('/dashboard/summary')).summary,
    refetchInterval: 60_000,
  });
