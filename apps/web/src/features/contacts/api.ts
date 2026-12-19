'use client';

import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { ContactImportResult, ContactInput, ContactListResponse, ContactView } from '@jobbuddy/shared';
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
