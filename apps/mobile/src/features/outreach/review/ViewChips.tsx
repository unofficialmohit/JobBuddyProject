import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { Text } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { radius, spacing, TOUCH, useTheme } from '@mobile/theme';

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
          <Pressable
            key={c.key}
            accessibilityRole="button"
            accessibilityLabel={tx('outboxScreen.viewLabel', { label: c.label, n: c.count })}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(c.key)}
            android_ripple={{ color: colors.muted }}
            style={[
              styles.chip,
              { borderColor: on ? colors.primary : colors.input, backgroundColor: on ? colors.primary : colors.card },
            ]}
          >
            <Text variant="smallMedium" color={on ? 'onPrimary' : 'textDim'}>
              {c.label} {c.count}
            </Text>
          </Pressable>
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
    overflow: 'hidden',
  },
});
