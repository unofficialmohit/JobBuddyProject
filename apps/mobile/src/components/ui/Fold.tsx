import { useDeferredValue, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronDown } from '@mobile/components/ui/icons';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { Text } from '@mobile/components/ui/Text';
import { Touchable } from '@mobile/components/ui/Touchable';
import { spacing, TOUCH, useTheme, type Colors } from '@mobile/theme';
import { curve, duration, SCROLL_DELAY, transition } from '@mobile/theme/motion';

/**
 * Content that opens and closes in place. The page makes room for it once, and then it only fades and slides in: a height
 * that grows would lay out the whole page again on every frame. Closed content is not kept, unless `keep` is set: then it
 * stays alive out of sight, with what was typed, picked or started in it.
 */
export function Fold({ open, keep = false, children }: { open: boolean; keep?: boolean; children: ReactNode }) {
  const [was, setWas] = useState(open);
  const [toggled, setToggled] = useState(false); // what is open from the start is simply there
  if (open !== was) {
    setWas(open);
    setToggled(true);
  }
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);

  if (!open && !(keep && opened)) return null;
  return (
    <Content open={open} arrives={toggled}>
      {children}
    </Content>
  );
}

function Content({ open, arrives, children }: { open: boolean; arrives: boolean; children: ReactNode }) {
  const shown = useSharedValue(arrives ? 0 : 1);
  useEffect(() => {
    const arrive = () => withTiming(1, { duration: duration.enter, easing: curve.out });
    shown.set(open ? (arrives ? arrive() : 1) : 0);
  }, [open, arrives, shown]);
  const style = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: (shown.get() - 1) * spacing.xs }],
  }));
  return <Animated.View style={[!open && styles.closed, style]}>{children}</Animated.View>;
}

/** The arrow on the row that opens a `Fold`: it turns over instead of being swapped. */
export function FoldArrow({ open, color }: { open: boolean; color: string }) {
  const reduce = useReducedMotion();
  return (
    <Animated.View
      style={{
        alignSelf: 'flex-start', // its own size, also in a taller row: it turns around its middle
        transform: [{ rotate: open ? '180deg' : '0deg' }],
        transitionProperty: 'transform',
        transitionDuration: reduce ? 0 : duration.move,
        transitionTimingFunction: transition.out,
      }}
    >
      <ChevronDown size={20} color={color} />
    </Animated.View>
  );
}

/** A section folded to one row: its title and how it stands in a few words. A tap opens the rest in place. */
export function FoldSection({
  title,
  summary,
  summaryColor = 'textDim',
  children,
}: {
  title: string;
  summary?: string;
  summaryColor?: keyof Colors;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const unfolded = useDeferredValue(open); // the row answers the tap first, then the content is built
  return (
    <View style={[styles.section, { borderTopColor: colors.border }]}>
      <Touchable
        accessibilityRole="button"
        accessibilityLabel={summary ? `${title}: ${summary}` : title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(v => !v)}
        sink={1} // as wide as the page: it lights up, the row stays still
        unstable_pressDelay={SCROLL_DELAY}
        pressedStyle={{ backgroundColor: colors.muted }}
        style={styles.head}
      >
        <Text variant="subheading" style={styles.title}>
          {title}
        </Text>
        <Text variant="small" color={summaryColor} numberOfLines={1} style={styles.summary}>
          {summary}
        </Text>
        <View>
          <FoldArrow open={open} color={colors.textDim} />
        </View>
      </Touchable>
      <Fold open={unfolded} keep>
        <View style={styles.body}>{children}</View>
      </Fold>
    </View>
  );
}

const styles = StyleSheet.create({
  closed: { display: 'none' },
  section: { borderTopWidth: StyleSheet.hairlineWidth },
  // reaches into the page's side padding, so a press lights up the full width
  head: {
    minHeight: TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginHorizontal: -spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xxs,
  },
  title: { maxWidth: '60%' },
  summary: { flex: 1, textAlign: 'right' },
  body: { gap: spacing.sm, paddingTop: spacing.xxs, paddingBottom: spacing.md },
});
