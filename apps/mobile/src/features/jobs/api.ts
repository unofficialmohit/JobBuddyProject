import { useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  JobSourcesInput,
  JobSourceStatus,
  AiFit,
  ContactView,
  DiscoveryResult,
  ImportJobInput,
  JobCampaign,
  JobDetail,
  JobListResponse,
  JobView,
  MatchAction,
  MatchBucket,
  MatchStatus,
  RefreshResult,
  WorkMode,
} from '@jobbuddy/shared';
import { api, SLOW_TIMEOUT_MS } from '@mobile/api/client';
import { qk } from '@mobile/api/keys';

export type JobFilters = {
  bucket: MatchBucket[];
  status: MatchStatus[];
  mode: WorkMode[];
  q: string;
  sort: 'score' | 'recent';
};

export const useJobs = (filters: JobFilters) =>
  useInfiniteQuery({
    queryKey: qk.jobs(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api<JobListResponse>('/jobs', { query: { ...filters, cursor: pageParam, limit: 40 } }),
    getNextPageParam: last => last.nextCursor ?? undefined,
  });

export const useJob = (id: string | null) =>
  useQuery({
    queryKey: qk.job(id ?? ''),
    enabled: !!id,
    queryFn: async () => (await api<{ job: JobDetail }>(`/jobs/${id}`)).job,
  });

export const useLastRefresh = () =>
  useQuery({
    queryKey: qk.lastRefresh,
    queryFn: async () =>
      (await api<{ last: { result: RefreshResult } | null }>('/jobs/refresh/last')).last?.result ?? null,
  });

const REFRESH_KEY = ['jobs', 'refresh'] as const;
/** A full refresh reads dozens of boards (some slow or rate-limited), so it gets far longer than the usual 30 s. */
const REFRESH_TIMEOUT_MS = 5 * 60_000;

export function useRefreshJobs() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: REFRESH_KEY,
    mutationFn: async () =>
      (await api<{ result: RefreshResult }>('/jobs/refresh', { method: 'POST', timeoutMs: REFRESH_TIMEOUT_MS })).result,
    onSuccess: result => {
      client.setQueryData(qk.lastRefresh, result);
      return client.invalidateQueries({ queryKey: qk.jobs() });
    },
  });
}

/** True while a job refresh started from any screen is still running (survives leaving and coming back). */
export const useJobsRefreshing = () => useIsMutating({ mutationKey: REFRESH_KEY }) > 0;

/** Shortlist / dismiss / undo; the job's row updates in every loaded list without a refetch. */
export function useJobAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: MatchAction }) =>
      (await api<{ job: JobView }>(`/jobs/${id}/match`, { method: 'PATCH', body: { action } })).job,
    onSuccess: job => {
      client.setQueriesData<{ pages: JobListResponse[] }>({ queryKey: qk.jobs() }, data =>
        data
          ? { ...data, pages: data.pages.map(p => ({ ...p, jobs: p.jobs.map(j => (j.id === job.id ? job : j)) })) }
          : data,
      );
      client.setQueryData<JobDetail>(qk.job(job.id), old => (old ? { ...old, ...job } : old));
    },
  });
}

export function useImportJob() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: ImportJobInput) =>
      (await api<{ job: JobView }>('/jobs/import', { method: 'POST', body: input, timeoutMs: SLOW_TIMEOUT_MS })).job,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.jobs() }),
  });
}

export function useAiScore() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api<{ ai: AiFit }>(`/jobs/${id}/ai-score`, { method: 'POST', timeoutMs: SLOW_TIMEOUT_MS })).ai,
    onSuccess: (ai, id) => {
      client.setQueryData<JobDetail>(qk.job(id), old => (old ? { ...old, match: { ...old.match, ai } } : old));
      return client.invalidateQueries({ queryKey: qk.jobs() });
    },
  });
}

export const useJobContacts = (jobId: string | null) =>
  useQuery({
    queryKey: qk.jobContacts(jobId ?? ''),
    enabled: !!jobId,
    queryFn: async () => (await api<{ contacts: ContactView[] }>(`/jobs/${jobId}/contacts`)).contacts,
  });

export function useDiscoverContacts() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ jobId, force }: { jobId: string; force?: boolean }) =>
      (
        await api<{ result: DiscoveryResult }>(`/jobs/${jobId}/contacts/discover`, {
          method: 'POST',
          body: { force: !!force },
          timeoutMs: SLOW_TIMEOUT_MS,
        })
      ).result,
    onSuccess: (result, { jobId }) => {
      client.setQueryData(qk.jobContacts(jobId), result.contacts);
      return client.invalidateQueries({ queryKey: qk.contacts() });
    },
  });
}

/** Each job source: on/off, whether it can run, and its latest outcome. */
export const useJobSources = () =>
  useQuery({
    queryKey: qk.jobSources,
    queryFn: async () => (await api<{ sources: JobSourceStatus[] }>('/jobs/sources')).sources,
  });

/** Saves the list of sources that are off; the screen updates at once and rolls back if the save fails. */
export function useSetDisabledSources() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: JobSourcesInput) =>
      (await api<{ sources: JobSourceStatus[] }>('/jobs/sources', { method: 'PUT', body: input })).sources,
    onMutate: async input => {
      await client.cancelQueries({ queryKey: qk.jobSources });
      const previous = client.getQueryData<JobSourceStatus[]>(qk.jobSources);
      client.setQueryData<JobSourceStatus[]>(qk.jobSources, list =>
        list?.map(s => ({ ...s, enabled: !input.disabled.includes(s.source) })),
      );
      return { previous };
    },
    onError: (_e, _input, ctx) => client.setQueryData(qk.jobSources, ctx?.previous),
    onSuccess: sources => client.setQueryData(qk.jobSources, sources),
  });
}

/** The campaign this job is in (one at most), or null. */
export const useJobCampaign = (jobId: string | null) =>
  useQuery({
    queryKey: qk.jobCampaign(jobId ?? ''),
    enabled: !!jobId,
    queryFn: async () => (await api<{ campaign: JobCampaign | null }>(`/jobs/${jobId}/campaign`)).campaign,
  });
