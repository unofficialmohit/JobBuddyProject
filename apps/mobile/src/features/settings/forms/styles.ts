import { StyleSheet } from 'react-native';
import { spacing } from '@mobile/theme';

export const gap = StyleSheet.create({
  form: { gap: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.sm },
  cell: { flex: 1 },
});
