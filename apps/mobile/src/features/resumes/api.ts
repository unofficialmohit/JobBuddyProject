import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { JobResume, OptimizedResume, ResumeCreate, ResumeUpload, ResumeView } from '@jobbuddy/shared';
import { api } from '@mobile/api/client';
import { qk } from '@mobile/api/keys';
import { tx } from '@mobile/i18n';

export const useResumes = () =>
  useQuery({
    queryKey: qk.resumes,
    queryFn: async () => (await api<{ resumes: ResumeView[] }>('/resumes')).resumes,
  });

/** What a change to the resume list touches: the list, the default shown elsewhere, campaigns, setup progress. */
function useResumeMutation<I, O>(fn: (input: I) => Promise<O>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all(
        [qk.resumes, qk.resume, qk.campaigns, qk.me].map(queryKey => client.invalidateQueries({ queryKey })),
      );
    },
  });
}

export const useAddResume = () =>
  useResumeMutation(
    async (input: ResumeCreate) =>
      (await api<{ resume: ResumeView }>('/resumes', { method: 'POST', body: input })).resume,
  );

export const useRenameResume = () =>
  useResumeMutation(
    async (args: { id: string; name: string }) =>
      (await api<{ resume: ResumeView }>(`/resumes/${args.id}`, { method: 'PATCH', body: { name: args.name } })).resume,
  );

export const useSetDefaultResume = () =>
  useResumeMutation(
    async (id: string) => (await api<{ resume: ResumeView }>(`/resumes/${id}/default`, { method: 'POST' })).resume,
  );

export const useDeleteResume = () =>
  useResumeMutation(async (id: string) => api<void>(`/resumes/${id}`, { method: 'DELETE' }));

/* ---------- the resume of one job ---------- */

/** Which resume is sent for a job, and the one made for it alone. */
export const useJobResume = (jobId: string | null) =>
  useQuery({
    queryKey: qk.jobResume(jobId ?? ''),
    enabled: !!jobId,
    queryFn: async () => (await api<{ resume: JobResume }>(`/jobs/${jobId}/resume`)).resume,
  });

/** The resumes that can go with a job's emails, the one made for it first, and the one that goes unless another is picked. */
export function useJobResumeList(jobId: string | null) {
  const resumes = useResumes();
  const job = useJobResume(jobId);
  const own = job.data?.own;
  const usual = resumes.data?.find(r => r.isDefault) ?? resumes.data?.[0];
  return {
    ready: !!resumes.data && (!jobId || !job.isPending),
    options: [
      ...(own ? [{ value: own.id, label: tx('jobResume.own', { name: own.name }) }] : []),
      ...(resumes.data ?? []).map(r => ({ value: r.id, label: r.name || r.fileName })),
    ],
    usual,
    preferredId: job.data?.chosenId ?? usual?.id ?? null,
  };
}

/** `fn` answers with the job's resume as it is now; saved checks go with the resume they were made for. */
function useJobResumeMutation<I, O>(
  jobId: string,
  fn: (input: I) => Promise<O>,
  resumeOf: (out: O) => JobResume | null,
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: out => {
      const resume = resumeOf(out);
      if (!resume) return;
      client.setQueryData(qk.jobResume(jobId), resume);
      return client.invalidateQueries({ queryKey: qk.resumeMatches(jobId) });
    },
  });
}
const jobResumeCall = async (jobId: string, method: 'PUT' | 'POST' | 'DELETE', body?: unknown) =>
  (await api<{ resume: JobResume }>(`/jobs/${jobId}/resume`, { method, body })).resume;

/** null: the campaign's or the default resume. */
export const usePickJobResume = (jobId: string) =>
  useJobResumeMutation(
    jobId,
    (resumeId: string | null) => jobResumeCall(jobId, 'PUT', { resumeId }),
    r => r,
  );

export const useUploadJobResume = (jobId: string) =>
  useJobResumeMutation(
    jobId,
    (input: ResumeUpload) => jobResumeCall(jobId, 'POST', input),
    r => r,
  );

export const useRemoveJobResume = (jobId: string) =>
  useJobResumeMutation(
    jobId,
    () => jobResumeCall(jobId, 'DELETE'),
    r => r,
  );

/** Writing a whole resume takes an AI longer than its other jobs. */
const WRITE_TIMEOUT_MS = 6 * 60_000;

/** The AI writes this resume anew for the job; when it cannot, the answer is a prompt for another AI. */
export const useOptimizeResume = (jobId: string) =>
  useJobResumeMutation(
    jobId,
    async (resumeId: string) =>
      (
        await api<{ result: OptimizedResume }>(`/jobs/${jobId}/resume/optimize`, {
          method: 'POST',
          body: { resumeId },
          timeoutMs: WRITE_TIMEOUT_MS,
        })
      ).result,
    r => (r.made ? r.resume : null),
  );

export const useResumePrompt = (jobId: string) =>
  useMutation({
    mutationFn: async (resumeId: string) =>
      (
        await api<{ prompt: string }>(`/jobs/${jobId}/resume/prompt`, {
          method: 'POST',
          body: { resumeId },
          timeoutMs: WRITE_TIMEOUT_MS,
        })
      ).prompt,
  });
