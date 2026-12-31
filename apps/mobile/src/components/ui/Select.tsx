import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { Check, ChevronDown } from '@mobile/components/ui/icons';
import { Field } from '@mobile/components/ui/Field';
import { PressableGlass } from '@mobile/components/ui/Glass';
import { Sheet, SheetList } from '@mobile/components/ui/Sheet';
import { Text } from '@mobile/components/ui/Text';
import { Touchable } from '@mobile/components/ui/Touchable';
import { tx } from '@mobile/i18n';
import { haptics } from '@mobile/lib/haptics';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';
import { SCROLL_DELAY } from '@mobile/theme/motion';

/** Longer lists than this open scrolled to the current choice. */
const FITS = 15;

export type Option<T extends string> = { value: T; label: string };

/**
 * One choice from a list, picked in a bottom sheet (long lists such as time zones scroll). `compact`: for the filters
 * above a list, where the choice itself says what it is for; its label is the title of the sheet.
 */
export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  hint,
  error,
  compact = false,
}: {
  label: string;
  value: T | undefined;
  options: Option<T>[];
  onChange: (v: T) => void;
  hint?: string;
  error?: string;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find(o => o.value === value);
  // short lists open at the top; long ones (time zones) bring the choice into view with a few rows above it
  const first = options.length > FITS ? Math.max(0, options.findIndex(o => o.value === value) - 3) : 0;
  return (
    <Field label={compact ? undefined : label} hint={hint} error={error}>
      <PressableGlass
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? tx('common.none')}`}
        onPress={() => setOpen(true)}
        corner={radius.md}
        sink={compact ? undefined : 1.015}
        hitSlop={compact ? 4 : undefined}
        style={compact && styles.start}
        glassStyle={[
          styles.box,
          compact ? styles.compact : { borderColor: colors.input },
          error ? { borderColor: colors.danger } : null,
        ]}
      >
        <Text
          variant={compact ? 'smallMedium' : 'body'}
          style={compact ? styles.shrink : styles.flex}
          numberOfLines={1}
          color={current ? 'text' : 'textDim'}
        >
          {current?.label ?? tx('common.choose')}
        </Text>
        <ChevronDown size={compact ? 16 : 20} color={colors.textDim} />
      </PressableGlass>
      <Sheet open={open} onClose={() => setOpen(false)}>
        <Text variant="heading" accessibilityRole="header" style={styles.sheetTitle}>
          {label}
        </Text>
        <SheetList
          data={options}
          keyExtractor={o => o.value}
          initialScrollIndex={first}
          startOffset={first * TOUCH}
          getItemLayout={(_, index) => ({ length: TOUCH, offset: TOUCH * index, index })}
          renderItem={({ item }) => {
            const on = item.value === value;
            return (
              <Touchable
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  if (!on) haptics.selection();
                  onChange(item.value);
                  setOpen(false);
                }}
                sink={1}
                unstable_pressDelay={SCROLL_DELAY}
                pressedColor={colors.muted}
                style={styles.option}
              >
                <Text style={styles.flex} variant={on ? 'bodyMedium' : 'body'}>
                  {item.label}
                </Text>
                {on ? <Check size={20} color={colors.primary} /> : null}
              </Touchable>
            );
          }}
        />
      </Sheet>
    </Field>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  box: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    gap: spacing.xs,
  },
  start: { alignSelf: 'flex-start' },
  compact: { minHeight: 40, gap: 6 },
  sheetTitle: { paddingHorizontal: spacing.md, paddingTop: spacing.xxs, paddingBottom: spacing.sm },
  option: { height: TOUCH, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md },
});
