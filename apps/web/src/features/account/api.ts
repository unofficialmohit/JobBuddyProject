'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AiProvider,
  AiSettingsInput,
  JobListSettings,
  OnboardingStatus,
  Profile,
  ProfileInput,
  ProviderKeysInput,
  PublicUser,
  ResumeParseResult,
  ResumeUpload,
  ResumeView,
  SendingRulesInput,
  SettingsView,
  SmtpSettingsInput,
} from '@jobbuddy/shared';
import { api, authCall } from '@web/lib/api';
import { qk } from '@web/lib/query-keys';

export const useMe = () =>
  useQuery({ queryKey: qk.me, queryFn: () => api<{ user: PublicUser; onboarding: OnboardingStatus }>('/me') });

export const useProfile = () =>
  useQuery({
    queryKey: qk.profile,
    queryFn: async () => (await api<{ profile: Profile | null }>('/profile')).profile,
  });

export const useSettings = () =>
  useQuery({
    queryKey: qk.settings,
    queryFn: async () => (await api<{ settings: SettingsView }>('/settings')).settings,
  });

export const useResume = () =>
  useQuery({
    queryKey: qk.resume,
    queryFn: async () => (await api<{ resume: ResumeView | null }>('/resume')).resume,
  });

/** Saving any setting can change onboarding progress, so /me refreshes with it. */
function useSave<I, O>(
  fn: (input: I) => Promise<O>,
  key: readonly unknown[],
  also: readonly (readonly unknown[])[] = [],
) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (data: O) => {
      client.setQueryData(key, data);
      await Promise.all([qk.me, ...also].map(k => client.invalidateQueries({ queryKey: k })));
    },
  });
}

export const useSaveProfile = () =>
  useSave(
    async (input: ProfileInput) =>
      (await api<{ profile: Profile }>('/profile', { method: 'PUT', body: input })).profile,
    qk.profile,
    [qk.jobs()], // saving the profile rescores jobs
  );

const saveSettings = (group: 'ai' | 'smtp' | 'sending' | 'providers' | 'jobs') => async (body: unknown) =>
  (await api<{ settings: SettingsView }>(`/settings/${group}`, { method: 'PUT', body })).settings;

export const useSaveAi = () => useSave<AiSettingsInput, SettingsView>(saveSettings('ai'), qk.settings);
export const useSaveSmtp = () => useSave<SmtpSettingsInput, SettingsView>(saveSettings('smtp'), qk.settings);
export const useSaveSending = () => useSave<SendingRulesInput, SettingsView>(saveSettings('sending'), qk.settings);
export const useSaveProviders = () => useSave<ProviderKeysInput, SettingsView>(saveSettings('providers'), qk.settings);

/** What the job list leaves out; the list is loaded again. */
export const useSaveJobList = () =>
  useSave<JobListSettings, SettingsView>(saveSettings('jobs'), qk.settings, [qk.jobs()]);

export const useTestSmtp = () =>
  useMutation({ mutationFn: () => api<{ ok: true }>('/settings/smtp/test', { method: 'POST' }) });

/** Live model list from the provider, for the typed key or (none typed) the saved one. */
export const useAiModels = (provider: AiProvider, apiKey: string, enabled: boolean) =>
  useQuery({
    queryKey: ['ai-models', provider, apiKey],
    queryFn: async () =>
      (
        await api<{ models: string[] }>('/settings/ai/models', {
          method: 'POST',
          body: { provider, ...(apiKey ? { apiKey } : {}) },
        })
      ).models,
    enabled,
    staleTime: 60 * 60 * 1000,
    retry: false,
  });

export const useTestAi = () =>
  useMutation({ mutationFn: () => api<{ ok: true; reply: string }>('/settings/ai/test', { method: 'POST' }) });

export const useUploadResume = () =>
  useSave(
    async (input: ResumeUpload) =>
      (await api<{ resume: ResumeView }>('/resume', { method: 'PUT', body: input })).resume,
    qk.resume,
  );

export const useParseResume = () =>
  useMutation({
    mutationFn: async () => (await api<{ result: ResumeParseResult }>('/resume/parse', { method: 'POST' })).result,
  });

export async function logout() {
  await authCall('logout').catch(() => undefined);
  // full reload: clears every cached query of this session
  window.location.replace('/login');
}
