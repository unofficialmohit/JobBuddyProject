import { useState, type ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion, type CSSStyle } from 'react-native-reanimated';
import { duration, transition } from '@mobile/theme/motion';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type TouchableProps = Omit<PressableProps, 'style' | 'children' | 'ref'> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** the background while the finger is down; '#rrggbb', with or without two more digits for see-through */
  pressedColor?: string;
  /** how far it sinks under the finger; 1 keeps it still (rows as wide as the page), more than 1 lets it swell (glass) */
  sink?: number;
};

/**
 * Everything that can be tapped. It sinks a little the moment the finger lands and comes back when it lifts; colours
 * (picked or not, pressed or not) blend instead of switching. With reduced motion it only dims.
 */
export function Touchable({
  style,
  pressedColor,
  sink = 0.97,
  disabled,
  onPressIn,
  onPressOut,
  ...rest
}: TouchableProps) {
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
        // at rest the same colour, see-through: from no background at all it would blend through black and flash dark
        pressedColor ? { backgroundColor: `${pressedColor.slice(0, 7)}00` } : null,
        style,
        blend,
        sink > 1 && !pressed ? springBack : null,
        pressed && pressedColor ? { backgroundColor: pressedColor } : null,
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
/** Only the size goes past its goal and back; a colour that did would flash. */
const springBack: CSSStyle<ViewStyle> = {
  transitionDuration: [duration.springBack, duration.press, duration.press, duration.press],
  transitionTimingFunction: [transition.springBack, transition.out, transition.out, transition.out],
};
