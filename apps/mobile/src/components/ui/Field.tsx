import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Text } from '@mobile/components/ui/Text';
import { tx } from '@mobile/i18n';
import type { Colors } from '@mobile/theme';
import { appear } from '@mobile/theme/motion';

type Props = { label?: string; hint?: string; error?: string; optional?: boolean; children: ReactNode };

/** A visible label (left out only for inline fields that carry their own accessibilityLabel) above the control, help below it, and the error next to the field it belongs to. */
export function Field({ label, hint, error, optional, children }: Props) {
  return (
    <View style={styles.wrap}>
      {label ? (
        <Text variant="smallMedium">
          {label}
          {optional ? <Text variant="small" color="textDim">{`  ${tx('common.optional')}`}</Text> : null}
        </Text>
      ) : null}
      {children}
      {error ? (
        <Animated.View entering={appear}>
          <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
            {error}
          </Text>
        </Animated.View>
      ) : hint ? (
        <Text variant="caption" color="textDim">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The outline of every box that is typed in: coloured with a soft ring while it has the focus, red when its value is
 * wrong. A ring, because a thicker border would shift the text inside.
 */
export function outline(colors: Colors, focused: boolean, error?: string) {
  const strong = error ? colors.danger : colors.ring;
  return {
    borderColor: error || focused ? strong : colors.input,
    ...(focused ? { boxShadow: `0 0 0 3px ${strong}33` } : null),
  };
}

const styles = StyleSheet.create({ wrap: { gap: 6 } });
