'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { PROVIDER_KEYS, type ProviderName, type SecretState } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { useSaveProviders, useSettings } from '@web/features/account/api';
import { KeyImportDialog, type KeyValues } from '@web/features/settings/forms/key-import-dialog';
import { FormActions, type FormProps } from '@web/features/settings/forms/form-actions';
import { tx } from '@web/i18n';

const GROUPS: {
  titleKey: string;
  noteKey: string;
  providers: { name: ProviderName; label: string; url?: string }[];
}[] = [
  {
    titleKey: 'settings.keys.moreSources',
    noteKey: 'settings.keys.moreSourcesNote',
    providers: [
      { name: 'adzuna', label: 'Adzuna' },
      { name: 'jooble', label: 'Jooble', url: 'https://jooble.org/api/about' },
      { name: 'findwork', label: 'FindWork', url: 'https://findwork.dev/developers/' },
    ],
  },
  {
    titleKey: 'settings.keys.finders',
    noteKey: 'settings.keys.findersNote',
    providers: [
      { name: 'hunter', label: 'Hunter' },
      { name: 'tomba', label: 'Tomba' },
      { name: 'snov', label: 'Snov.io' },
      { name: 'apollo', label: 'Apollo' },
      { name: 'getprospect', label: 'GetProspect' },
      { name: 'skrap', label: 'Skrap', url: 'https://app.skrap.ai' },
      { name: 'leadmagic', label: 'LeadMagic', url: 'https://app.leadmagic.io' },
      { name: 'prospeo', label: 'Prospeo', url: 'https://app.prospeo.io' },
    ],
  },
];

const FIELDS = ['apiKey', 'secret', 'clientId', 'clientSecret', 'appId', 'appKey'];
const fieldLabel = (field: string) => (FIELDS.includes(field) ? tx(`settings.keys.field.${field}`) : field);

function stateText(s: SecretState | undefined): string {
  if (!s?.set) return tx('settings.keys.notSet');
  if (s.source === 'env') return tx('settings.keys.onServer');
  return tx('settings.keys.savedEnding', { hint: s.hint ?? '••••' });
}

/** Only what changed is sent: a value sets or replaces, null clears the user's own key. */
type Draft = Partial<Record<ProviderName, Record<string, string | null>>>;

export function ProvidersForm({
  onDone,
  submitLabel = tx('common.save'),
  skippable,
}: FormProps & { skippable?: boolean }) {
  const { data: settings } = useSettings();
  const save = useSaveProviders();
  const [draft, setDraft] = useState<Draft>({});

  const set = (p: ProviderName, field: string, value: string | null) =>
    setDraft(d => ({ ...d, [p]: { ...d[p], [field]: value } }));

  /** Imported values fill the fields; they are saved with the Save button like typed ones. */
  const fill = (values: KeyValues) =>
    setDraft(d => {
      const next: Draft = { ...d };
      for (const [p, fields] of Object.entries(values) as [ProviderName, Record<string, string>][])
        next[p] = { ...next[p], ...fields };
      return next;
    });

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
        toast.success(tx('settings.keys.saved'));
        onDone?.();
      },
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
      {/* one JSON import fills keys for every provider */}
      <div className="-mb-4 flex justify-end">
        <KeyImportDialog providers={GROUPS.flatMap(g => g.providers.map(p => p.name))} onImport={fill} />
      </div>
      {GROUPS.map(group => (
        <fieldset key={group.titleKey} className="flex flex-col gap-4">
          <legend className="flex w-full items-center justify-between gap-3 text-base font-semibold">
            {tx(group.titleKey)}
          </legend>
          <p className="-mt-2 max-w-[65ch] text-sm text-muted-foreground">{tx(group.noteKey)}</p>
          <div className="divide-y rounded-lg border bg-card">
            {group.providers.map(({ name, label, url }) => (
              <div key={name} className="grid gap-3 px-4 py-4 sm:grid-cols-[9rem_minmax(0,1fr)]">
                <div className="pt-1.5">
                  <p className="text-sm font-medium">{label}</p>
                  {url ? (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-sm text-muted-foreground underline underline-offset-2"
                    >
                      {tx('settings.keys.getKey')}
                    </a>
                  ) : null}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {PROVIDER_KEYS[name].map(field => {
                    const state = settings?.providers[name]?.[field];
                    const value = draft[name]?.[field];
                    const id = `${name}-${field}`;
                    return (
                      <div key={field} className="flex flex-col gap-1">
                        <label htmlFor={id} className="text-sm">
                          {fieldLabel(field)}
                        </label>
                        <Input
                          placeholder={tx('placeholders.apiKey')}
                          id={id}
                          type="password"
                          autoComplete="off"
                          className="h-9"
                          value={value ?? ''}
                          disabled={value === null}
                          onChange={e => set(name, field, e.target.value)}
                        />
                        <p className="flex items-center gap-2 text-sm text-muted-foreground">
                          {value === null ? tx('settings.keys.willRemove') : stateText(state)}
                          {state?.source === 'user' ? (
                            <Button
                              type="button"
                              variant="link"
                              size="xs"
                              className="h-auto p-0"
                              onClick={() => set(name, field, value === null ? '' : null)}
                            >
                              {value === null ? tx('settings.keys.keep') : tx('settings.keys.remove')}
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
        label={changed ? submitLabel : skippable ? tx('settings.keys.finish') : submitLabel}
        disabled={!changed && !onDone}
      >
        {skippable && changed ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            {tx('settings.skip')}
          </Button>
        ) : null}
      </FormActions>
    </form>
  );
}
