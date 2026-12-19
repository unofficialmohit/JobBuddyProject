'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { PROVIDER_KEYS, type ProviderName, type SecretState } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { useSaveProviders, useSettings } from '@web/features/account/api';
import { FormActions, type FormProps } from '@web/features/settings/forms/form-actions';

const GROUPS: { title: string; note: string; providers: { name: ProviderName; label: string }[] }[] = [
  {
    title: 'More job sources',
    note: 'Add these job search APIs to every refresh.',
    providers: [
      { name: 'adzuna', label: 'Adzuna' },
      { name: 'careerjet', label: 'Careerjet' },
    ],
  },
  {
    title: 'Email finders',
    note: 'Used in order when a company has no hiring email in the posting or on its website. Each stops at the first confident contact.',
    providers: [
      { name: 'hunter', label: 'Hunter' },
      { name: 'tomba', label: 'Tomba' },
      { name: 'snov', label: 'Snov.io' },
      { name: 'apollo', label: 'Apollo' },
      { name: 'getprospect', label: 'GetProspect' },
    ],
  },
];

const FIELD_LABEL: Record<string, string> = {
  apiKey: 'API key',
  secret: 'Secret',
  clientId: 'Client ID',
  clientSecret: 'Client secret',
  appId: 'App ID',
  appKey: 'App key',
  referer: 'Registered site',
};

function stateText(s: SecretState | undefined): string {
  if (!s?.set) return 'Not set';
  if (s.source === 'env') return 'Set on the server';
  return `Saved, ending ${s.hint ?? '••••'}`;
}

/** Only what changed is sent: a value sets or replaces, null clears the user's own key. */
type Draft = Partial<Record<ProviderName, Record<string, string | null>>>;

export function ProvidersForm({ onDone, submitLabel = 'Save', skippable }: FormProps & { skippable?: boolean }) {
  const { data: settings } = useSettings();
  const save = useSaveProviders();
  const [draft, setDraft] = useState<Draft>({});

  const set = (p: ProviderName, field: string, value: string | null) =>
    setDraft(d => ({ ...d, [p]: { ...d[p], [field]: value } }));

  const changed = Object.values(draft).some(fields => fields && Object.keys(fields).length);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!changed) return onDone?.();
    const input: Draft = {};
    for (const [p, fields] of Object.entries(draft) as [ProviderName, Record<string, string | null>][]) {
      const kept = Object.fromEntries(
        Object.entries(fields)
          .filter(([, v]) => v === null || v.trim() !== '')
          .map(([k, v]) => [k, v?.trim() ?? null]),
      );
      if (Object.keys(kept).length) input[p] = kept;
    }
    save.mutate(input, {
      onSuccess: () => {
        setDraft({});
        toast.success('API keys saved');
        onDone?.();
      },
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
      {GROUPS.map(group => (
        <fieldset key={group.title} className="flex flex-col gap-4">
          <legend className="text-base font-semibold">{group.title}</legend>
          <p className="-mt-2 max-w-[65ch] text-sm text-muted-foreground">{group.note}</p>
          <div className="divide-y rounded-lg border bg-card">
            {group.providers.map(({ name, label }) => (
              <div key={name} className="grid gap-3 px-4 py-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <p className="pt-1.5 text-sm font-medium">{label}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {PROVIDER_KEYS[name].map(field => {
                    const state = settings?.providers[name]?.[field];
                    const value = draft[name]?.[field];
                    const id = `${name}-${field}`;
                    return (
                      <div key={field} className="flex flex-col gap-1">
                        <label htmlFor={id} className="text-sm">
                          {FIELD_LABEL[field] ?? field}
                        </label>
                        <Input
                          id={id}
                          type={field === 'referer' ? 'url' : 'password'}
                          autoComplete="off"
                          placeholder={field === 'referer' ? 'https://your-site.example' : ''}
                          className="h-9"
                          value={value ?? ''}
                          disabled={value === null}
                          onChange={e => set(name, field, e.target.value)}
                        />
                        <p className="flex items-center gap-2 text-sm text-muted-foreground">
                          {value === null ? 'Will be removed' : stateText(state)}
                          {state?.source === 'user' ? (
                            <Button
                              type="button"
                              variant="link"
                              size="xs"
                              className="h-auto p-0"
                              onClick={() => set(name, field, value === null ? '' : null)}
                            >
                              {value === null ? 'Keep' : 'Remove'}
                            </Button>
                          ) : null}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
      ))}

      <ErrorNote error={save.error} />
      <FormActions
        busy={save.isPending}
        label={changed ? submitLabel : skippable ? 'Finish' : submitLabel}
        disabled={!changed && !onDone}
      >
        {skippable && changed ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            Skip
          </Button>
        ) : null}
      </FormActions>
    </form>
  );
}
