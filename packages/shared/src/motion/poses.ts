/**
 * Small scenes, for the tab icons of the phone app and the web and for the phone's splash. A pose is worked out from the
 * time since the scene began (ms); each app samples it once and has it played back by the phone or the browser itself.
 */
export type Pose = {
  x?: number;
  y?: number;
  turn?: number;
  /** degrees; below 0 the upper edge comes towards the viewer */
  lean?: number;
  scale?: number;
  fade?: number;
};

/** Let go at 1, swings to rest at 0. `hz`: swings a second; `damping`: 0 to 1, how soon it is still. */
export function settle(ms: number, hz: number, damping: number): number {
  if (ms <= 0) return 1;
  const s = ms / 1000;
  const speed = 2 * Math.PI * hz;
  const held = Math.sqrt(1 - damping * damping);
  const angle = speed * held * s;
  return Math.exp(-damping * speed * s) * (Math.cos(angle) + (damping / held) * Math.sin(angle));
}

/** A knock from rest: out to about 1, back, still. */
export function knock(ms: number): number {
  if (ms <= 0) return 0;
  const s = ms / 1000;
  return 1.7 * Math.exp(-9 * s) * Math.sin(2 * Math.PI * 2.4 * s);
}

/** Fast at first, then slower and slower; from 0 to 1. */
export const easeOut = (u: number): number => 1 - (1 - Math.min(1, Math.max(0, u))) ** 3;

const STEP = 16; // ms; between two of them it moves in a straight line, which nobody can see

/** How long a scene lasts, or from when to when it moves; before and after that it stands still. */
export type Span = number | readonly [from: number, to: number];

/** What `value` does over that time: when, and what it is then. */
export function sample(span: Span, value: (ms: number) => number) {
  const [from, to] = typeof span === 'number' ? [0, span] : span;
  const times = [from, from + 1]; // at the first it is at rest, at the second it has begun
  for (let ms = from + STEP; ms < to; ms += STEP) times.push(ms);
  times.push(to);
  return { times, values: times.map(ms => Math.round(value(ms) * 1000) / 1000) };
}
