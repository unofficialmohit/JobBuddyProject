import { darkColors, lightColors, type Colors } from '@shared/look/colors';
import { isBright, paletteNames, palettes, type PaletteName } from '@shared/look/palettes';
import { fromPalette, mix, onBlack } from '@shared/look/tones';

/*
 * What JobBuddy looks like in each of its colours, for the phone app and the web. Imported as `@jobbuddy/shared/look`:
 * the API has no use for it.
 */
export { fromPalette, mix, onBlack, type Colors };

/** The logo: the ground it stands on (pine) and the drawing on it (paper, or ink on a bright ground). */
export type Brand = { ground: string; paper: string; bright?: boolean };
const brandColors: Brand = { ground: '#15372b', paper: '#f7f5ef' };
const brandInk = '#0e2630';

export type Look = { light: Colors; dark: Colors; brand: Brand };

export type LookColor = 'green' | PaletteName;
/** Before anyone chose. The phone's icon and start-up screens show it too: LookColor.kt, and on the iPhone always. */
export const DEFAULT_COLOR = 'teal' satisfies LookColor;
/** All of them in the order of the Theme page, the default first. */
export const lookColors: LookColor[] = [...paletteNames.slice(0, 2), 'green', ...paletteNames.slice(2)];

/** Icon and splash in the colour of the light theme's buttons. */
function paletteLook(name: PaletteName): Look {
  const bright = isBright(name);
  const { light, dark, tones } = fromPalette(palettes[name].split(' '), bright);
  const brand = bright
    ? { ground: tones[200], paper: brandInk, bright }
    : { ground: tones[600], paper: brandColors.paper };
  return { light, dark, brand };
}

/** Made when first needed: only the Theme page shows them all. */
const looks = new Map<LookColor, Look>([['green', { light: lightColors, dark: darkColors, brand: brandColors }]]);

export function lookOf(color: LookColor): Look {
  const known = looks.get(color);
  if (known) return known;
  const made = paletteLook(color as PaletteName);
  looks.set(color, made);
  return made;
}
