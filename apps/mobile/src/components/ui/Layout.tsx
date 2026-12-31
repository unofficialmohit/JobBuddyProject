import type { ReactNode } from 'react';
import { StyleSheet, Switch, View, type StyleProp, type SwitchProps, type ViewStyle } from 'react-native';
import { GlassGroup } from '@mobile/components/ui/Glass';
import { ChevronRight } from '@mobile/components/ui/icons';
import { Text } from '@mobile/components/ui/Text';
import { Touchable, type TouchableProps } from '@mobile/components/ui/Touchable';
import { spacing, TOUCH, useTheme } from '@mobile/theme';
import { SCROLL_DELAY } from '@mobile/theme/motion';

/**
 * The title row of a screen: a back button on the left, the title, actions on the right (round glass), all on one centre
 * line at any text size. It goes into `Screen` as its `header`, so it stays in place; what explains the screen is content.
 * `tab`: the screen of a tab; `inner`: one opened from another; `small`: one whose page starts with a heading of its own.
 */
export function Header({
  title,
  left,
  right,
  size = left ? 'inner' : 'tab',
}: {
  title: string;
  left?: ReactNode;
  right?: ReactNode;
  size?: keyof typeof TITLE;
}) {
  return (
    <View style={styles.header}>
      {left}
      <Text
        variant={TITLE[size]}
        accessibilityRole="header"
        numberOfLines={size === 'small' ? 1 : 2}
        style={styles.headerTitle}
      >
        {title}
      </Text>
      {right ? <GlassGroup style={styles.right}>{right}</GlassGroup> : null}
    </View>
  );
}

const TITLE = { tab: 'title', inner: 'barTitle', small: 'subheading' } as const;

/**
 * A titled part of a page. `rows`: what follows is rows, which bring their own space. `quiet`: rows that speak for
 * themselves (settings, facts), so their title is only a small grey name.
 */
export function Section({
  title,
  right,
  rows = false,
  quiet = false,
  children,
  style,
}: {
  title: string;
  right?: ReactNode;
  rows?: boolean;
  quiet?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.section, (rows || quiet) && styles.sectionOfRows, style]}>
      <View style={styles.sectionHead}>
        <Text
          variant={quiet ? 'smallMedium' : 'heading'}
          color={quiet ? 'textDim' : 'text'}
          accessibilityRole="header"
          style={styles.shrink}
        >
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

/**
 * One row of a list: plain text on the page with a thin line under it, no box. It reaches into the page's side padding,
 * so a press lights up the full width. Without onPress its content stays reachable for screen readers piece by piece
 * (iOS reads an accessible view as one element, buttons in it included).
 */
export function Row({
  mark,
  opens = false,
  onPress,
  children,
  ...rest
}: Omit<TouchableProps, 'style' | 'children'> & {
  /** a small icon or dot in front of the text */
  mark?: ReactNode;
  /** shows an arrow, for settings: a tap opens another screen */
  opens?: boolean;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const line = (
    <View style={[styles.rowLine, { borderBottomColor: colors.border }]}>
      {mark ? <View style={styles.mark}>{mark}</View> : null}
      <View style={styles.rowText}>{children}</View>
      {opens ? <ChevronRight size={18} color={colors.textDim} /> : null}
    </View>
  );
  if (!onPress) return <View style={styles.row}>{line}</View>;
  return (
    <Touchable
      accessibilityRole="button"
      {...rest}
      onPress={onPress}
      sink={1} // as wide as the page: it lights up, the row stays still
      unstable_pressDelay={SCROLL_DELAY}
      pressedColor={colors.muted}
      style={styles.row}
    >
      {line}
    </Touchable>
  );
}

/** Names and their values, one pair to a line. */
export function Facts({ facts }: { facts: [name: string, value: string][] }) {
  const { colors } = useTheme();
  return (
    <View>
      {facts.map(([name, value]) => (
        <View
          key={name}
          accessible
          accessibilityLabel={`${name}: ${value}`}
          style={[styles.fact, { borderBottomColor: colors.border }]}
        >
          <Text variant="small" color="textDim" style={styles.factName}>
            {name}
          </Text>
          <Text variant="smallMedium" style={styles.factValue}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The phone's own switch in the app's colours. */
export function Toggle(props: SwitchProps) {
  const { colors, dark } = useTheme();
  const darkThumb = props.value ? colors.text : colors.textDim; // the page's own dark colour would hide it
  return (
    <Switch
      trackColor={{ true: colors.primary, false: colors.input }}
      thumbColor={dark ? darkThumb : colors.card}
      {...props}
    />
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
      <Toggle value={value} onValueChange={onChange} disabled={disabled} importantForAccessibility="no" />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  shrink: { flexShrink: 1 },
  // as tall as a button, so a title sits at the same height with and without buttons beside it
  header: { flexDirection: 'row', alignItems: 'center', minHeight: TOUCH, marginBottom: spacing.xxs },
  headerTitle: { flex: 1 },
  right: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center', marginLeft: spacing.sm },
  section: { gap: spacing.sm, marginTop: spacing.xl },
  sectionOfRows: { gap: 0 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  // edge to edge; the line starts where the text does, as in the job list
  row: { marginHorizontal: -spacing.md, paddingLeft: spacing.md },
  rowLine: {
    minHeight: TOUCH + spacing.xxs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  mark: { width: 24, alignItems: 'center' },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    marginRight: -spacing.md,
    paddingRight: spacing.md,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  factName: { flexShrink: 0, maxWidth: '55%' },
  factValue: { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: TOUCH },
  dim: { opacity: 0.55 },
});
