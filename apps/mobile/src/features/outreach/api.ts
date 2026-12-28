import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApproveInput,
  CampaignInput,
  CampaignUpdate,
  CampaignView,
  Conversation,
  DashboardSummary,
  DraftRequest,
  DraftResult,
  EmailDetail,
  EmailListResponse,
  EmailStatus,
  EmailUpdate,
  EmailView,
  MailMessage,
  ReplyInput,
  SuppressionView,
  TemplateInput,
  TemplateView,
} from '@jobbuddy/shared';
import { api, SLOW_TIMEOUT_MS } from '@mobile/api/client';
import { qk } from '@mobile/api/keys';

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
const OUTREACH_KEYS = [qk.campaigns, qk.emails(), qk.summary, qk.conversation(), ['email'], ['job']] as const;
export function useOutreachMutation<I, O>(fn: (input: I) => Promise<O>, { sends = false } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      // the job lists may leave out emailed jobs; not waited for, so what is on screen finishes first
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

export const useEmail = (id: string | null) =>
  useQuery({
    queryKey: qk.email(id ?? ''),
    enabled: !!id,
    queryFn: async () => (await api<{ email: EmailDetail }>(`/emails/${id}`)).email,
  });

export const useEditEmail = () =>
  useOutreachMutation(
    async ({ id, update }: { id: string; update: EmailUpdate }) =>
      (await api<{ email: EmailView }>(`/emails/${id}`, { method: 'PATCH', body: update })).email,
  );

export const useRewriteEmail = () =>
  useOutreachMutation(
    async (id: string) =>
      (await api<{ email: EmailView }>(`/emails/${id}/rewrite`, { method: 'POST', timeoutMs: SLOW_TIMEOUT_MS })).email,
  );

export const useApprove = () =>
  useOutreachMutation((input: ApproveInput) =>
    api<{ approved: number }>('/emails/approve', { method: 'POST', body: input }),
  );

/** Sends an approved (queued) email now instead of at its scheduled time. */
export const useSendNow = () =>
  useOutreachMutation(
    async (id: string) =>
      (await api<{ email: EmailDetail }>(`/emails/${id}/send-now`, { method: 'POST', timeoutMs: SLOW_TIMEOUT_MS }))
        .email,
    { sends: true },
  );

export const useCancelEmail = () =>
  useOutreachMutation(
    async (id: string) => (await api<{ email: EmailView }>(`/emails/${id}/cancel`, { method: 'POST' })).email,
  );

/* ---------- conversations ---------- */

/** A job, or an email: that opens the conversation of its job. */
export type ConversationSource = { jobId: string } | { emailId: string };

/** Every email sent and received about one job. New answers show within a minute. */
export const useConversation = (source: ConversationSource) =>
  useQuery({
    queryKey: qk.conversation(source),
    refetchInterval: 60_000,
    queryFn: async () => {
      const path = 'jobId' in source ? `/jobs/${source.jobId}` : `/emails/${source.emailId}`;
      return (await api<{ conversation: Conversation }>(`${path}/conversation`)).conversation;
    },
  });

/** Answers in the thread of an email, now. */
export const useReply = (emailId: string) =>
  useOutreachMutation(
    async (input: ReplyInput) =>
      (
        await api<{ message: MailMessage }>(`/emails/${emailId}/reply`, {
          method: 'POST',
          body: input,
          timeoutMs: SLOW_TIMEOUT_MS,
        })
      ).message,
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
