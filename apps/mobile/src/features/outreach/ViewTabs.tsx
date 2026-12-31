import { ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { Text, Touchable } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { haptics } from '@mobile/lib/haptics';
import { spacing, TOUCH, useTheme } from '@mobile/theme';
import { duration, SCROLL_DELAY, transition } from '@mobile/theme/motion';

type Tab<K extends string> = { key: K; label: string; count: number };

/** The parts of one list, each with how many it holds, on the line the list starts from. They scroll sideways. */
export function ViewTabs<K extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: Tab<K>[];
  value: K;
  onChange: (key: K) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.strip, { borderBottomColor: colors.border }]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        accessibilityLabel={tx('outboxScreen.show')}
        contentContainerStyle={styles.row}
      >
        {tabs.map(t => {
          const on = t.key === value;
          return (
            <Touchable
              key={t.key}
              accessibilityRole="tab"
              accessibilityLabel={tx('outboxScreen.viewLabel', { label: t.label, n: t.count })}
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (on) return;
                haptics.selection();
                onChange(t.key);
              }}
              unstable_pressDelay={SCROLL_DELAY}
              style={styles.tab}
            >
              <Text variant="smallMedium" color={on ? 'text' : 'textDim'} blend>
                {t.label}
              </Text>
              <Text variant="small" color="textDim" style={styles.count}>
                {t.count}
              </Text>
              <Animated.View
                style={[styles.under, { backgroundColor: colors.primary, opacity: on ? 1 : 0 }, styles.fade]}
              />
            </Touchable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = {
  ...StyleSheet.create({
    strip: { borderBottomWidth: StyleSheet.hairlineWidth },
    row: { gap: spacing.xl, paddingHorizontal: spacing.md },
    tab: { minHeight: TOUCH, flexDirection: 'row', alignItems: 'center', gap: 6 },
    count: { fontVariant: ['tabular-nums'] },
    under: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2 },
  }),
  fade: {
    transitionProperty: 'opacity' as const,
    transitionDuration: duration.small,
    transitionTimingFunction: transition.out,
  },
};
