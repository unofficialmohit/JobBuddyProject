import type { ViewStyle } from 'react-native';
import type { Colors } from '@mobile/theme/colors';
import { mix } from '@mobile/theme/tones';

/**
 * control: something to press or type in; pane: a sheet over the darkened page; menu: a small pane over the page as it is;
 * bar: the tabs, with the page under them
 */
export type GlassKind = 'control' | 'pane' | 'menu' | 'bar';

const see = (hex: string, alpha: string) => `${hex}${alpha}`;
const controlFill = (colors: Colors, dark: boolean) => (dark ? '#ffffff1c' : see(colors.card, 'cc'));

/**
 * Glass drawn by hand, for every phone without the real one: a see-through fill, a bright rim where light falls on the
 * upper edge, a soft shadow. Nothing blurs what lies behind, so the bar lets only a hint of it through and a pane, with
 * words to read on it, next to nothing.
 */
export function drawnGlass(kind: GlassKind, colors: Colors, dark: boolean, tint?: string): ViewStyle {
  if (tint)
    return {
      backgroundColor: tint,
      borderColor: '#ffffff33',
      backgroundImage: 'linear-gradient(180deg, #ffffff1c 0%, #ffffff00 60%)',
      boxShadow: 'inset 0 1px 0 #ffffff40',
    };
  const rim = dark ? 'inset 0 1px 0 #ffffff26' : 'inset 0 1px 0 #ffffff';
  if (kind === 'control')
    return {
      backgroundColor: controlFill(colors, dark),
      borderColor: colors.input,
      boxShadow: dark ? rim : `${rim}, 0 1px 2px #0000000d`,
    };
  return {
    backgroundColor: kind === 'bar' ? see(dark ? colors.secondary : colors.card, 'eb') : see(colors.card, 'fc'),
    borderColor: colors.border,
    // the bar draws its own, once (TabBar.tsx); under a sheet nobody would see it
    boxShadow: kind === 'menu' ? `${rim}, ${softShadow(dark)}` : rim,
  };
}

/** The wide shadow of what floats. Android blurs it again on every frame in which something near it moves. */
export const softShadow = (dark: boolean) => `0 10px 30px ${dark ? '#00000066' : '#0000001f'}`;

/** What real glass still needs from us: the words on a button and on a pane stay readable over any page. */
export const realGlass = (kind: GlassKind, colors: Colors, tint?: string) => ({
  tint: tint ?? (kind === 'pane' || kind === 'menu' ? see(colors.card, '99') : undefined),
  style: { borderColor: 'transparent', backgroundColor: tint ? see(tint, 'cc') : undefined } satisfies ViewStyle,
});

/** What the chosen tab stands on; not see-through, because the filled icon has its lines cut out in this colour. */
export const highlight = (colors: Colors, dark: boolean) =>
  dark ? mix(colors.secondary, colors.primary, 0.2) : colors.accent;

const channels = (color: string) =>
  [1, 3, 5, 7].map(i => (i < color.length ? parseInt(color.slice(i, i + 2), 16) : 255)) as [
    number,
    number,
    number,
    number,
  ];

/** Two see-through colours, one on the other, as one. */
function over(top: string, bottom: string): string {
  const [t, b] = [channels(top), channels(bottom)];
  const [ta, ba] = [t[3] / 255, b[3] / 255];
  const alpha = ta + ba * (1 - ta);
  const mixed = [0, 1, 2].map(i => (t[i]! * ta + b[i]! * ba * (1 - ta)) / alpha);
  return `#${[...mixed, alpha * 255].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
}

/** Drawn glass with the light of a finger on it. */
export function litGlass(colors: Colors, dark: boolean, tint?: string): string {
  if (tint) return over('#ffffff2e', tint);
  return over(dark ? '#ffffff1f' : see(colors.primary, '17'), controlFill(colors, dark));
}
