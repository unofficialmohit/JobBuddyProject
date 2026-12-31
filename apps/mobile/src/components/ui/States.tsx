import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Button } from '@mobile/components/ui/Button';
import type { LucideIcon } from '@mobile/components/ui/icons';
import { Text } from '@mobile/components/ui/Text';
import { errorMessage } from '@mobile/api/client';
import { tx } from '@mobile/i18n';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';
import { appear, duration, transition } from '@mobile/theme/motion';

/** Nothing to show: the plain fact, what appears here and how, and the step that fills it. */
export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  /** only where the list would fill the screen */
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Animated.View entering={appear} style={[styles.empty, Icon && styles.emptyPage]}>
      {Icon ? <Icon size={48} strokeWidth={1.25} color={colors.textDim} style={styles.emptyIcon} /> : null}
      <Text variant="subheading" center>
        {title}
      </Text>
      {body ? (
        <Text variant="small" color="textDim" center style={styles.emptyBody}>
          {body}
        </Text>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </Animated.View>
  );
}

/** What went wrong, in red: an error, or the words for it. */
export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Animated.View entering={appear}>
      <Text variant="small" color="danger" accessibilityLiveRegion="polite">
        {typeof error === 'string' ? error : errorMessage(error)}
      </Text>
    </Animated.View>
  );
}

/** Something could not be loaded: what went wrong, and another try. */
export function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <View style={styles.failed}>
      <ErrorNote error={error} />
      <Button label={tx('common.retry')} variant="outline" size="sm" onPress={onRetry} />
    </View>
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

/** What is inside pulses softly as one, with a single animation (still under reduced motion). */
function Pulse({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (!reduce) o.set(withRepeat(withTiming(0.5, { duration: 800 }), -1, true));
    return () => cancelAnimation(o);
  }, [o, reduce]);
  const pulsing = useAnimatedStyle(() => ({ opacity: o.get() }));
  return (
    <Animated.View style={pulsing} accessible accessibilityLabel={tx('common.loading')}>
      {children}
    </Animated.View>
  );
}

function Block({ height, width = '100%' }: { height: number; width?: DimensionValue }) {
  const { colors } = useTheme();
  return <View style={{ height, width, borderRadius: radius.sm, backgroundColor: colors.muted }} />;
}

/** Keeps the place of one thing that is loading. */
export const Skeleton = ({ height, width }: { height: number; width?: DimensionValue }) => (
  <Pulse>
    <Block height={height} width={width} />
  </Pulse>
);

/** Titles of real rows are not equally long either. */
const WIDTHS = ['62%', '48%', '71%', '55%'] as const;

/** The rows of a list before they arrive, in the shape of a `Row`. */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  const { colors } = useTheme();
  return (
    <Pulse>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={[styles.item, { borderBottomColor: colors.border }]}>
          <Block height={16} width={WIDTHS[i % WIDTHS.length]} />
          <Block height={12} width={WIDTHS[(i + 1) % WIDTHS.length]} />
        </View>
      ))}
    </Pulse>
  );
}

/** The fields of a form before they arrive: a label and its box. */
export const FormSkeleton = ({ fields = 4 }: { fields?: number }) => (
  <Pulse>
    <View style={styles.form}>
      {Array.from({ length: fields }, (_, i) => (
        <View key={i} style={styles.field}>
          <Block height={14} width="30%" />
          <Block height={TOUCH} />
        </View>
      ))}
    </View>
  </Pulse>
);

const styles = StyleSheet.create({
  empty: { alignItems: 'center', paddingVertical: spacing.xl, gap: spacing.xs },
  emptyPage: { paddingVertical: spacing.xxxl },
  emptyIcon: { marginBottom: spacing.xs },
  emptyBody: { maxWidth: 320 },
  action: { marginTop: spacing.sm, alignItems: 'center' },
  failed: { alignItems: 'flex-start', gap: spacing.sm, paddingVertical: spacing.sm },
  item: {
    gap: 10,
    marginRight: -spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  form: { gap: spacing.lg },
  field: { gap: spacing.xs },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  bar: { height: '100%', borderRadius: radius.pill },
});
