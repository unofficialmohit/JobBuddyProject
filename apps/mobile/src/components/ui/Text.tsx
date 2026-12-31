import { Text as RNText, type TextProps } from 'react-native';
import i18next from 'i18next';
import Animated from 'react-native-reanimated';
import { type, useTheme, type Colors, type TypeVariant } from '@mobile/theme';
import { duration, transition } from '@mobile/theme/motion';

type Props = TextProps & {
  variant?: TypeVariant;
  color?: keyof Colors;
  center?: boolean;
  /** the colour fades when it changes (a label on something that can be picked) */
  blend?: boolean;
};

/**
 * Hindi and Punjabi letters hang together from one line. Pulled closer, as titles are, Android makes their box too narrow
 * and the last word is cut off or drops to a new line.
 */
const JOINED = ['hi', 'pa'];
const ownSpacing = { letterSpacing: 0 };

/** All text in the app: one of the type scale's variants, a theme colour, and font scaling kept on. */
export function Text({ variant = 'body', color = 'text', center, blend, style, ...rest }: Props) {
  const { colors } = useTheme();
  const look = [
    type[variant],
    JOINED.includes(i18next.language) && ownSpacing,
    { color: colors[color] },
    center && { textAlign: 'center' as const },
    style,
  ];
  return blend ? (
    <Animated.Text maxFontSizeMultiplier={1.6} {...rest} style={[look, blending]} />
  ) : (
    <RNText maxFontSizeMultiplier={1.6} {...rest} style={look} />
  );
}

const blending = {
  transitionProperty: 'color' as const,
  transitionDuration: duration.small,
  transitionTimingFunction: transition.out,
};
