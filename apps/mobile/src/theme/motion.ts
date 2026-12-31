import {
  cubicBezier,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeOut,
  LinearTransition,
} from 'react-native-reanimated';

/**
 * How things move in the app. Curves and times live here so every part moves alike.
 *
 * - Something a finger drags or throws ends in a spring; everything else is timed and stays under 300 ms.
 * - Things arrive and leave with `out` (fast start), and travel across the screen with `inOut`. Never ease-in.
 * - Things seen all day (the pages of the tabs, list rows scrolling by, search results) do not move at all. In the tab bar
 *   only the icon that was tapped plays, once.
 */
export const curve = {
  out: Easing.bezier(0.23, 1, 0.32, 1),
  inOut: Easing.bezier(0.77, 0, 0.175, 1),
  /** a sheet coming up from the bottom edge */
  sheet: Easing.bezier(0.32, 0.72, 0, 1),
} as const;

/** The same curves for styles with `transitionProperty`. */
export const transition = {
  out: cubicBezier(0.23, 1, 0.32, 1),
  inOut: cubicBezier(0.77, 0, 0.175, 1),
  /** glass that swelled under a finger: a little past its own size, then still */
  springBack: cubicBezier(0.34, 1.56, 0.64, 1),
} as const;

/** Milliseconds. Leaving is a little quicker than arriving. */
export const duration = {
  press: 120,
  small: 160,
  move: 200,
  enter: 220,
  exit: 160,
  sheet: 300,
  springBack: 320,
} as const;

export const spring = {
  /** nothing was thrown: no overshoot */
  settle: { duration: 400, dampingRatio: 1 },
  /** let go after a drag: a slight bounce, because the finger gave it speed */
  release: { duration: 300, dampingRatio: 0.8 },
  /** the highlight on its way to another tab: 0.4 s, a little too far; for React Native's own `Animated` */
  slide: { stiffness: 273, damping: 26, mass: 1 },
  /** thrown out of view: must not swing back */
  dismiss: { duration: 300, dampingRatio: 1, overshootClamping: true },
} as const;

/** How far something would still travel if it kept slowing down after the finger let go (points, from points/s). */
export function project(velocity: number): number {
  'worklet';
  const deceleration = 0.998;
  return ((velocity / 1000) * deceleration) / (1 - deceleration);
}

/** Past an edge things follow the finger less and less, instead of stopping dead. */
export function rubberBand(overshoot: number, size: number): number {
  'worklet';
  return (overshoot * size * 0.55) / (size + 0.55 * Math.abs(overshoot));
}

/**
 * Calls `go` once pictures follow each other evenly. A new window (sheet, menu) needs many frames' time for its first
 * picture, and a movement whose clock already runs would skip that part and jump.
 */
export function onceSteady(go: () => void) {
  'worklet';
  let before = 0;
  let left = 12; // on a slow phone it never gets even: do not wait for ever
  const look = (now: number) => {
    const even = before > 0 && now - before < 20; // 16.7 ms is a frame at 60 Hz
    before = now;
    left -= 1;
    if (even || left === 0) go();
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/** Rows in a scrolling list wait this long (ms) before they react, so they do not flash when a scroll starts on them. */
export const SCROLL_DELAY = 60;

/** A flick back faster than this (points/s) cancels a swipe, however far it had gone. */
export const FLICK_BACK = 200;

/** Ready-made `entering`, `exiting` and `layout` values. Never put `appear` on rows of a long list: rows are reused. */
export const appear = FadeIn.duration(duration.enter).easing(curve.out);
export const leave = FadeOut.duration(duration.exit).easing(curve.out);
/** what stays moves over to close a gap or make room */
export const reflow = LinearTransition.duration(duration.move).easing(curve.inOut);
/** The next step comes in from the right, the one before it from the left. */
export const stepForward = FadeInRight.duration(duration.enter).easing(curve.out);
export const stepBack = FadeInLeft.duration(duration.enter).easing(curve.out);
/** First things a person sees: the parts come up one after another. Only for screens seen once in a while. */
export const greet = [
  FadeInDown.duration(duration.sheet).easing(curve.out),
  FadeInDown.duration(duration.sheet).delay(60).easing(curve.out),
] as const;
