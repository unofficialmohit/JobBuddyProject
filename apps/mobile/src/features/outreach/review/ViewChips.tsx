import { ScrollView, StyleSheet } from 'react-native';
import { Text, Touchable } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { haptics } from '@mobile/lib/haptics';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';
import { SCROLL_DELAY } from '@mobile/theme/motion';

type Chip<K extends string> = { key: K; label: string; count: number };

/** Single-choice filter chips that scroll sideways, each with its count. */
export function ViewChips<K extends string>({
  chips,
  value,
  onChange,
}: {
  chips: Chip<K>[];
  value: K;
  onChange: (key: K) => void;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={tx('outboxScreen.show')}
      contentContainerStyle={styles.row}
    >
      {chips.map(c => {
        const on = c.key === value;
        return (
          <Touchable
            key={c.key}
            accessibilityRole="button"
            accessibilityLabel={tx('outboxScreen.viewLabel', { label: c.label, n: c.count })}
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              haptics.selection();
              onChange(c.key);
            }}
            unstable_pressDelay={SCROLL_DELAY}
            style={[
              styles.chip,
              { borderColor: on ? colors.primary : colors.input, backgroundColor: on ? colors.primary : colors.card },
            ]}
          >
            <Text variant="smallMedium" color={on ? 'onPrimary' : 'textDim'} blend>
              {c.label} {c.count}
            </Text>
          </Touchable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.xs, paddingVertical: spacing.xxs },
  chip: {
    minHeight: TOUCH,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.pill,
  },
});
