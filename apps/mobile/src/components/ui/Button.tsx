import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from '@mobile/components/ui/Text';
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

/** Buttons: 48dp tall, ripple feedback, a spinner while busy (the label stays, so the width does not jump). */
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
  const bg =
    variant === 'primary'
      ? colors.primary
      : variant === 'danger'
        ? colors.danger
        : variant === 'outline'
          ? colors.card
          : 'transparent';
  const fg = variant === 'primary' ? colors.onPrimary : variant === 'danger' ? colors.onPrimary : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      android_ripple={{ color: variant === 'primary' ? '#ffffff33' : colors.muted }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: bg, opacity: off && !busy ? 0.5 : pressed ? 0.9 : 1 },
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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  sm: { minHeight: 40, paddingHorizontal: spacing.sm },
  block: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  icon: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 7, bottom: 7, borderRadius: radius.pill, padding: 1 },
});

/** A square icon-only button: 48dp target, required label for screen readers. */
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      android_ripple={{ color: colors.muted, borderless: true, radius: TOUCH / 2 }}
      style={styles.icon}
    >
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Icon size={20} color={color ?? colors.textDim} />
      )}
      {badge ? <View style={[styles.badge, { backgroundColor: colors.background }]}>{badge}</View> : null}
    </Pressable>
  );
}
