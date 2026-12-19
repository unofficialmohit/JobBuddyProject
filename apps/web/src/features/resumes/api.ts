import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ResumeCreate, ResumeView } from '@jobbuddy/shared';
import { api } from '@web/lib/api';
import { qk } from '@web/lib/query-keys';

export const useResumes = () =>
  useQuery({
    queryKey: qk.resumes,
    queryFn: async () => (await api<{ resumes: ResumeView[] }>('/resumes')).resumes,
  });

/** What a change to the resume list touches: the list, the default shown elsewhere, campaigns, onboarding progress. */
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
