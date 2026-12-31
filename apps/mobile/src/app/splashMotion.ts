import { easeOut, knock, type Pose, settle } from '@jobbuddy/shared/motion';

/**
 * What the splash does (ms, dp). The case opens, what a job search is made of flies out and becomes part of the
 * wallpaper, and the case snaps shut. It begins as the phone's own start-up screen looks and ends with the same logo.
 */

/** From then on the case is shut, and the app may take over. */
export const SHUT = 660;
/** By then everything has landed. */
export const PLAYED = 1000;
/** While the app is still starting, the case hops this often. */
export const HOP = 2600;
export const LEAVES = 420;

const OPENS = 40;
const CLOSES = 520;
const FALL = 120; // how long the front takes to fall shut

const part = (ms: number, from: number, to: number) => Math.min(1, Math.max(0, (ms - from) / (to - from)));

/** The front of the case folds down towards you, falls shut and knocks once against the frame. */
export function frontOpens(ms: number): Pose {
  const open = 46 * (1 - settle(ms - OPENS, 1.9, 0.62));
  const shut = part(ms, CLOSES, CLOSES + FALL);
  const again = part(ms, CLOSES + FALL, CLOSES + FALL + 150);
  return { lean: -(open * (1 - shut * shut) + 7 * Math.sin(Math.PI * again)) };
}

/** The whole case gives way as it opens, and again when the front falls shut. */
export function caseGives(ms: number): Pose {
  return { y: -5 * knock(ms - OPENS) + 3.4 * knock(ms - CLOSES - FALL) };
}

/** "Buddy" under the case feels only the second knock. */
export function wordGives(ms: number): Pose {
  return { y: 2 * knock(ms - CLOSES - FALL - 20) };
}

/** The wallpaper comes up from behind the case, in the wake of what flew out. */
export function wallOpens(ms: number): Pose {
  const there = easeOut(part(ms, 170, 900));
  return { scale: 0.88 + 0.12 * there, fade: there };
}
export const WALL_SPAN = [170, 900] as const;

/** Where something from the case comes to rest, measured from the middle of the screen, and how it lies there. */
export type Spot = {
  x: number;
  y: number;
  turn: number;
  /** how far it swings out to the side on its way */ bow?: number;
};

const FLIGHT = 620;
const MOUTH = -30; // where the case is open
const RESTS = 0.4; // how much of it is still seen once it is part of the wallpaper

export const flightSpan = (order: number) => [90 + order * 38, 90 + order * 38 + FLIGHT] as const;

/** One of the things in the case: up and out in a bow, and it turns until it lies in its place. */
export function flies({ x, y, turn, bow = 0 }: Spot, order: number) {
  const [from] = flightSpan(order);
  return (at: number): Pose => {
    const ms = at - from;
    const way = 1 - settle(ms, 1.4, 0.82);
    const u = part(ms, 0, FLIGHT);
    const arc = Math.sin(Math.PI * (1 - (1 - u) ** 2)); // steep at first, and still when it lands
    return {
      x: x * way + bow * arc,
      y: MOUTH + (y - MOUTH) * way - (y > 0 ? 110 : 30) * arc,
      turn: turn + (turn < 0 ? 70 : -70) * (1 - easeOut(u)),
      scale: 0.3 + 0.7 * easeOut(u * 1.5),
      fade: ms <= 0 ? 0 : 1 - (1 - RESTS) * part(u, 0.45, 1),
    };
  };
}

/** Waiting: the case hops, its front falls open a little on the way up, and it lands with a knock. */
export function caseHops(ms: number): Pose {
  const air = part(ms, 0, 420);
  return { y: -13 * 4 * air * (1 - air) + 3 * knock(ms - 420) };
}
export function frontHops(ms: number): Pose {
  return { lean: -16 * Math.sin(Math.PI * part(ms, 60, 470)) };
}
export const HOP_SPAN = [0, 1000] as const;

/** The app is ready: one last hop, and everything around the case drifts past you as the first page appears. */
export function caseLeaves(ms: number): Pose {
  const up = easeOut(part(ms, 0, 160));
  const down = part(ms, 160, LEAVES);
  return { y: -12 * up + 12 * down * down, scale: 1 + 0.06 * up - 0.14 * down * down };
}
export function wallLeaves(ms: number): Pose {
  const u = part(ms, 0, LEAVES);
  return { scale: 1 + 0.22 * u * u };
}
export function sheetLeaves(ms: number): Pose {
  const u = part(ms, 140, LEAVES);
  return { fade: 1 - u * u * (3 - 2 * u) };
}
