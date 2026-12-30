import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Text } from '@mobile/components/ui/Text';
import { errorMessage } from '@mobile/api/client';
import { radius, spacing, useTheme } from '@mobile/theme';
import { appear, duration, transition } from '@mobile/theme/motion';

export function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Animated.View entering={appear} style={[styles.empty, { backgroundColor: colors.muted }]}>
      <Text variant="subheading" center>
        {title}
      </Text>
      {body ? (
        <Text variant="small" color="textDim" center>
          {body}
        </Text>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </Animated.View>
  );
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Animated.View entering={appear}>
      <Text variant="small" color="danger" accessibilityLiveRegion="polite">
        {errorMessage(error)}
      </Text>
    </Animated.View>
  );
}

/** How far a long task is, from 0 to 1. The bar slides on to each new value. */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const percent = Math.round(100 * Math.min(1, Math.max(0, value)));
  return (
    <View
      style={[styles.track, { backgroundColor: colors.muted }]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <Animated.View
        style={[
          styles.bar,
          {
            backgroundColor: colors.primary,
            transform: [{ translateX: `${percent - 100}%` }],
            transitionProperty: 'transform',
            transitionDuration: reduce ? 0 : duration.sheet,
            transitionTimingFunction: transition.out,
          },
        ]}
      />
    </View>
  );
}

/** A soft pulsing block that keeps the layout's shape while data loads (still under reduced motion). */
export function Skeleton({ height = 16, width = '100%' }: { height?: number; width?: DimensionValue }) {
  const { colors } = useTheme();
  const reduce = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (!reduce) o.set(withRepeat(withTiming(0.5, { duration: 800 }), -1, true));
  }, [o, reduce]);
  const anim = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View style={[{ height, width, borderRadius: radius.sm, backgroundColor: colors.muted }, anim]} />;
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <View style={styles.list} accessibilityLabel="Loading" accessible>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.item}>
          <Skeleton height={18} width="70%" />
          <Skeleton height={14} width="45%" />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    gap: spacing.xs,
  },
  action: { marginTop: spacing.xs, alignItems: 'center' },
  list: { gap: spacing.md, paddingVertical: spacing.md },
  item: { gap: spacing.xs },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: radius.pill },
});
