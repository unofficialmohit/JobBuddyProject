import { useColorScheme } from 'react-native';
import type { Colors } from '@jobbuddy/shared/look';
import { DEFAULT_COLOR, isAdaptive, lookOf, useLook } from '@mobile/theme/look';

export type { Colors };

/** 4-point spacing scale. */
export const spacing = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 20, xl: 24, xxl: 32, xxxl: 48 } as const;

/** Corners: something inside a rounded box takes the next smaller step, so the two curves run alongside. */
export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;

/**
 * Figtree, one file per weight (Android picks fonts by file, not by fontWeight). Medium and SemiBold also hold Hindi,
 * Punjabi and Russian letters (scripts/build-fonts.py): phones lack these weights, and their titles came out bold.
 */
export const fonts = {
  regular: 'Figtree-Regular',
  medium: 'Figtree-Medium',
  semibold: 'Figtree-SemiBold',
  bold: 'Figtree-Bold',
} as const;

/** Type scale: 16 is body; nothing a person must read goes below 13. The larger the text, the closer its letters. */
export const type = {
  title: { fontFamily: fonts.semibold, fontSize: 28, lineHeight: 34, letterSpacing: -0.6 },
  /** a screen opened from another one: smaller than a tab's title, still above the headings of the page */
  barTitle: { fontFamily: fonts.semibold, fontSize: 22, lineHeight: 28, letterSpacing: -0.4 },
  heading: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 24, letterSpacing: -0.2 },
  subheading: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, letterSpacing: -0.1 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  bodyMedium: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  smallMedium: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  number: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 22, fontVariant: ['tabular-nums' as const] },
} as const;

export type TypeVariant = keyof typeof type;

/** Minimum touch target (Android 48dp). */
export const TOUCH = 48;

export function useTheme() {
  const dark = useColorScheme() === 'dark';
  const colors = useLook(s => (dark ? s.dark : s.light));
  return { colors, dark };
}

/** The two colours of the logo. */
export const useBrand = () => useLook(s => s.brand);

/** The same for the splash, which carries on from the system's own start-up screen: the default colour where that cannot change. */
export const useSplashBrand = () => useLook(s => (isAdaptive ? s.brand : lookOf(DEFAULT_COLOR).brand));
