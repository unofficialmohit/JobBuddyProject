import { AppState, NativeModules } from 'react-native';
import { create } from 'zustand';
import { brandColors, brandInk, type Brand } from '@mobile/theme/brandMark';
import { darkColors, lightColors, type Colors } from '@mobile/theme/colors';
import { isBright, paletteNames, palettes, type PaletteName } from '@mobile/theme/palettes';
import { fromPalette, onBlack } from '@mobile/theme/tones';

/** `phone`: made from the phone's own palette (Android 12 and later). */
export type ColorChoice = 'green' | PaletteName | 'phone';
/** Before anyone chose. Icon and start-up screens show it too: android/.../look/LookColor.kt, and on the iPhone always. */
export const DEFAULT_COLOR = 'teal' satisfies ColorChoice;

type Look = { light: Colors; dark: Colors; brand: Brand };
type LookModule = { palette(): string[] | null; choose(color: ColorChoice): void };

/** Android only; missing in an older native build (JS updated over Metro). */
const native = (NativeModules as { JobBuddyLook?: LookModule }).JobBuddyLook;

/** Icon and splash in the phone's colours: the same steps as in android/app/src/main/res/values-v31/colors.xml. */
function phoneLook(palette: string[]): Look {
  const { light, dark, tones } = fromPalette(palette);
  return { light, dark, brand: { ground: tones[700], paper: tones[50] } };
}

/** Icon and splash in the colour of the light theme's buttons. */
function paletteLook(name: PaletteName): Look {
  const bright = isBright(name);
  const { light, dark, tones } = fromPalette(palettes[name].split(' '), bright);
  const brand = bright
    ? { ground: tones[200], paper: brandInk, bright }
    : { ground: tones[600], paper: brandColors.paper };
  return { light, dark, brand };
}

let palette = native?.palette() ?? null;
/** Android 12 and later: there is a palette to follow, and the app's icon and start-up screen can change colour. */
export const isAdaptive = palette !== null;
/** The default first. `phone` is not among them; the Theme screen offers it where there is a palette to follow. */
export const colorChoices: ColorChoice[] = [...paletteNames.slice(0, 2), 'green', ...paletteNames.slice(2)];

/** Made when first needed: only the Theme screen shows them all. */
const looks = new Map<ColorChoice, Look>([['green', { light: lightColors, dark: darkColors, brand: brandColors }]]);
if (palette) looks.set('phone', phoneLook(palette));

/** What a colour choice looks like. The default for one this version or phone does not have. */
export function lookOf(color: ColorChoice): Look {
  if (!looks.has(color) && color in palettes) looks.set(color, paletteLook(color as PaletteName));
  return looks.get(color) ?? lookOf(DEFAULT_COLOR);
}

let chosen: { color: ColorChoice; black: boolean } = { color: DEFAULT_COLOR, black: false };

/** The colours in use now. Screens read them through `useTheme`. */
export const useLook = create<Look>(() => lookOf(DEFAULT_COLOR));

/** Switches the whole app at once. Its icon and start-up screen follow when the user leaves the app (look/Look.kt). */
export function setLook(color: ColorChoice, black: boolean) {
  chosen = { color, black };
  const look = lookOf(color);
  useLook.setState(black ? { ...look, dark: onBlack(look.dark) } : look);
  native?.choose(color);
}

// the phone's palette changes with its wallpaper, while the app is in the background
if (native && isAdaptive)
  AppState.addEventListener('change', state => {
    if (state !== 'active') return;
    const now = native.palette();
    if (!now || now.join() === palette?.join()) return;
    palette = now;
    looks.set('phone', phoneLook(now));
    setLook(chosen.color, chosen.black);
  });
