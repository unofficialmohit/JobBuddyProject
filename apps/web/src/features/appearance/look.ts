import { DEFAULT_COLOR, lookColors, lookOf, onBlack, type Colors, type LookColor } from '@jobbuddy/shared/look';

/** The colour of the site and whether the dark theme is black; kept in this browser, read by the server for each page. */
export const LOOK_COOKIE = 'look';
/** The style element that holds the colours. */
export const LOOK_STYLE = 'look';

export type LookChoice = { color: LookColor; black: boolean };

/** `teal`, or `teal.black`. The default for anything else. */
export function toLook(cookie: string | undefined): LookChoice {
  const [name, black] = (cookie ?? '').split('.');
  return { color: lookColors.find(c => c === name) ?? DEFAULT_COLOR, black: black === 'black' };
}
export const fromLook = ({ color, black }: LookChoice) => (black ? `${color}.black` : color);

const kebab = (name: string) => name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);

/** The colours under the names the components use (globals.css). */
function variables(c: Colors): string {
  const { rail, onRail, railDim, railActive, danger, ...rest } = c;
  const { background, text, card, primary, fill, onFill, secondary, muted, textDim, accent, onAccent, ...meaning } =
    rest;
  const { border, input, ring, ...states } = meaning;
  const all: Record<string, string> = {
    background,
    foreground: text,
    card,
    'card-foreground': text,
    popover: card,
    'popover-foreground': text,
    primary,
    fill,
    'fill-foreground': onFill,
    secondary,
    'secondary-foreground': text,
    muted,
    'muted-foreground': textDim,
    accent,
    'accent-foreground': onAccent,
    destructive: danger,
    border,
    input,
    ring,
    rail,
    'rail-foreground': onRail,
    'rail-muted': railDim,
    'rail-active': railActive,
    ...Object.fromEntries(Object.entries(states).map(([name, value]) => [kebab(name), value])),
  };
  return Object.entries(all)
    .map(([name, value]) => `--${name}:${value}`)
    .join(';');
}

/** Light and dark in the colours of a choice, as they are now. */
function colorsOf({ color, black }: LookChoice) {
  const { light, dark, brand } = lookOf(color);
  return { light, dark: black ? onBlack(dark) : dark, brand };
}

export function lookCss(choice: LookChoice): string {
  const { light, dark } = colorsOf(choice);
  return `html:root{${variables(light)}}html.dark{${variables(dark)}}`;
}

/** The icon of the browser tab: the briefcase in the colour of the site. */
export function lookIcon(choice: LookChoice): string {
  const { ground, paper } = colorsOf(choice).brand;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="224" fill="${ground}"/><g transform="translate(512 512) scale(1.55) translate(-512 -419)"><path d="M448 318V292A30 30 0 0 1 478 262H546A30 30 0 0 1 576 292V318" fill="none" stroke="${paper}" stroke-width="34" stroke-linecap="round"/><path d="M370 318H654A44 44 0 0 1 698 362V532A44 44 0 0 1 654 576H370A44 44 0 0 1 326 532V362A44 44 0 0 1 370 318Z" fill="${paper}"/><path d="M444 446Q512 506 580 446" fill="none" stroke="${ground}" stroke-width="34" stroke-linecap="round"/></g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The colour around the page on a phone's browser: that of the bar on top. */
export function barColors(choice: LookChoice) {
  const { light, dark } = colorsOf(choice);
  return [
    { media: '(prefers-color-scheme: light)', color: light.rail },
    { media: '(prefers-color-scheme: dark)', color: dark.rail },
  ];
}
