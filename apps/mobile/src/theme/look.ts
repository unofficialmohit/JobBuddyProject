import { AppState, NativeModules } from 'react-native';
import { create } from 'zustand';
import { brandColors, type Brand } from '@mobile/theme/brandMark';
import { darkColors, lightColors, type Colors } from '@mobile/theme/colors';
import { fromPhone, onBlack } from '@mobile/theme/phoneColors';

/** `phone`: made from the phone's own palette (Android 12 and later). */
export type ColorChoice = 'green' | 'phone';

type Look = { light: Colors; dark: Colors; brand: Brand };
type LookModule = { palette(): string[] | null; usePhoneColors(on: boolean): void };

/** Android only; missing in an older native build (JS updated over Metro). */
const native = (NativeModules as { JobBuddyLook?: LookModule }).JobBuddyLook;

const green: Look = { light: lightColors, dark: darkColors, brand: brandColors };
let palette = native?.palette() ?? null;
let phone: Look | null = palette && fromPhone(palette);
let chosen: { color: ColorChoice; black: boolean } = { color: 'green', black: false };

/** Whether this phone has a palette to follow. */
export const hasPhoneColors = phone !== null;

/** What each colour choice looks like, for showing it before it is picked. */
export const lookOf = (color: ColorChoice): Look => (color === 'phone' && phone) || green;

/** The colours in use now. Screens read them through `useTheme`. */
export const useLook = create<Look>(() => green);

/** Switches the whole app at once. Its icon and start-up screen follow when the user leaves the app (look/Look.kt). */
export function setLook(color: ColorChoice, black: boolean) {
  chosen = { color, black };
  const look = lookOf(color);
  useLook.setState(black ? { ...look, dark: onBlack(look.dark) } : look);
  native?.usePhoneColors(color === 'phone');
}

// the phone's palette changes with its wallpaper, while the app is in the background
if (native && hasPhoneColors)
  AppState.addEventListener('change', state => {
    if (state !== 'active') return;
    const now = native.palette();
    if (!now || now.join() === palette?.join()) return;
    palette = now;
    phone = fromPhone(now);
    setLook(chosen.color, chosen.black);
  });
