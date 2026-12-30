import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Text } from '@mobile/components/ui/Text';
import { tx } from '@mobile/i18n';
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

const styles = StyleSheet.create({ wrap: { gap: 6 } });
