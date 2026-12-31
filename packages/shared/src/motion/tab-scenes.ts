import { easeOut, knock, type Pose, settle } from '@shared/motion/poses';

/**
 * How the tab icons move when they are chosen: each acts out what it stands for, once, and ends as it began. The time is
 * counted from the tap. Distances are in the icon's own units (24 to a side).
 */

/** How long each one plays, in ms. */
export const LENGTH = { Jobs: 1000, Review: 800, Outbox: 800, Today: 700, Settings: 900 } as const;

/** The briefcase swings from its handle. */
export function caseSwing(ms: number): Pose {
  const s = ms / 1000;
  return { turn: 13 * Math.exp(-3.8 * s) * Math.min(1, s / 0.05) * Math.sin(2 * Math.PI * 2.4 * s) };
}

const LANDS = 240;

/** A letter drops into the tray … */
export function letterDrop(ms: number): Pose {
  const fall = Math.min(1, ms / LANDS);
  const fade = ms >= LANDS + 160 ? 0 : Math.min(1, ms / 60, (LANDS + 160 - ms) / 120);
  return { y: -11 * (1 - fall * fall), fade };
}
/** … whose floor gives way a little … */
export function trayFloor(ms: number): Pose {
  return { y: 2.6 * knock(ms - LANDS + 20) };
}
/** … and which goes down with it. */
export function trayDip(ms: number): Pose {
  return { y: 1.1 * knock(ms - LANDS + 20) };
}

/** Moves from one turning point to the next and is still for a moment at each: [ms, value], the first at 0. */
function between(ms: number, points: [ms: number, value: number][]): number {
  const next = points.findIndex(([at]) => at > ms);
  if (next < 1) return points[next ? points.length - 1 : 0]![1];
  const [[from, a], [to, b]] = [points[next - 1]!, points[next]!];
  const u = (ms - from) / (to - from);
  return a + (b - a) * u * u * (3 - 2 * u);
}

/** The paper plane is drawn back, darts ahead with its nose up and glides back to its place. It never leaves the tab. */
export function planeFlight(ms: number): Pose {
  const ahead = between(ms, [
    [0, 0],
    [150, -1.9],
    [330, 3.1],
    [LENGTH.Outbox, 0],
  ]);
  const turn = between(ms, [
    [0, 0],
    [150, 7],
    [330, -9],
    [LENGTH.Outbox, 0],
  ]);
  return { x: ahead, y: -ahead, turn };
}

/** The tick is written: how much of it is there, 0 to 1 … */
export const tickDrawn = (ms: number): number => (ms <= 0 ? 1 : easeOut((ms - 40) / 380));
/** … and a small nod once it is done. */
export function tickNod(ms: number): Pose {
  return { scale: 1 + 0.22 * knock(ms - 300) };
}

/** The gear turns by two teeth, a little too far, and back: it ends looking as it did. */
export function gearTurn(ms: number): Pose {
  return { turn: ms <= 0 ? 0 : 90 * (1 - settle(ms, 1.5, 0.55)) };
}
