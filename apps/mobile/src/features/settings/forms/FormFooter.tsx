import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, ListSkeleton } from '@mobile/components/ui';
import { spacing } from '@mobile/theme';

export function FormFooter({
  label,
  busy,
  onSubmit,
  children,
}: {
  label: string;
  busy?: boolean;
  onSubmit: () => void;
  children?: ReactNode;
}) {
  return (
    <View style={styles.row}>
      {children}
      <Button label={label} onPress={onSubmit} busy={busy} />
    </View>
  );
}

export const FormSkeleton = () => <ListSkeleton rows={4} />;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.xs, marginTop: spacing.md },
});
