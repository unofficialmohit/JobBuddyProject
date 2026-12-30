import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { curve, duration, transition } from '@mobile/theme/motion';

/** Content that opens and closes in place: what is below moves along with it. Closed content is not kept. */
export function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  if (open && !mounted) setMounted(true);
  const full = useSharedValue(0); // the height the content wants
  const shown = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    const done = () => setMounted(false);
    shown.set(
      withTiming(open ? 1 : 0, { duration: open ? duration.enter : duration.exit, easing: curve.out }, finished => {
        if (finished && !open) scheduleOnRN(done);
      }),
    );
  }, [open, shown]);

  // fully open it takes its own height again, so a growing text field inside is never cut or delayed
  const style = useAnimatedStyle(() => ({
    height: shown.get() === 1 ? 'auto' : full.get() * shown.get(),
    opacity: shown.get(),
  }));
  if (!mounted) return null;
  return (
    <Animated.View style={[styles.clip, style]}>
      <View onLayout={e => full.set(e.nativeEvent.layout.height)}>{children}</View>
    </Animated.View>
  );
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

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
