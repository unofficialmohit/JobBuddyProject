import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { Touchable } from '@mobile/components/ui/Touchable';
import { haptics } from '@mobile/lib/haptics';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';
import { duration, SCROLL_DELAY, transition } from '@mobile/theme/motion';

/** One choice in a radio-style list; the whole row is the target. The dot grows into its ring when it is picked. */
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
  const reduce = useReducedMotion();
  return (
    <Touchable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={() => {
        if (!selected) haptics.selection();
        onPress();
      }}
      sink={0.985}
      unstable_pressDelay={SCROLL_DELAY}
      style={[styles.row, { borderColor: selected ? colors.primary : colors.border, backgroundColor: colors.card }]}
    >
      <Animated.View style={[styles.ring, { borderColor: selected ? colors.primary : colors.textDim }]}>
        <Animated.View
          style={[
            styles.dot,
            {
              backgroundColor: colors.primary,
              opacity: selected ? 1 : 0,
              transform: [{ scale: selected || reduce ? 1 : 0.4 }],
            },
          ]}
        />
      </Animated.View>
      <View style={styles.body}>{children}</View>
    </Touchable>
  );
}

const blend = { transitionDuration: duration.small, transitionTimingFunction: transition.out };

const styles = {
  ...StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      borderWidth: 1,
      borderRadius: radius.lg,
      borderCurve: 'continuous',
      padding: spacing.md,
      minHeight: TOUCH,
    },
    body: { flex: 1, gap: 2 },
  }),
  ring: {
    width: 20,
    height: 20,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    transitionProperty: 'borderColor' as const,
    ...blend,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: radius.pill,
    transitionProperty: ['opacity' as const, 'transform' as const],
    ...blend,
  },
};
