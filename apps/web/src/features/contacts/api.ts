'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ContactImportResult,
  ContactInput,
  ContactListResponse,
  ContactView,
  EmailFinderStatus,
  EmailFindersInput,
} from '@jobbuddy/shared';
import { api } from '@web/lib/api';
import { qk } from '@web/lib/query-keys';

export const useContacts = (q: string) =>
  useInfiniteQuery({
    queryKey: qk.contacts({ q }),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api<ContactListResponse>('/contacts', { query: { q, cursor: pageParam, limit: 50 } }),
    getNextPageParam: last => last.nextCursor ?? undefined,
  });

function useContactMutation<I, O>(fn: (input: I) => Promise<O>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: qk.contacts() }),
        client.invalidateQueries({ queryKey: ['job'] }),
      ]),
  });
}

export const useAddContact = () =>
  useContactMutation(
    async (input: ContactInput) =>
      (await api<{ contact: ContactView }>('/contacts', { method: 'POST', body: input })).contact,
  );

export const useImportContacts = () =>
  useContactMutation(
    async (csv: string) =>
      (await api<{ result: ContactImportResult }>('/contacts/import', { method: 'POST', body: { csv } })).result,
  );

export const useDeleteContact = () =>
  useContactMutation((id: string) => api<void>(`/contacts/${id}`, { method: 'DELETE' }));

/** Each email finder: on/off and whether it can run. */
export const useEmailFinders = () =>
  useQuery({
    queryKey: qk.emailFinders,
    queryFn: async () => (await api<{ finders: EmailFinderStatus[] }>('/contacts/finders')).finders,
  });

/** Saves the finders that are off; the screen updates at once and rolls back if the save fails. */
export function useSetDisabledFinders() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: EmailFindersInput) =>
      (await api<{ finders: EmailFinderStatus[] }>('/contacts/finders', { method: 'PUT', body: input })).finders,
    onMutate: async input => {
      await client.cancelQueries({ queryKey: qk.emailFinders });
      const previous = client.getQueryData<EmailFinderStatus[]>(qk.emailFinders);
      client.setQueryData<EmailFinderStatus[]>(qk.emailFinders, list =>
        list?.map(f => ({ ...f, enabled: !input.disabled.includes(f.finder) })),
      );
      return { previous };
    },
    onError: (_e, _input, ctx) => client.setQueryData(qk.emailFinders, ctx?.previous),
    onSuccess: finders => client.setQueryData(qk.emailFinders, finders),
  });
}
