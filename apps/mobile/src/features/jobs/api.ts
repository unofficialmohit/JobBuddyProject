import { useCallback, useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  JobSource,
  JobSourcesInput,
  JobSourceStatus,
  AiFit,
  ContactView,
  DiscoveryResult,
  DiscoveryStepName,
  ImportJobInput,
  JobCampaign,
  ComposeRequest,
  RephraseInput,
  ComposedEmail,
  DirectSendInput,
  EmailedAddress,
  EmailView,
  ResumeMatch,
  JobDetail,
  JobListResponse,
  JobView,
  MatchAction,
  MatchBucket,
  MatchStatus,
  RefreshResult,
  WorkMode,
} from '@jobbuddy/shared';
import { api, openEventStream, SLOW_TIMEOUT_MS } from '@mobile/api/client';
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

/** Reads the job's posting page now and fills a missing description, salary or date. */
export function useJobDetails() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      (await api<{ job: JobDetail }>(`/jobs/${id}/details`, { method: 'POST', timeoutMs: SLOW_TIMEOUT_MS })).job,
    onSuccess: (job, id) => {
      client.setQueryData(qk.job(id), job);
      return client.invalidateQueries({ queryKey: qk.jobs() });
    },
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

type RefreshProgress = { running: JobSource[]; done: number; total: number };

/** How long the server waits for a refresh to start: on app start its own refresh begins after ~30 s. */
const OPEN_WAIT_MS = 40_000;
const ACTION_WAIT_MS = 5000;

/**
 * Live progress of a refresh, pushed by the server as a stream (no polling): opened when the screen opens (app
 * start) and when the user taps reload, closed by the server once the refresh ends. Then the job list and the
 * "updated" line reload.
 */
export function useRefreshProgress() {
  const client = useQueryClient();
  const [progress, setProgress] = useState<RefreshProgress | null>(null);
  const close = useRef<(() => void) | null>(null);

  const watch = useCallback(
    (waitMs: number = ACTION_WAIT_MS) => {
      close.current?.();
      let seen = false;
      close.current = openEventStream(`/jobs/refresh/stream?wait=${waitMs}`, {
        onData: data => {
          const next = (data as { progress: RefreshProgress | null }).progress;
          if (next) seen = true;
          setProgress(next);
        },
        onDone: () => {
          setProgress(null);
          close.current = null;
          if (seen) {
            void client.invalidateQueries({ queryKey: qk.lastRefresh });
            void client.invalidateQueries({ queryKey: qk.jobs() });
          }
        },
      });
    },
    [client],
  );

  useEffect(() => {
    watch(OPEN_WAIT_MS);
    return () => close.current?.();
  }, [watch]);

  return { progress, watch: useCallback(() => watch(ACTION_WAIT_MS), [watch]) };
}

/**
 * The source a contact lookup for this job is checking now, pushed by the server as a stream (no polling).
 * `watch()` opens it as the lookup starts; the server closes it when the lookup ends.
 */
export function useLookupProgress(jobId: string) {
  const [step, setStep] = useState<DiscoveryStepName | null>(null);
  const close = useRef<(() => void) | null>(null);
  useEffect(() => () => close.current?.(), []);
  const watch = useCallback(() => {
    close.current?.();
    close.current = openEventStream(`/jobs/${jobId}/contacts/discover/stream?wait=5000`, {
      onData: data => setStep((data as { step: DiscoveryStepName | null }).step),
      onDone: () => {
        setStep(null);
        close.current = null;
      },
    });
  }, [jobId]);
  return { step, watch };
}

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

/** The campaigns this job is in (a job may join several), oldest first. */
export const useJobCampaigns = (jobId: string | null) =>
  useQuery({
    queryKey: qk.jobCampaigns(jobId ?? ''),
    enabled: !!jobId,
    queryFn: async () => (await api<{ campaigns: JobCampaign[] }>(`/jobs/${jobId}/campaigns`)).campaigns,
  });

/** Every email about this job, campaign and direct, newest first. */
export const useJobEmails = (jobId: string) =>
  useQuery({
    queryKey: qk.jobEmails(jobId),
    queryFn: async () => (await api<{ emails: EmailView[] }>(`/jobs/${jobId}/emails`)).emails,
  });

/** The saved resume matches for this job: the last successful check per resume. */
export const useResumeMatches = (jobId: string) =>
  useQuery({
    queryKey: qk.resumeMatches(jobId),
    queryFn: async () => (await api<{ matches: ResumeMatch[] }>(`/jobs/${jobId}/resume-matches`)).matches,
  });

/** AI: what one resume is missing for this job. A successful answer is saved and replaces the earlier one. */
export function useResumeMatch(jobId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (resumeId: string) =>
      (
        await api<{ match: ResumeMatch }>(`/jobs/${jobId}/resume-match`, {
          method: 'POST',
          body: { resumeId },
          timeoutMs: SLOW_TIMEOUT_MS,
        })
      ).match,
    onSuccess: match =>
      client.setQueryData<ResumeMatch[]>(qk.resumeMatches(jobId), list => [
        match,
        ...(list ?? []).filter(m => m.resumeId !== match.resumeId),
      ]),
  });
}

/** Addresses at this job's company that were emailed before, for "already emailed" badges. */
export const useJobEmailed = (jobId: string) =>
  useQuery({
    queryKey: qk.jobEmailed(jobId),
    queryFn: async () => (await api<{ emailed: EmailedAddress[] }>(`/jobs/${jobId}/emailed`)).emailed,
  });

/** Prefills a direct email for this job (template + AI opener + warnings). Nothing is saved. */
export const useComposeJobEmail = (jobId: string) =>
  useMutation({
    mutationFn: async (input: ComposeRequest) =>
      (
        await api<{ email: ComposedEmail }>(`/jobs/${jobId}/compose`, {
          method: 'POST',
          body: input,
          timeoutMs: SLOW_TIMEOUT_MS,
        })
      ).email,
  });

/** Rewrites a drafted email with the user's AI. */
export const useRephraseEmail = (jobId: string) =>
  useMutation({
    mutationFn: async (input: RephraseInput) =>
      (
        await api<{ email: RephraseInput }>(`/jobs/${jobId}/rephrase`, {
          method: 'POST',
          body: input,
          timeoutMs: SLOW_TIMEOUT_MS,
        })
      ).email,
  });

/** Sends one email for this job now, outside any campaign. */
export function useSendJobEmail(jobId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: DirectSendInput) =>
      (
        await api<{ email: EmailView }>(`/jobs/${jobId}/send`, {
          method: 'POST',
          body: input,
          timeoutMs: SLOW_TIMEOUT_MS,
        })
      ).email,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: qk.jobEmails(jobId) }),
        client.invalidateQueries({ queryKey: qk.jobEmailed(jobId) }),
        client.invalidateQueries({ queryKey: qk.emails() }),
        client.invalidateQueries({ queryKey: qk.summary }),
      ]),
  });
}
