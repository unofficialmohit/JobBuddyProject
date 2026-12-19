import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { IconButton, Text } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { spacing } from '@mobile/theme';

/** Top bar for stack screens that have no native header. */
export function BackBar({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  return (
    <View style={styles.bar}>
      <IconButton icon={ArrowLeft} label={tx('jobDetail.back')} onPress={onBack} />
      <Text variant="subheading" numberOfLines={1} style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginLeft: -spacing.xs },
  title: { flex: 1 },
});
