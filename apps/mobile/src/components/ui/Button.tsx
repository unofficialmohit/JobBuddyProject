import type { ReactNode } from 'react';
import type { LucideIcon } from '@mobile/components/ui/icons';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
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
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

/** Buttons: 48dp tall, sink a little under the finger, a spinner while busy (the label stays). */
export function Button({
  label,
  onPress,
  variant = 'primary',
  busy,
  disabled,
  icon: Icon,
  size = 'md',
  block,
  accessibilityHint,
  style,
}: Props) {
  const { colors } = useTheme();
  const off = disabled || busy;
  const filled = variant === 'primary' || variant === 'danger';
  const bg = { primary: colors.primary, danger: colors.danger, outline: colors.card, ghost: 'transparent' }[variant];
  const fg = filled ? colors.onPrimary : colors.text;
  return (
    <Touchable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      hitSlop={size === 'sm' ? 4 : undefined}
      pressedStyle={filled ? undefined : { backgroundColor: colors.muted }}
      style={[
        styles.base,
        { backgroundColor: bg, opacity: disabled && !busy ? 0.5 : 1 },
        variant === 'outline' && { borderWidth: 1, borderColor: colors.input },
        size === 'sm' && styles.sm,
        block && styles.block,
        style,
      ]}
    >
      <View style={styles.row}>
        {busy ? <ActivityIndicator size="small" color={fg} /> : Icon ? <Icon size={18} color={fg} /> : null}
        <Text variant="bodyMedium" style={{ color: fg }} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Touchable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  sm: { minHeight: 40, paddingHorizontal: spacing.sm },
  block: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  icon: { width: TOUCH, height: TOUCH, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 7, bottom: 7, borderRadius: radius.pill, padding: 1 },
});

/** An icon-only button: 48dp target, required label for screen readers. */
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
  return (
    <Touchable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      sink={0.95}
      pressedStyle={{ backgroundColor: colors.muted }}
      style={styles.icon}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Icon size={20} color={color ?? colors.textDim} />
      )}
      {badge ? <View style={[styles.badge, { backgroundColor: colors.background }]}>{badge}</View> : null}
    </Touchable>
  );
}
