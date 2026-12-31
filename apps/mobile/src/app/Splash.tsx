import { useEffect, useState, type ReactNode } from 'react';
import { StatusBar, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { G, Path } from 'react-native-svg';
import { useBrand } from '@mobile/theme';
import { brandMark } from '@mobile/theme/brandMark';

/** Same size as the native launch icon (240dp), so the hand-over from the system splash is invisible. */
const MARK = 240;
const EXIT_MS = 560;
const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
const easeIn = Easing.bezier(0.55, 0, 1, 0.45);

function CaseMark() {
  const { ground, paper } = useBrand();
  return (
    <Svg width={MARK} height={MARK} viewBox="0 0 1024 1024" style={StyleSheet.absoluteFill}>
      <G y={brandMark.offsetY}>
        <Path d={brandMark.handle} fill="none" stroke={paper} strokeWidth={34} strokeLinecap="round" />
        <Path d={brandMark.body} fill={paper} />
        <Path d={brandMark.smile} fill="none" stroke={ground} strokeWidth={34} strokeLinecap="round" />
      </G>
    </Svg>
  );
}

function Word() {
  const { paper } = useBrand();
  return (
    <Svg width={MARK} height={MARK} viewBox="0 0 1024 1024" style={StyleSheet.absoluteFill}>
      <G y={brandMark.offsetY}>
        <Path d={brandMark.text} fill={paper} />
      </G>
    </Svg>
  );
}

/**
 * Picks up exactly where the native splash leaves off. If start-up takes a moment the briefcase bobs
 * gently; when the app is ready it hops, "Buddy" fades, and the sheet opens onto the first screen.
 * With reduced motion it only fades.
 */
export function Splash({
  done,
  onGone,
  footer,
  urgent = false,
}: {
  done: boolean;
  onGone: () => void;
  /** Words under the mark: shown once the wait is noticeable, or at once when urgent (a failure). */
  footer?: ReactNode;
  urgent?: boolean;
}) {
  const { ground } = useBrand();
  const reduce = useReducedMotion();
  const { height } = useWindowDimensions();
  const sheet = useSharedValue(1);
  const lift = useSharedValue(0);
  const scale = useSharedValue(1);
  const word = useSharedValue(1);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (reduce || done) return;
    // a fast start should feel instant: only bob if boot takes a moment
    lift.set(
      withDelay(
        700,
        withRepeat(
          withSequence(
            withTiming(-14, { duration: 420, easing: easeOut }),
            withTiming(0, { duration: 520, easing: Easing.bezier(0.5, 0, 0.75, 0) }),
            withTiming(0, { duration: 260 }),
          ),
          -1,
          false,
        ),
      ),
    );
    const t = setTimeout(() => setWaiting(true), 1200);
    return () => clearTimeout(t);
  }, [done, lift, reduce]);

  useEffect(() => {
    if (!done) return;
    if (!reduce) {
      lift.set(
        withSequence(
          withTiming(-22, { duration: 220, easing: easeOut }),
          withTiming(0, { duration: 200, easing: easeIn }),
        ),
      );
      scale.set(
        withSequence(
          withTiming(1.08, { duration: 220, easing: easeOut }),
          withTiming(0.9, { duration: 260, easing: easeIn }),
        ),
      );
      word.set(withTiming(0, { duration: 180, easing: easeOut }));
    }
    sheet.set(withDelay(reduce ? 0 : 260, withTiming(0, { duration: reduce ? 240 : EXIT_MS - 260, easing: easeOut })));
    const t = setTimeout(onGone, reduce ? 260 : EXIT_MS + 20);
    return () => clearTimeout(t);
  }, [done, lift, onGone, reduce, scale, sheet, word]);

  const sheetStyle = useAnimatedStyle(() => ({ opacity: sheet.get() }));
  const caseStyle = useAnimatedStyle(() => ({ transform: [{ translateY: lift.get() }, { scale: scale.get() }] }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: word.get() }));

  return (
    <Animated.View
      pointerEvents={done ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, styles.sheet, { backgroundColor: ground }, sheetStyle]}
    >
      <StatusBar barStyle="light-content" />
      <View style={styles.mark}>
        <Animated.View style={[StyleSheet.absoluteFill, caseStyle]}>
          <CaseMark />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, wordStyle]}>
          <Word />
        </Animated.View>
      </View>
      {(waiting || urgent) && footer ? (
        <View style={[styles.footer, { top: height / 2 + MARK / 2 }]}>{footer}</View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: { alignItems: 'center', justifyContent: 'center' },
  mark: { width: MARK, height: MARK },
  footer: { position: 'absolute', left: 24, right: 24, alignItems: 'center', gap: 12 },
});
