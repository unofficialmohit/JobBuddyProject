import type { LucideIcon } from '@mobile/components/ui/icons';
import { StyleSheet, View } from 'react-native';
import { Row, Text } from '@mobile/components/ui';
import { spacing, useTheme, type Colors } from '@mobile/theme';

/** How a setting stands, in a word or two at the right end of its row; `spoken` says it in full. */
type State = { text: string; spoken?: string; color?: keyof Colors };

/** A row of the settings: what it is, how it stands, and an arrow when a tap opens another screen. */
export function NavRow({
  icon: Icon,
  title,
  state,
  opens = true,
  onPress,
}: {
  icon: LucideIcon;
  title: string;
  state?: State;
  opens?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Row
      onPress={onPress}
      opens={opens}
      accessibilityLabel={state ? `${title}. ${state.spoken ?? state.text}` : title}
      mark={<Icon size={20} color={colors.textDim} />}
    >
      <View style={styles.line}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        {state ? (
          <Text variant="small" color={state.color ?? 'textDim'} numberOfLines={1} style={styles.state}>
            {state.text}
          </Text>
        ) : null}
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flexGrow: 1, flexShrink: 0, maxWidth: '75%' },
  state: { flexShrink: 1, textAlign: 'right' },
});
