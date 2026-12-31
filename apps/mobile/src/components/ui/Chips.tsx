import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { X } from '@mobile/components/ui/icons';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { Field, outline } from '@mobile/components/ui/Field';
import { Text } from '@mobile/components/ui/Text';
import { Touchable } from '@mobile/components/ui/Touchable';
import { tx } from '@mobile/i18n';
import { haptics } from '@mobile/lib/haptics';
import { fonts, radius, spacing, TOUCH, useTheme } from '@mobile/theme';
import { appear, duration, leave, reflow, transition } from '@mobile/theme/motion';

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
  const [focused, setFocused] = useState(false);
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
      <View style={[styles.box, { backgroundColor: colors.card }, outline(colors, focused, error)]}>
        {value.map(v => (
          <Animated.View
            key={v}
            entering={appear}
            exiting={leave}
            layout={reflow}
            style={[styles.chip, { backgroundColor: colors.secondary }]}
          >
            <Text variant="small">{v}</Text>
            <Touchable
              accessibilityRole="button"
              accessibilityLabel={tx('common.remove', { name: v })}
              hitSlop={12}
              onPress={() => onChange(value.filter(x => x !== v))}
            >
              <X size={16} color={colors.textDim} />
            </Touchable>
          </Animated.View>
        ))}
        <TextInput
          accessibilityLabel={label}
          value={draft}
          onChangeText={t => (t.endsWith(',') ? add(t) : setDraft(t))}
          onSubmitEditing={() => add(draft)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            if (draft.trim()) add(draft);
          }}
          submitBehavior="submit"
          placeholder={value.length ? undefined : placeholder}
          placeholderTextColor={colors.textDim}
          selectionColor={colors.ring}
          cursorColor={colors.primary}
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
            <Touchable
              key={String(o)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={labels[o]}
              hitSlop={4}
              onPress={() => {
                haptics.selection();
                onChange(on ? value.filter(v => v !== o) : [...value, o]);
              }}
              style={[
                styles.toggle,
                { borderColor: on ? colors.primary : colors.input, backgroundColor: on ? colors.primary : colors.card },
              ]}
            >
              <Text variant="smallMedium" color={on ? 'onPrimary' : 'text'} blend>
                {labels[o]}
              </Text>
            </Touchable>
          );
        })}
      </View>
    </Field>
  );
}

/** Pick exactly one (tabs above a list). The raised part slides to the choice. */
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
  const { colors, dark } = useTheme();
  const reduce = useReducedMotion();
  return (
    <View style={[styles.segment, { backgroundColor: colors.muted }]}>
      <View style={styles.segmentItems} accessibilityRole="tablist">
        <Animated.View
          style={[
            styles.pill,
            {
              backgroundColor: dark ? colors.input : colors.card,
              width: `${100 / options.length}%`,
              transform: [{ translateX: `${100 * options.indexOf(value)}%` }],
              transitionProperty: 'transform',
              transitionDuration: reduce ? 0 : duration.move,
              transitionTimingFunction: transition.inOut,
            },
          ]}
        />
        {options.map(o => (
          <Touchable
            key={o}
            accessibilityRole="tab"
            accessibilityState={{ selected: o === value }}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => {
              if (o === value) return;
              haptics.selection();
              onChange(o);
            }}
            style={styles.segmentItem}
          >
            <Text variant="smallMedium" color={o === value ? 'text' : 'textDim'} blend numberOfLines={1}>
              {labels[o]}
            </Text>
          </Touchable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    minHeight: TOUCH,
    borderWidth: 1,
    borderRadius: radius.md,
    borderCurve: 'continuous',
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
  segment: { borderRadius: radius.md, borderCurve: 'continuous', padding: 3 },
  segmentItems: { flexDirection: 'row' },
  pill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.md - 3,
    borderCurve: 'continuous',
    boxShadow: '0 1px 3px rgba(0, 0, 0, 0.12)',
  },
  segmentItem: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
});
