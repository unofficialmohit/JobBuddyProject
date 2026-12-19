import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { Header, IconButton } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { spacing } from '@mobile/theme';

/** Page header with a back button, for screens pushed on the stack. */
export function BackBar({
  title,
  subtitle,
  right,
  onBack,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onBack: () => void;
}) {
  return (
    <View style={styles.row}>
      <IconButton icon={ArrowLeft} label={tx('settingsScreen.back')} onPress={onBack} />
      <View style={styles.flex}>
        <Header title={title} subtitle={subtitle} right={right} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xxs, marginLeft: -spacing.xs },
  flex: { flex: 1 },
});
