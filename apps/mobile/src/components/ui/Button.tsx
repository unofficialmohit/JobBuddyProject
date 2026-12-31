import type { ReactNode } from 'react';
import type { LucideIcon } from '@mobile/components/ui/icons';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PressableGlass, useInGlassGroup, useRealGlass } from '@mobile/components/ui/Glass';
import { Text } from '@mobile/components/ui/Text';
import { Touchable } from '@mobile/components/ui/Touchable';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';

type Props = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'outline' | 'ghost' | 'danger';
  busy?: boolean;
  disabled?: boolean;
  icon?: LucideIcon;
  size?: 'md' | 'sm';
  block?: boolean;
  /** glass only: words too long for one line go on a second one, instead of being cut off */
  wrap?: boolean;
  /** on this side a button without glass lines its words up with the page */
  edge?: 'left' | 'right';
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Buttons: 48dp tall, a spinner while busy (the label stays). `primary`, one per page, is glass in the app's colour and
 * `outline` clear glass; `ghost` is words in the app's colour, `danger` words in red for what takes something away. In a
 * `GlassGroup` those two are glass as well, so every button of a row answers the finger alike. The words say what
 * happens: an icon is only for what they cannot say (it leaves the app, it adds one more, the mark a job then carries).
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  busy,
  disabled,
  icon: Icon,
  size = 'md',
  block,
  wrap,
  edge,
  accessibilityHint,
  style,
}: Props) {
  const { colors } = useTheme();
  const grouped = useInGlassGroup();
  const real = useRealGlass();
  const off = disabled || busy;
  const faded = !!disabled && !busy;
  const filled = variant === 'primary';
  const glass = filled || variant === 'outline' || grouped;
  // real glass loses its effect inside something see-through, so a button that is off goes grey there instead
  const grey = glass && real && faded;
  const word = { primary: colors.onFill, outline: colors.text, ghost: colors.primary, danger: colors.danger }[variant];
  const fg = grey ? colors.textDim : word;
  const press = {
    accessibilityRole: 'button',
    accessibilityLabel: label,
    accessibilityHint,
    accessibilityState: { disabled: !!off, busy: !!busy },
    disabled: off,
    onPress,
    hitSlop: size === 'sm' ? 4 : undefined,
  } as const;
  const dim = { opacity: faded && !grey ? 0.5 : 1 };
  const face = (
    <View style={styles.row}>
      {busy ? <ActivityIndicator size="small" color={fg} /> : Icon ? <Icon size={18} color={fg} /> : null}
      <Text variant="bodyMedium" center={wrap} style={{ color: fg }} numberOfLines={wrap ? 2 : 1}>
        {label}
      </Text>
    </View>
  );

  if (glass)
    return (
      <PressableGlass
        {...press}
        tint={filled && !grey ? colors.fill : undefined}
        corner={radius.md}
        sink={block ? 1.015 : undefined}
        style={[dim, block && styles.block, style]}
        glassStyle={[styles.base, size === 'sm' && styles.sm, wrap && styles.wrap]}
      >
        {face}
      </PressableGlass>
    );
  return (
    <Touchable
      {...press}
      pressedColor={colors.muted}
      style={[
        styles.base,
        styles.bare,
        dim,
        size === 'sm' && styles.sm,
        block && styles.block,
        edge === 'left' && { alignSelf: 'flex-start', marginLeft: size === 'sm' ? -spacing.sm : -spacing.md },
        edge === 'right' && { marginRight: size === 'sm' ? -spacing.sm : -spacing.md },
        style,
      ]}
    >
      {face}
    </Touchable>
  );
}

/** An icon-only button: 48dp target, required label for screen readers. A circle of glass in a title row or a group. */
export function IconButton({
  icon: Icon,
  label,
  onPress,
  color,
  busy = false,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
  /** shows a spinner in place of the icon and ignores taps while the action runs */
  busy?: boolean;
  /** a small mark on the icon's corner (a tick, a spinner) */
  badge?: ReactNode;
}) {
  const { colors } = useTheme();
  const glass = useInGlassGroup();
  const press = {
    accessibilityRole: 'button',
    accessibilityLabel: label,
    accessibilityState: { busy, disabled: busy },
    disabled: busy,
    onPress,
  } as const;
  const face = (
    <>
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Icon size={20} color={color ?? (glass ? colors.text : colors.textDim)} />
      )}
      {badge ? (
        <View style={[styles.badge, glass && styles.badgeOnGlass, { backgroundColor: colors.background }]}>
          {badge}
        </View>
      ) : null}
    </>
  );
  return glass ? (
    <PressableGlass {...press} {...ROUND}>
      {face}
    </PressableGlass>
  ) : (
    <Touchable {...press} sink={0.95} pressedColor={colors.muted} style={styles.icon}>
      {face}
    </Touchable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: TOUCH, paddingHorizontal: spacing.md, justifyContent: 'center' },
  bare: { borderRadius: radius.md, borderCurve: 'continuous' },
  sm: { minHeight: 40, paddingHorizontal: spacing.sm },
  block: { alignSelf: 'stretch' },
  wrap: { paddingVertical: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  icon: { width: TOUCH, height: TOUCH, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  round: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 7, bottom: 7, borderRadius: radius.pill, padding: 1 },
  badgeOnGlass: { right: 2, bottom: 2 },
});

/** A round piece of glass for one icon: 40dp to see, 48dp to hit. */
export const ROUND = { corner: 20, sink: 1.08, hitSlop: 4, glassStyle: styles.round } as const;
