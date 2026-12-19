/** Query keys in one place, so a mutation can invalidate exactly what it changed. */
export const qk = {
  me: ['me'] as const,
  profile: ['profile'] as const,
  settings: ['settings'] as const,
  resume: ['resume'] as const,
  jobs: (filters?: object) => (filters ? (['jobs', filters] as const) : (['jobs'] as const)),
  job: (id: string) => ['job', id] as const,
  lastRefresh: ['jobs', 'refresh', 'last'] as const,
  jobContacts: (jobId: string) => ['job', jobId, 'contacts'] as const,
  contacts: (filters?: object) => (filters ? (['contacts', filters] as const) : (['contacts'] as const)),
  templates: ['templates'] as const,
  campaigns: ['campaigns'] as const,
  emails: (filters?: object) => (filters ? (['emails', filters] as const) : (['emails'] as const)),
  email: (id: string) => ['email', id] as const,
  suppressions: ['suppressions'] as const,
  summary: ['summary'] as const,
};
