'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  JobSource,
  JobSourcesInput,
  JobSourceStatus,
  AiFit,
  BlockedCompany,
  ContactView,
  DiscoveryResult,
  DiscoveryStepName,
  ImportJobInput,
  JobDetail,
  JobListResponse,
  JobView,
  MatchAction,
  MatchBucket,
  MatchStatus,
  RefreshResult,
  WorkMode,
} from '@jobbuddy/shared';
import { api } from '@web/lib/api';
import { openEventStream } from '@web/lib/event-stream';
import { qk } from '@web/lib/query-keys';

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

export function useRefreshJobs() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api<{ result: RefreshResult }>('/jobs/refresh', { method: 'POST' })).result,
    onSuccess: result => {
      client.setQueryData(qk.lastRefresh, result);
      return client.invalidateQueries({ queryKey: qk.jobs() });
    },
  });
}

/** Shortlist / dismiss / undo; the job's row updates in every loaded list without a refetch. */
export function useJobAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: MatchAction }) =>
      (await api<{ job: JobView }>(`/jobs/${id}/match`, { method: 'PATCH', body: { action } })).job,
    onSuccess: job => {
      // the last refresh and the job sources are cached under the same prefix, but have no pages
      client.setQueriesData<{ pages?: JobListResponse[] }>({ queryKey: qk.jobs() }, data =>
        data?.pages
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
      (await api<{ job: JobView }>('/jobs/import', { method: 'POST', body: input })).job,
    onSuccess: () => client.invalidateQueries({ queryKey: qk.jobs() }),
  });
}

export function useAiScore() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api<{ ai: AiFit }>(`/jobs/${id}/ai-score`, { method: 'POST' })).ai,
    onSuccess: (ai, id) => {
      client.setQueryData<JobDetail>(qk.job(id), old => (old ? { ...old, match: { ...old.match, ai } } : old));
      return client.invalidateQueries({ queryKey: qk.jobs() });
    },
  });
}

/** Reads the job's posting page again and fills what the stored copy lacks (a description, salary…). */
export function useJobDetails() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api<{ job: JobDetail }>(`/jobs/${id}/details`, { method: 'POST' })).job,
    onSuccess: (job, id) => {
      client.setQueryData<JobDetail>(qk.job(id), job);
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

export type RefreshProgress = { running: JobSource[]; done: number; total: number };

/** How long the server waits for a refresh to start: on start its own scheduled refresh may begin later. */
const OPEN_WAIT_MS = 40_000;
const ACTION_WAIT_MS = 5000;

/**
 * Live progress of a refresh, pushed by the server as a stream: opened when the jobs page opens and when the
 * user refreshes, closed by the server once the refresh ends. Then the list and the "updated" line reload.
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

export function useDiscoverContacts() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ jobId, force }: { jobId: string; force?: boolean }) =>
      (
        await api<{ result: DiscoveryResult }>(`/jobs/${jobId}/contacts/discover`, {
          method: 'POST',
          body: { force: !!force },
        })
      ).result,
    onSuccess: (result, { jobId }) => {
      client.setQueryData(qk.jobContacts(jobId), result.contacts);
      return client.invalidateQueries({ queryKey: qk.contacts() });
    },
  });
}

/* ---------- blocked companies ---------- */

export const useBlockedCompanies = () =>
  useQuery({
    queryKey: qk.blockedCompanies,
    queryFn: async () => (await api<{ blocked: BlockedCompany[] }>('/companies/blocked')).blocked,
  });

/** Blocks or unblocks a company: its jobs leave the lists, or come back. */
export function useBlockCompany() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, block, cancelEmails = false }: { id: string; block: boolean; cancelEmails?: boolean }) =>
      api<{ blocked: BlockedCompany[]; cancelled?: number }>(
        `/companies/${id}/block`,
        block ? { method: 'PUT', body: { cancelEmails } } : { method: 'DELETE' },
      ),
    onSuccess: ({ blocked, cancelled }) => {
      client.setQueryData(qk.blockedCompanies, blocked);
      const changed = [
        qk.jobs(),
        ['job'],
        ...(cancelled ? [qk.emails(), qk.conversation(), qk.campaigns, qk.summary] : []),
      ];
      // not waited for: the job on screen may leave the list, and the open dialog has to close first
      for (const queryKey of changed) void client.invalidateQueries({ queryKey });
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
