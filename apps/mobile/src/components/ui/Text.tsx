import { Text as RNText, type TextProps } from 'react-native';
import { type, useTheme, type Colors, type TypeVariant } from '@mobile/theme';

type Props = TextProps & { variant?: TypeVariant; color?: keyof Colors; center?: boolean };

/** All text in the app: one of the type scale's variants, a theme colour, and font scaling kept on. */
export function Text({ variant = 'body', color = 'text', center, style, ...rest }: Props) {
  const { colors } = useTheme();
  return (
    <RNText
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[type[variant], { color: colors[color] }, center && { textAlign: 'center' }, style]}
    />
  );
}
