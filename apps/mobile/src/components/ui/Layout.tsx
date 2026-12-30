import type { ReactNode } from 'react';
import { StyleSheet, Switch, View, type ViewStyle } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { BACK_INSET } from '@mobile/components/ui/BackButton';
import { Text } from '@mobile/components/ui/Text';
import { Touchable } from '@mobile/components/ui/Touchable';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';
import { SCROLL_DELAY } from '@mobile/theme/motion';

/**
 * Page title with an optional line under it, a back button on the left and actions on the right. The title and the
 * buttons share one centre line at any text size; the line under the title is outside that row.
 */
export function Header({
  title,
  subtitle,
  left,
  right,
}: {
  title: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <View style={[styles.header, !left && styles.headerTop]}>
      <View style={styles.headerRow}>
        {left}
        <Text variant="title" accessibilityRole="header" style={styles.headerTitle}>
          {title}
        </Text>
        {right ? <View style={styles.right}>{right}</View> : null}
      </View>
      {subtitle ? (
        <Text variant="small" color="textDim" style={[styles.subtitle, left ? styles.besideBack : null]}>
          {subtitle}
        </Text>
      ) : null}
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
    <Touchable
      onPress={onPress}
      disabled={!onPress}
      accessible={Boolean(onPress)}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      sink={0.985} // a wide card moves as far at its edges as a button does
      unstable_pressDelay={SCROLL_DELAY}
      style={[styles.row, { backgroundColor: selected ? colors.accent : colors.card, borderColor: colors.border }]}
    >
      {children}
    </Touchable>
  );
}

/** Rows that belong together, in one rounded card with thin lines between them. */
export function Group({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.groupRows}>{children}</View>
    </View>
  );
}

/** A row of a `Group` that opens something: a small mark on the left, an arrow on the right. */
export function GroupRow({
  mark,
  onPress,
  accessibilityLabel,
  children,
}: {
  mark: ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Touchable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      sink={1} // part of a card: it lights up, the card stays still
      unstable_pressDelay={SCROLL_DELAY}
      pressedStyle={{ backgroundColor: colors.muted }}
      style={styles.groupRow}
    >
      <View style={styles.mark}>{mark}</View>
      <View style={[styles.groupBody, { borderTopColor: colors.border }]}>
        <View style={styles.flex}>{children}</View>
        <ChevronRight size={18} color={colors.textDim} />
      </View>
    </Touchable>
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
    <Touchable
      sink={1} // the switch itself is what moves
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
    </Touchable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  header: { paddingBottom: spacing.sm },
  headerTop: { paddingTop: spacing.xxs },
  // as tall as a button, so a title sits at the same height with and without buttons beside it
  headerRow: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH },
  headerTitle: { flex: 1 },
  subtitle: { marginTop: -spacing.xxs },
  besideBack: { marginLeft: BACK_INSET },
  right: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center', marginLeft: spacing.sm },
  section: { gap: spacing.sm, marginTop: spacing.xl },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  row: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    padding: spacing.md,
    minHeight: TOUCH,
  },
  group: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  // every row draws the line above it; the first one is pushed out of the card
  groupRows: { marginTop: -StyleSheet.hairlineWidth },
  groupRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.sm, paddingLeft: spacing.md },
  mark: { width: 32, alignItems: 'center', justifyContent: 'center' },
  groupBody: {
    flex: 1,
    minHeight: TOUCH + spacing.xxs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingRight: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: TOUCH },
  dim: { opacity: 0.55 },
});
