import { useCallback, useEffect, useRef, useState } from 'react';
import {
  queryOptions,
  useInfiniteQuery,
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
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
  SiteCheck,
  SiteScanEvent,
  SiteScanStatus,
  WorkMode,
} from '@jobbuddy/shared';
import { api, openEventStream, SLOW_TIMEOUT_MS } from '@mobile/api/client';
import { qk } from '@mobile/api/keys';
import { useOutreachMutation } from '@mobile/features/outreach/api';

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

/** Changes one job in every loaded list and on its page. */
function patchJob(client: QueryClient, id: string, patch: (job: JobView) => Partial<JobView>) {
  // the last refresh and the job sources are cached under the same prefix, but have no pages
  client.setQueriesData<{ pages?: JobListResponse[] }>({ queryKey: qk.jobs() }, data =>
    data?.pages
      ? {
          ...data,
          pages: data.pages.map(p => ({ ...p, jobs: p.jobs.map(j => (j.id === id ? { ...j, ...patch(j) } : j)) })),
        }
      : data,
  );
  client.setQueryData<JobDetail>(qk.job(id), old => (old ? { ...old, ...patch(old) } : old));
}

type JobActionInput = { id: string; action: MatchAction; to?: MatchStatus };
const JOB_ACTION_KEY = ['job-action'] as const;
const AFTER: Record<MatchAction, MatchStatus> = { shortlist: 'shortlisted', dismiss: 'dismissed', undo: 'new' };

/**
 * Shortlist / dismiss / undo. The job changes at once in every loaded list, without a refetch, and changes back if
 * the server says no. `to` is the status an undo brings back, when that is known.
 */
export function useJobAction() {
  const client = useQueryClient();
  const setStatus = (id: string, status: MatchStatus) =>
    patchJob(client, id, job => ({ match: { ...job.match, status } }));
  const statusOf = (id: string) =>
    client
      .getQueriesData<{ pages?: JobListResponse[] }>({ queryKey: qk.jobs() })
      .flatMap(([, data]) => data?.pages?.flatMap(p => p.jobs) ?? [])
      .find(j => j.id === id)?.match.status ?? client.getQueryData<JobDetail>(qk.job(id))?.match.status;
  /** Another action on the same job waits behind this one: what it already shows must stay. */
  const superseded = (id: string) =>
    client.isMutating({
      mutationKey: JOB_ACTION_KEY,
      predicate: m => (m.state.variables as JobActionInput | undefined)?.id === id,
    }) > 1;
  return useMutation({
    mutationKey: JOB_ACTION_KEY,
    scope: { id: 'job-action' }, // one after the other: an undo must not overtake what it undoes
    mutationFn: async ({ id, action }: JobActionInput) =>
      (await api<{ job: JobView }>(`/jobs/${id}/match`, { method: 'PATCH', body: { action } })).job,
    onMutate: ({ id, action, to }) => {
      const before = statusOf(id);
      setStatus(id, to ?? AFTER[action]);
      return { before };
    },
    onError: (_e, { id }, ctx) => {
      if (ctx?.before && !superseded(id)) setStatus(id, ctx.before);
    },
    onSuccess: job => {
      if (!superseded(job.id)) patchJob(client, job.id, () => job);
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

/** Where the background scan of every company website stands. */
export const siteScanQuery = queryOptions({
  queryKey: qk.siteScan,
  queryFn: async () => (await api<{ scan: SiteScanStatus }>('/jobs/site-scan')).scan,
});

export const isScanning = (scan: SiteScanStatus | undefined) => scan?.state === 'running' || scan?.state === 'paused';

/** Every company website with how its latest read went. */
export const useSiteChecks = () =>
  useQuery({
    queryKey: qk.siteChecks,
    queryFn: async () => (await api<{ sites: SiteCheck[] }>('/jobs/site-scan/sites')).sites,
  });

/** How long the server holds the stream open for a scan to start: one cut short goes on ~30 s after app start. */
const SCAN_WAIT_MS = 40_000;
const SCAN_REOPEN_MS = 3000;
/** The stream's text stays in memory while it is open, so a long scan opens a new one every so many events. */
const SCAN_EVENTS_PER_STREAM = 300;

/**
 * The scan's status, kept live by a stream while it is unfinished or a refresh (which starts it) runs. Each site's
 * result goes straight into the loaded list. When the scan ends, the job list reloads.
 */
export function useSiteScan(refreshing: boolean) {
  const client = useQueryClient();
  const { data: scan } = useQuery(siteScanQuery);
  const follow = isScanning(scan) || refreshing;

  useEffect(() => {
    if (!follow) return;
    let stopped = false;
    let close: () => void = () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;

    const open = () => {
      let events = 0;
      let replaced = false;
      close = openEventStream(`/jobs/site-scan/stream?wait=${SCAN_WAIT_MS}`, {
        onData: data => {
          if (replaced) return;
          const { status, site } = (data as { scan: SiteScanEvent }).scan;
          const before = client.getQueryData<SiteScanStatus>(qk.siteScan);
          client.setQueryData(qk.siteScan, status);
          // a new scan: every site is waiting again
          if (before?.startedAt !== status.startedAt) void client.invalidateQueries({ queryKey: qk.siteChecks });
          else if (site)
            client.setQueryData<SiteCheck[]>(qk.siteChecks, list => list?.map(s => (s.id === site.id ? site : s)));
          if (++events >= SCAN_EVENTS_PER_STREAM) {
            replaced = true;
            close();
            open();
            void client.invalidateQueries({ queryKey: qk.siteChecks });
          }
        },
        onDone: () => void next(),
      });
    };
    /** The stream closed: the scan ended, or the connection did (then follow it again). */
    const next = async () => {
      const now = await client.fetchQuery({ ...siteScanQuery, staleTime: 0 }).catch(() => null);
      if (stopped) return;
      if (now?.state !== 'done') timer = setTimeout(open, SCAN_REOPEN_MS);
      else for (const queryKey of [qk.siteChecks, qk.jobs()]) void client.invalidateQueries({ queryKey });
    };
    open();
    return () => {
      stopped = true;
      clearTimeout(timer);
      close();
    };
  }, [client, follow]);

  return scan;
}

/** Scans every website now, or goes on with an unfinished scan. */
export function useStartSiteScan() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api('/jobs/site-scan', { method: 'POST' }),
    onSuccess: () =>
      client.setQueryData<SiteScanStatus>(
        qk.siteScan,
        s =>
          s && {
            ...s,
            state: 'running',
            current: null,
            ...(s.state === 'paused' ? {} : { done: 0, failed: 0, added: 0 }),
          },
      ),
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
export const useSendJobEmail = (jobId: string) =>
  useOutreachMutation(
    async (input: DirectSendInput) =>
      (
        await api<{ email: EmailView }>(`/jobs/${jobId}/send`, {
          method: 'POST',
          body: input,
          timeoutMs: SLOW_TIMEOUT_MS,
        })
      ).email,
    { sends: true },
  );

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
      for (const queryKey of changed) void client.invalidateQueries({ queryKey });
    },
  });
}
