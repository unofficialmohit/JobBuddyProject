import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { toast } from 'sonner-native';
import { PROVIDER_KEYS, type ProviderName, type SecretState } from '@jobbuddy/shared';
import { Button, ErrorNote, Section, Text, TextField } from '@mobile/components/ui';
import { useSaveProviders, useSettings } from '@mobile/features/account/api';
import { KeyImportModal, type KeyValues } from '@mobile/features/settings/forms/KeyImportModal';
import { FormFooter } from '@mobile/features/settings/forms/FormFooter';
import { gap } from '@mobile/features/settings/forms/styles';
import { tx } from '@mobile/i18n';
import type { FormProps } from '@mobile/lib/form';
import { radius, spacing, useTheme } from '@mobile/theme';

const GROUPS: { key: 'sources' | 'finders'; providers: { name: ProviderName; label: string; url?: string }[] }[] = [
  {
    key: 'sources',
    providers: [
      { name: 'adzuna', label: 'Adzuna' },
      { name: 'jooble', label: 'Jooble', url: 'https://jooble.org/api/about' },
      { name: 'findwork', label: 'FindWork', url: 'https://findwork.dev/developers/' },
    ],
  },
  {
    key: 'finders',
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

function stateText(s: SecretState | undefined): string {
  if (!s?.set) return tx('keys.notSet');
  if (s.source === 'env') return tx('keys.server');
  return tx('keys.saved', { hint: s.hint ?? '••••' });
}

/** Only what changed is sent: a value sets or replaces, null clears the user's own key. */
type Draft = Partial<Record<ProviderName, Record<string, string | null>>>;

export function ProvidersForm({
  onDone,
  submitLabel = tx('common.save'),
  skippable,
}: FormProps & { skippable?: boolean }) {
  const { colors } = useTheme();
  const { data: settings } = useSettings();
  const save = useSaveProviders();
  const [draft, setDraft] = useState<Draft>({});
  const set = (p: ProviderName, field: string, value: string | null) =>
    setDraft(d => ({ ...d, [p]: { ...d[p], [field]: value } }));
  const [importing, setImporting] = useState<'sources' | 'finders' | null>(null);
  /** Imported values fill the fields; they are saved with the Save button like typed ones. */
  const fill = (values: KeyValues) =>
    setDraft(d => {
      const next: Draft = { ...d };
      for (const [p, fields] of Object.entries(values) as [ProviderName, Record<string, string>][])
        next[p] = { ...next[p], ...fields };
      return next;
    });
  const changed = Object.values(draft).some(f => f && Object.keys(f).length);

  const submit = () => {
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
        toast.success(tx('keys.savedAll'));
        onDone?.();
      },
    });
  };

  return (
    <View style={gap.form}>
      {GROUPS.map(group => (
        <Section key={group.key} title={tx(`keys.${group.key}`)} style={{ marginTop: 0 }}>
          <Text variant="small" color="textDim">
            {tx(`keys.${group.key}Note`)}
          </Text>
          <Button
            variant="outline"
            size="sm"
            label={tx('keyImport.button')}
            onPress={() => setImporting(group.key)}
            style={{ alignSelf: 'flex-start' }}
          />
          <KeyImportModal
            providers={group.providers.map(p => p.name)}
            visible={importing === group.key}
            onClose={() => setImporting(null)}
            onImport={fill}
          />
          {group.providers.map(({ name, label, url }) => (
            <View key={name} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
              <Text variant="bodyMedium">{label}</Text>
              {url ? (
                <Button
                  variant="ghost"
                  size="sm"
                  label={tx('keys.getKey')}
                  onPress={() => void Linking.openURL(url)}
                  style={{ alignSelf: 'flex-start' }}
                />
              ) : null}
              {PROVIDER_KEYS[name].map(field => {
                const state = settings?.providers[name]?.[field];
                const value = draft[name]?.[field];
                const removing = value === null;
                return (
                  <View key={field} style={{ gap: 4 }}>
                    <TextField
                      label={tx(`keys.field.${field}`, { defaultValue: field })}
                      placeholder={tx('placeholders.apiKey')}
                      value={value ?? ''}
                      editable={!removing}
                      onChangeText={v => set(name, field, v)}
                      secret
                      autoCapitalize="none"
                      autoCorrect={false}
                      hint={removing ? tx('keys.willRemove') : stateText(state)}
                    />
                    {state?.source === 'user' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        label={removing ? tx('keys.keep') : tx('common.removeKey')}
                        onPress={() => set(name, field, removing ? '' : null)}
                        style={{ alignSelf: 'flex-start' }}
                      />
                    ) : null}
                  </View>
                );
              })}
            </View>
          ))}
        </Section>
      ))}
      <ErrorNote error={save.error} />
      <FormFooter
        label={changed || !skippable ? submitLabel : tx('setup.finish')}
        busy={save.isPending}
        onSubmit={submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
});
