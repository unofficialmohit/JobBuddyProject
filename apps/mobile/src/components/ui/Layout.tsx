import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, View, type ViewStyle } from 'react-native';
import { Text } from '@mobile/components/ui/Text';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';

/** Page title with an optional line under it and actions on the right. */
export function Header({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View style={styles.flex}>
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="small" color="textDim">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

/** A titled group of content. */
export function Section({
  title,
  right,
  children,
  style,
}: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.section, style]}>
      <View style={styles.sectionHead}>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

/**
 * A tappable row in a list; the whole row is the target. Without onPress it is a plain card, and its content stays
 * reachable for screen readers piece by piece (iOS reads an accessible view as one element, buttons in it included).
 */
export function Row({
  onPress,
  children,
  accessibilityLabel,
  selected,
}: {
  onPress?: () => void;
  children: ReactNode;
  accessibilityLabel?: string;
  selected?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessible={Boolean(onPress)}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      android_ripple={{ color: colors.muted }}
      style={[styles.row, { backgroundColor: selected ? colors.accent : colors.card, borderColor: colors.border }]}
    >
      {children}
    </Pressable>
  );
}

export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.switchRow, disabled && styles.dim]}
    >
      <View style={styles.flex}>
        <Text variant="bodyMedium">{label}</Text>
        {hint ? (
          <Text variant="caption" color="textDim">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.primary, false: colors.input }}
        thumbColor={colors.card}
        importantForAccessibility="no"
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  right: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  section: { gap: spacing.sm, marginTop: spacing.xl },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: spacing.md,
    minHeight: TOUCH,
    overflow: 'hidden',
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: TOUCH },
  dim: { opacity: 0.55 },
});
