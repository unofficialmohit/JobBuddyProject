import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { BackButton, Text } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { spacing } from '@mobile/theme';

/** Top bar for stack screens that have no native header. */
export function BackBar({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  return (
    <View style={styles.bar}>
      <BackButton label={tx('jobDetail.back')} onPress={onBack} />
      <Text variant="subheading" numberOfLines={1} style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, marginRight: spacing.xs },
});
