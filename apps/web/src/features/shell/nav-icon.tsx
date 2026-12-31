'use client';

import { useEffect, useRef } from 'react';
import {
  CASE,
  caseSwing,
  FLOOR,
  GEAR,
  gearTurn,
  HANDLE,
  knock,
  LENGTH,
  letterDrop,
  PAGE,
  PAGE_FULL,
  PLANE,
  planeFlight,
  sample,
  TICK,
  tickDrawn,
  tickNod,
  TRAY,
  trayDip,
  trayFloor,
  type Pose,
} from '@jobbuddy/shared/motion';
import { cn } from 'cn';

/** How a shape of the filled icon is drawn; one of the outline has only lines. */
type Look =
  | 'full' // filled, with its lines
  | 'line' // only its lines
  | 'cut' // a line in the colour behind the icon
  | 'hole'; // filled with the colour behind the icon
type Shape = string | { d: string; as?: Look; dot?: boolean; butt?: boolean };
type Part = {
  /** what it does when the icon is chosen; nothing: it stands still */
  moves?: (ms: number) => Pose;
  pivot?: string;
  /** how much of its lines is there, 0 to 1 */
  drawn?: (ms: number) => number;
  idle: Shape[];
  active: Shape[];
};
type Icon = { length: number; parts: Part[] };

const dot = (x: number, y: number, r = 1.12) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const dots = (y: number) => [dot(7.5, 12.3 + y), dot(12, 12.3 + y), dot(7.5, 16.7 + y)].join('');
const LETTER = 'M9.75 12.25L14.25 12.25';

/** The rest are in the same style, with the lines of Lucide. */
const HEAD = 'M9 11a4 4 0 1 0 0-8a4 4 0 0 0 0 8Z';
const SHOULDERS = 'M2 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2';
const SHEET = 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z';
const HORN = 'm3 11 18-6v14L3 13Z';
const nod = (ms: number): Pose => ({ scale: 1 + 0.14 * knock(ms) });

const ICONS = {
  today: {
    length: LENGTH.Today,
    parts: [
      {
        idle: [PAGE, { d: 'M3 8L21 8', butt: true }, { d: dots(0), dot: true }],
        active: [PAGE_FULL, { d: dots(-2.5), as: 'hole' }],
      },
      { moves: tickNod, pivot: '17px 20px', drawn: tickDrawn, idle: [TICK], active: [{ d: TICK, as: 'line' }] },
    ],
  },
  jobs: {
    length: LENGTH.Jobs,
    parts: [
      {
        moves: caseSwing,
        pivot: '12px 3px',
        idle: [HANDLE, CASE, { d: 'M3 13L21 13', butt: true }],
        active: [{ d: HANDLE, as: 'line' }, CASE, { d: 'M2 13L22 13', as: 'cut', butt: true }],
      },
    ],
  },
  contacts: {
    length: 700,
    parts: [
      {
        idle: ['M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
        active: [
          { d: 'M22 21v-2a4 4 0 0 0-3-3.87', as: 'line' },
          { d: 'M16 3.13a4 4 0 0 1 0 7.75', as: 'line' },
        ],
      },
      { moves: nod, pivot: '9px 21px', idle: [HEAD, SHOULDERS], active: [HEAD, `${SHOULDERS}Z`] },
    ],
  },
  review: {
    length: LENGTH.Review,
    parts: [
      { moves: trayDip, idle: [TRAY], active: [TRAY] },
      { moves: letterDrop, idle: [LETTER], active: [{ d: LETTER, as: 'cut' }] },
      { moves: trayFloor, idle: [{ d: FLOOR, butt: true }], active: [{ d: FLOOR, as: 'cut' }] },
    ],
  },
  outbox: {
    length: LENGTH.Outbox,
    parts: [
      {
        moves: planeFlight,
        idle: [PLANE, 'M10.34 13.66L17.193 6.807'],
        active: [PLANE, { d: 'M11.2 12.8L16.6 7.4', as: 'cut' }],
      },
    ],
  },
  campaigns: {
    length: LENGTH.Jobs,
    parts: [
      {
        moves: caseSwing,
        pivot: '4px 12px',
        idle: [HORN, 'M11.6 16.8a3 3 0 1 1-5.8-1.6'],
        active: [HORN, { d: 'M11.6 16.8a3 3 0 1 1-5.8-1.6', as: 'line' }],
      },
    ],
  },
  templates: {
    length: 700,
    parts: [
      {
        moves: nod,
        idle: [SHEET, 'M14 2v4a2 2 0 0 0 2 2h4', 'M8 13h8', 'M8 17h8'],
        active: [SHEET, { d: 'M8.5 13h7', as: 'cut' }, { d: 'M8.5 17h7', as: 'cut' }],
      },
    ],
  },
  settings: {
    length: LENGTH.Settings,
    parts: [{ moves: gearTurn, idle: [GEAR, dot(12, 12, 2.875)], active: [GEAR, { d: dot(12, 12, 3.4), as: 'hole' }] }],
  },
} satisfies Record<string, Icon>;

export type NavIconName = keyof typeof ICONS;

const GROUND = 'var(--icon-ground)';

/** The colours are the text's; what is cut out of the filled icon has the colour behind it, `--icon-ground`. */
function Drawing({ shape, filled }: { shape: Shape; filled: boolean }) {
  const { d, as = 'full', dot: solid = false, butt = false } = typeof shape === 'string' ? { d: shape } : shape;
  const [fill, stroke] = solid
    ? ['currentColor', 'none']
    : !filled || as === 'line'
      ? ['none', 'currentColor']
      : as === 'cut'
        ? ['none', GROUND]
        : as === 'hole'
          ? [GROUND, 'none']
          : ['currentColor', 'currentColor'];
  return <path d={d} fill={fill} stroke={stroke} strokeLinecap={butt ? 'butt' : 'round'} pathLength={1} />;
}

/** A scene as the browser plays it back by itself, however busy the page is. */
function frames({ moves, drawn }: Part, length: number): Keyframe[] {
  const { times } = sample(length, () => 0);
  return times.map(ms => {
    const { x = 0, y = 0, turn = 0, scale = 1, fade = 1 } = moves?.(ms) ?? {};
    return {
      offset: ms / length,
      transform: `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale})`,
      opacity: fade,
      ...(drawn ? { strokeDasharray: '1 1', strokeDashoffset: 1 - drawn(ms) } : {}),
    };
  });
}

/** An outline that fills in when its page is chosen, and then plays its own small scene, once. */
export function NavIcon({ name, active, className }: { name: NavIconName; active: boolean; className?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const was = useRef(active); // it does not play when the page loads
  const { length, parts }: Icon = ICONS[name];
  useEffect(() => {
    const chosen = active && !was.current;
    was.current = active;
    if (!chosen || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    svg.current?.querySelectorAll(':scope > g').forEach((g, i) => {
      const part = parts[i]!;
      if (part.moves || part.drawn) g.animate(frames(part, length), { duration: length });
    });
  }, [active, length, parts]);
  return (
    <svg
      ref={svg}
      viewBox="0 0 24 24"
      strokeWidth={2}
      strokeLinejoin="round"
      aria-hidden
      className={cn('size-6 flex-none overflow-visible', className)}
    >
      {parts.map((part, i) => (
        <g key={i} style={{ transformBox: 'view-box', transformOrigin: part.pivot ?? 'center' }}>
          {(['idle', 'active'] as const).map(state => (
            <g key={state} className={cn('transition-opacity', (state === 'active') !== active && 'opacity-0')}>
              {part[state].map((shape, k) => (
                <Drawing key={k} shape={shape} filled={state === 'active'} />
              ))}
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}
