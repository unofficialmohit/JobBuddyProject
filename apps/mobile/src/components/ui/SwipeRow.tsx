import { useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { LucideIcon } from '@mobile/components/ui/icons';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@mobile/components/ui/Text';
import { haptics } from '@mobile/lib/haptics';
import { spacing, useTheme, type Colors } from '@mobile/theme';
import { duration, FLICK_BACK, project, rubberBand, spring } from '@mobile/theme/motion';

/** Pulled this far (points), letting go does it. */
const REACH = 88;

export type SwipeAction = {
  label: string;
  icon: LucideIcon;
  /** the background once letting go does it, and the text on it */
  tone: { back: keyof Colors; text: keyof Colors };
  /** the row is gone from the list afterwards, so it goes on out of the screen instead of coming back */
  leaves: boolean;
  run: () => void;
};

type Side = 1 | -1;

/**
 * A list row that can be pulled aside: to the right for one action, to the left for another. It follows the finger, taps
 * once when letting go would do it, and a flick back calls it off. The same actions must also be reachable another way
 * (accessibility actions on the row, buttons on its page).
 */
export function SwipeRow({ right, left, children }: { right?: SwipeAction; left?: SwipeAction; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const fingerStart = useSharedValue(0);
  const armed = useSharedValue<Side | 0>(0); // the side whose action runs on letting go
  const gone = useSharedValue(false);

  // only plain values go into the gesture: it runs on the UI thread
  const can = { right: !!right, left: !!left };
  const leaves = { right: !!right?.leaves, left: !!left?.leaves };
  const tap = () => haptics.impact();
  // What shows beside the row exists only while it is pulled: a list has many rows, and most are never swiped. Running an
  // action may change what the row offers next; the words beside it stay until the row is back in place.
  const [beside, setBeside] = useState<{ right?: SwipeAction; left?: SwipeAction } | null>(null);
  const grabbed = () => setBeside({ right, left });
  const settled = () => setBeside(null);
  const run = (side: Side) => (side === 1 ? right : left)?.run();

  const pan = usePanGesture({
    enabled: can.right || can.left,
    // sideways only: anything that starts up or down stays a scroll
    activeOffsetX: [-14, 14],
    failOffsetY: [-10, 10],
    onActivate: e => {
      if (gone.get()) return;
      cancelAnimation(x);
      scheduleOnRN(grabbed);
      dragStart.set(x.get());
      fingerStart.set(e.translationX);
    },
    onUpdate: e => {
      if (gone.get()) return;
      const next = dragStart.get() + e.translationX - fingerStart.get();
      const able = next > 0 ? can.right : can.left;
      x.set(able ? next : rubberBand(next, width) / 2);
      const side = !able || Math.abs(next) < REACH ? 0 : next > 0 ? 1 : -1;
      if (side === armed.get()) return;
      armed.set(side);
      if (side !== 0) scheduleOnRN(tap);
    },
    onDeactivate: e => {
      if (gone.get()) return;
      const side: Side = x.get() > 0 ? 1 : -1;
      const pulled = x.get() * side;
      const speed = e.velocityX * side; // positive: still going outwards
      const able = side === 1 ? can.right : can.left;
      const far = pulled >= REACH || (pulled > spacing.xl && pulled + project(speed) > width / 2);
      if (able && far && !e.canceled && speed > -FLICK_BACK) {
        if (armed.get() !== side) scheduleOnRN(tap); // a flick that never got as far as the tap
        if (side === 1 ? leaves.right : leaves.left) {
          gone.set(true);
          armed.set(side);
          x.set(
            withSpring(side * width, { ...spring.dismiss, duration: 200, velocity: e.velocityX }, finished => {
              if (finished) scheduleOnRN(run, side);
            }),
          );
          return;
        }
        scheduleOnRN(run, side);
      }
      armed.set(0);
      x.set(
        withSpring(0, { ...spring.release, velocity: e.canceled ? 0 : e.velocityX }, finished => {
          if (finished) scheduleOnRN(settled);
        }),
      );
    },
  });

  const moved = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));

  return (
    <View style={styles.clip}>
      {beside?.right ? <Under side={1} action={beside.right} x={x} armed={armed} /> : null}
      {beside?.left ? <Under side={-1} action={beside.left} x={x} armed={armed} /> : null}
      <GestureDetector gesture={pan}>
        <Animated.View style={moved}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

/** What shows beside the row while it is pulled: grey at first, in colour once letting go does it. */
function Under({
  side,
  action: { icon: Icon, label, tone },
  x,
  armed,
}: {
  side: Side;
  action: SwipeAction;
  x: SharedValue<number>;
  armed: SharedValue<Side | 0>;
}) {
  const { colors } = useTheme();
  const shown = useAnimatedStyle(() => ({ opacity: x.get() * side > 0 ? 1 : 0 }));
  const lit = useAnimatedStyle(() => ({
    opacity: withTiming(armed.get() === side ? 1 : 0, { duration: duration.press }),
  }));
  const place = [StyleSheet.absoluteFill, styles.under, side === -1 && styles.fromRight];
  const content = (color: keyof Colors) => (
    <>
      <Icon size={20} color={colors[color]} />
      <Text variant="smallMedium" color={color} numberOfLines={1}>
        {label}
      </Text>
    </>
  );
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, shown]}
    >
      <View style={[place, { backgroundColor: colors.muted }]}>{content('textDim')}</View>
      <Animated.View style={[place, { backgroundColor: colors[tone.back] }, lit]}>{content(tone.text)}</Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  under: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.md },
  fromRight: { flexDirection: 'row-reverse' },
});
