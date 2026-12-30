import { useState, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion, type CSSStyle } from 'react-native-reanimated';
import { duration, transition } from '@mobile/theme/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, 'style' | 'children' | 'ref'> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** added while the finger is down (a background for rows and bare icons) */
  pressedStyle?: ViewStyle;
  /** how far it sinks under the finger; 1 keeps it still (rows inside a card) */
  sink?: number;
};

/**
 * Everything that can be tapped. It sinks a little the moment the finger lands and comes back when it lifts; colours
 * (picked or not, pressed or not) blend instead of switching. With reduced motion it only dims.
 */
export function Touchable({ style, pressedStyle, sink = 0.97, disabled, onPressIn, onPressOut, ...rest }: Props) {
  const [pressed, setPressed] = useState(false);
  const reduce = useReducedMotion();
  if (pressed && disabled) setPressed(false); // turned off mid-press (a button that went busy)
  return (
    <AnimatedPressable
      pressRetentionOffset={16}
      disabled={disabled}
      {...rest}
      onPressIn={e => {
        setPressed(true);
        onPressIn?.(e);
      }}
      onPressOut={e => {
        setPressed(false);
        onPressOut?.(e);
      }}
      style={[
        style,
        blend,
        pressed && pressedStyle,
        pressed && (reduce ? { opacity: 0.7 } : { transform: [{ scale: sink }] }),
      ]}
    />
  );
}

const blend: CSSStyle<ViewStyle> = {
  transform: [{ scale: 1 }],
  transitionProperty: ['transform', 'opacity', 'backgroundColor', 'borderColor'],
  transitionDuration: duration.press,
  transitionTimingFunction: transition.out,
};
