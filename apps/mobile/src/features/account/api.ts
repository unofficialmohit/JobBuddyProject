import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AiProvider,
  AiSettingsInput,
  AiTestInput,
  AuthResponse,
  JobListSettings,
  LoginInput,
  OnboardingStatus,
  Profile,
  ProfileInput,
  ProviderKeysInput,
  PublicUser,
  ResumeUpload,
  ResumeView,
  SendingRulesInput,
  SettingsView,
  SmtpSettingsInput,
} from '@jobbuddy/shared';
import { api, SLOW_TIMEOUT_MS } from '@mobile/api/client';
import { queryClient } from '@mobile/api/queryClient';
import { useSession } from '@mobile/store/session';
import { qk } from '@mobile/api/keys';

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
  useMutation({
    mutationFn: () => api<{ ok: true }>('/settings/smtp/test', { method: 'POST', timeoutMs: SLOW_TIMEOUT_MS }),
  });

/** Asks the provider which models a key can use (the typed key, or the saved one when none is typed). */
export const useListAiModels = () =>
  useMutation({
    mutationFn: async ({ provider, apiKey }: { provider: AiProvider; apiKey: string }) =>
      (
        await api<{ models: string[] }>('/settings/ai/models', {
          method: 'POST',
          body: { provider, ...(apiKey ? { apiKey } : {}) },
          timeoutMs: SLOW_TIMEOUT_MS,
        })
      ).models,
  });

/** Tests the provider, model and key on screen, before they are saved. */
export const useTestAi = () =>
  useMutation({
    mutationFn: (input: AiTestInput) =>
      api<{ ok: true; reply: string }>('/settings/ai/test', {
        method: 'POST',
        body: input,
        timeoutMs: SLOW_TIMEOUT_MS,
      }),
  });

export const useUploadResume = () =>
  useSave(
    async (input: ResumeUpload) =>
      (await api<{ resume: ResumeView }>('/resume', { method: 'PUT', body: input })).resume,
    qk.resume,
  );

/** Log in or sign up; the session store keeps the tokens and the navigator moves on by itself. */
export const useAuth = (action: 'login' | 'signup') =>
  useMutation({
    mutationFn: (input: LoginInput) => api<AuthResponse>(`/auth/${action}`, { method: 'POST', body: input }),
    onSuccess: res => {
      queryClient.clear();
      useSession.getState().signIn(res);
    },
  });

export async function logout() {
  const { refreshToken } = useSession.getState();
  if (refreshToken) await api('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => undefined);
  useSession.getState().signOut();
  queryClient.clear();
}
