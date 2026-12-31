import { darkColors, lightColors, type Colors } from '@shared/look/colors';

/** The steps of a palette, light to dark: ours (palettes.ts), and a phone's own as its native side sends it. */
const STEPS = [10, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
type Step = (typeof STEPS)[number];
type Tones = Record<Step, string>;

type Rgb = [number, number, number];
const toRgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const toHex = (rgb: number[]) => `#${rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** How far apart two colours are for the eye, 1 to 21 (WCAG). Text needs 4.5, an outline 3. */
function contrast(a: string, b: string): number {
  const light = [a, b].map(hex => {
    const [r, g, blue] = toRgb(hex).map(v => {
      const c = v / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as Rgb;
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue + 0.05;
  });
  return Math.max(...light) / Math.min(...light);
}

/** `share` of the way from `a` to `b`. */
export function mix(a: string, b: string, share: number): string {
  const to = toRgb(b);
  return toHex(toRgb(a).map((v, i) => v + (to[i]! - v) * share));
}

/** The same grey, tinted like `accent` instead of green: as light and as strongly tinted as it was. */
function tinted(grey: string, accent: string): string {
  const from = toRgb(grey);
  const like = toRgb(accent);
  const [low, high] = [Math.min(...from), Math.max(...from)];
  const [least, most] = [Math.min(...like), Math.max(...like)];
  if (most === least) return toHex(from.map(() => (low + high) / 2)); // a plain grey
  return toHex(like.map(v => low + ((v - least) / (most - least)) * (high - low)));
}

/** The web's side column: dark in both themes, so its words and its chosen page are light steps on it. */
const rail = (tones: Tones, ground: string) => ({
  rail: ground,
  onRail: tones[50],
  railDim: mix(ground, tones[100], 0.72),
  railActive: mix(ground, tones[600], 0.42),
});

/**
 * JobBuddy's colours made from one palette. Light and dark each take their own step of it, and a step that would be hard
 * to read on any of the grounds it is used on is passed over for the next stronger one. Colours that mean something
 * (sent, bounced, qualified) stay the same. A `bright` palette fills buttons with the same light step in both themes.
 */
export function fromPalette(palette: string[], bright = false): { light: Colors; dark: Colors; tones: Tones } {
  const tones = Object.fromEntries(STEPS.map((step, i) => [step, palette[i]])) as Tones;
  const readable = (steps: Step[], grounds: string[], atLeast: number) =>
    tones[steps.find(s => grounds.every(g => contrast(tones[s], g) >= atLeast)) ?? steps[steps.length - 1]!];
  const retint = (colors: Colors, keys: (keyof Colors)[]) =>
    Object.fromEntries(keys.map(k => [k, tinted(colors[k], tones[500])])) as Partial<Colors>;

  const light: Colors = {
    ...lightColors,
    ...retint(lightColors, ['text', 'textDim', 'secondary']),
    accent: mix(lightColors.card, tones[100], 0.55),
    onAccent: tones[900],
    onFill: bright ? tones[900] : tones[10],
    ...rail(tones, tones[800]),
  };
  light.primary = readable(
    [600, 700, 800, 900],
    [light.background, light.card, light.muted, light.secondary, light.accent],
    4.5,
  );
  light.fill = bright ? tones[200] : light.primary;
  light.ring = readable([500, 600, 700, 800], [light.background, light.card], 3);

  const dark: Colors = {
    ...darkColors,
    ...retint(darkColors, ['background', 'card', 'secondary', 'muted', 'textDim']),
    onAccent: tones[50],
    onFill: tones[900],
    ...rail(tones, mix(tones[900], '#000000', 0.45)),
  };
  dark.accent = mix(dark.card, tones[700], 0.45);
  dark.primary = readable(
    [200, 100, 50, 10],
    [dark.background, dark.card, dark.muted, dark.secondary, dark.accent, dark.onFill],
    4.5,
  );
  dark.fill = dark.primary;
  dark.ring = readable([400, 300, 200, 100], [dark.background, dark.card], 3);

  return { light, dark, tones };
}

/** The dark theme on pure black, where an AMOLED screen switches its pixels off. Cards stay just visible on it. */
export const onBlack = (dark: Colors): Colors => ({
  ...dark,
  background: '#000000',
  card: mix(dark.card, '#000000', 0.4),
});
