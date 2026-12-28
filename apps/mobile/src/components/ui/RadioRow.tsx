import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Circle, CircleDot } from 'lucide-react-native';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';

/** One choice in a radio-style list; the whole row is the target. */
export function RadioRow({
  selected,
  onPress,
  label,
  children,
}: {
  selected: boolean;
  onPress: () => void;
  label: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const Icon = selected ? CircleDot : Circle;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      android_ripple={{ color: colors.muted }}
      style={[styles.row, { borderColor: selected ? colors.primary : colors.border, backgroundColor: colors.card }]}
    >
      <Icon size={20} color={selected ? colors.primary : colors.textDim} />
      <View style={styles.body}>{children}</View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    minHeight: TOUCH,
  },
  body: { flex: 1, gap: 2 },
});
