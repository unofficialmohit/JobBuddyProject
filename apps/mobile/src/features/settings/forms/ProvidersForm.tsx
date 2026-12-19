import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { toast } from 'sonner-native';
import { PROVIDER_KEYS, type ProviderName, type SecretState } from '@jobbuddy/shared';
import { Button, ErrorNote, Section, Text, TextField } from '@mobile/components/ui';
import { useSaveProviders, useSettings } from '@mobile/features/account/api';
import { FormFooter } from '@mobile/features/settings/forms/FormFooter';
import { gap } from '@mobile/features/settings/forms/styles';
import { tx } from '@mobile/i18n';
import type { FormProps } from '@mobile/lib/form';
import { radius, spacing, useTheme } from '@mobile/theme';

const GROUPS: { key: 'sources' | 'finders'; providers: { name: ProviderName; label: string }[] }[] = [
  {
    key: 'sources',
    providers: [
      { name: 'adzuna', label: 'Adzuna' },
      { name: 'careerjet', label: 'Careerjet' },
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
          {group.providers.map(({ name, label }) => (
            <View key={name} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.card }]}>
              <Text variant="bodyMedium">{label}</Text>
              {PROVIDER_KEYS[name].map(field => {
                const state = settings?.providers[name]?.[field];
                const value = draft[name]?.[field];
                const removing = value === null;
                return (
                  <View key={field} style={{ gap: 4 }}>
                    <TextField
                      label={tx(`keys.field.${field}`, { defaultValue: field })}
                      value={value ?? ''}
                      editable={!removing}
                      onChangeText={v => set(name, field, v)}
                      secret={field !== 'referer'}
                      keyboardType={field === 'referer' ? 'url' : 'default'}
                      placeholder={field === 'referer' ? 'https://your-site.example' : undefined}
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
