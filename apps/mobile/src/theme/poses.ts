import type { Animated } from 'react-native';
import { sample, type Pose, type Span } from '@jobbuddy/shared/motion';

/** Plays the poses of `@jobbuddy/shared/motion`: `acts` turns one into a style that the phone plays back by itself. */
const DEGREES = { inputRange: [-360, 360], outputRange: ['-360deg', '360deg'] };

/** What `value` does over the time of `clock`, worked out once: the phone then plays it back without asking the app. */
export function follow(clock: Animated.Value, span: Span, value: (ms: number) => number) {
  const { times, values } = sample(span, value);
  return clock.interpolate({ inputRange: times, outputRange: values, extrapolate: 'clamp' });
}

/** The same for a whole pose, as a style; only what the pose moves is in it. */
export function acts(clock: Animated.Value, span: Span, pose: (ms: number) => Pose) {
  const rest = pose(0);
  const part = (key: keyof Pose) => (rest[key] === undefined ? null : follow(clock, span, ms => pose(ms)[key]!));
  const [x, y, turn, lean] = [part('x'), part('y'), part('turn'), part('lean')];
  const [scale, opacity] = [part('scale'), part('fade')];
  return {
    ...(opacity ? { opacity } : null),
    transform: [
      ...(x ? [{ translateX: x }] : []),
      ...(y ? [{ translateY: y }] : []),
      ...(turn ? [{ rotate: turn.interpolate(DEGREES) }] : []),
      ...(lean ? [{ rotateX: lean.interpolate(DEGREES) }] : []),
      ...(scale ? [{ scale }] : []),
    ],
  };
}
