import { AppState, NativeModules } from 'react-native';
import { create } from 'zustand';
import {
  DEFAULT_COLOR,
  fromPalette,
  lookColors,
  lookOf as madeLook,
  onBlack,
  type Look,
  type LookColor,
} from '@jobbuddy/shared/look';

export { DEFAULT_COLOR };
/** `phone`: made from the phone's own palette (Android 12 and later). */
export type ColorChoice = LookColor | 'phone';

type LookModule = { palette(): string[] | null; choose(color: ColorChoice): void };

/** Android only; missing in an older native build (JS updated over Metro). */
const native = (NativeModules as { JobBuddyLook?: LookModule }).JobBuddyLook;

/** Icon and splash in the phone's colours: the same steps as in android/app/src/main/res/values-v31/colors.xml. */
function phoneLook(palette: string[]): Look {
  const { light, dark, tones } = fromPalette(palette);
  return { light, dark, brand: { ground: tones[700], paper: tones[50] } };
}

let palette = native?.palette() ?? null;
/** Android 12 and later: there is a palette to follow, and the app's icon and start-up screen can change colour. */
export const isAdaptive = palette !== null;
/** `phone` is not among them; the Theme screen offers it where there is a palette to follow. */
export const colorChoices: ColorChoice[] = lookColors;

let ofPhone = palette && phoneLook(palette);

/** What a colour choice looks like. The default for one this version or phone does not have. */
export function lookOf(color: ColorChoice): Look {
  if (color === 'phone') return ofPhone ?? madeLook(DEFAULT_COLOR);
  return madeLook(lookColors.includes(color) ? color : DEFAULT_COLOR);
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
    ofPhone = phoneLook(now);
    setLook(chosen.color, chosen.black);
  });
