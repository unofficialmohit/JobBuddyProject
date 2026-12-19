import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { X } from 'lucide-react-native';
import { Field } from '@mobile/components/ui/Field';
import { Text } from '@mobile/components/ui/Text';
import { tx } from '@mobile/i18n';
import { fonts, radius, spacing, TOUCH, useTheme } from '@mobile/theme';

type Props = {
  label: string;
  hint?: string;
  error?: string;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
};

/** A list of short values: type one and press return (or a comma) to add it; tap × to remove. */
export function ChipInput({ label, hint, error, value, onChange, placeholder }: Props) {
  const { colors } = useTheme();
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const parts = raw
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const next = [...value];
    for (const p of parts) if (!next.some(v => v.toLowerCase() === p.toLowerCase())) next.push(p);
    if (next.length !== value.length) onChange(next);
    setDraft('');
  };
  return (
    <Field label={label} hint={hint} error={error}>
      <View style={[styles.box, { borderColor: error ? colors.danger : colors.input, backgroundColor: colors.card }]}>
        {value.map(v => (
          <View key={v} style={[styles.chip, { backgroundColor: colors.secondary }]}>
            <Text variant="small">{v}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tx('common.remove', { name: v })}
              hitSlop={12}
              onPress={() => onChange(value.filter(x => x !== v))}
            >
              <X size={16} color={colors.textDim} />
            </Pressable>
          </View>
        ))}
        <TextInput
          accessibilityLabel={label}
          value={draft}
          onChangeText={t => (t.endsWith(',') ? add(t) : setDraft(t))}
          onSubmitEditing={() => add(draft)}
          onBlur={() => draft.trim() && add(draft)}
          submitBehavior="submit"
          placeholder={value.length ? undefined : placeholder}
          placeholderTextColor={colors.textDim}
          returnKeyType="done"
          style={[styles.input, { color: colors.text }]}
        />
      </View>
    </Field>
  );
}

/** Choose any number of options (work mode, job type, weekdays). */
export function ToggleChips<T extends string | number>({
  options,
  labels,
  value,
  onChange,
  label,
  error,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  value: T[];
  onChange: (next: T[]) => void;
  label: string;
  error?: string;
}) {
  const { colors } = useTheme();
  return (
    <Field label={label} error={error}>
      <View style={styles.row} accessibilityRole="none">
        {options.map(o => {
          const on = value.includes(o);
          return (
            <Pressable
              key={String(o)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={labels[o]}
              onPress={() => onChange(on ? value.filter(v => v !== o) : [...value, o])}
              style={[
                styles.toggle,
                { borderColor: on ? colors.primary : colors.input, backgroundColor: on ? colors.primary : colors.card },
              ]}
            >
              <Text variant="smallMedium" style={{ color: on ? colors.onPrimary : colors.text }}>
                {labels[o]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Field>
  );
}

/** Pick exactly one (tabs above a list). */
export function Segmented<T extends string>({
  options,
  labels,
  value,
  onChange,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (v: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: colors.muted }]} accessibilityRole="tablist">
      {options.map(o => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o)}
            style={[styles.segmentItem, on && { backgroundColor: colors.card }]}
          >
            <Text variant="smallMedium" color={on ? 'text' : 'textDim'} numberOfLines={1}>
              {labels[o]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    padding: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.sm,
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 4,
  },
  input: { flexGrow: 1, minWidth: 120, minHeight: 36, fontFamily: fonts.regular, fontSize: 16, paddingHorizontal: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  toggle: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  segment: { flexDirection: 'row', borderRadius: radius.md, padding: 3 },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
});
