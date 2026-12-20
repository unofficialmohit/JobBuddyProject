import { createContext, useContext, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, ListSkeleton } from '@mobile/components/ui';
import { spacing } from '@mobile/theme';

type Back = { label: string; onPress: () => void };

/**
 * Lets a wrapper (the setup wizard) put a Back button on the same row as a form's submit button, without every form
 * having to pass it through.
 */
export const FormBackContext = createContext<Back | null>(null);

export function FormFooter({
  label,
  busy,
  onSubmit,
  hideSubmit,
  children,
}: {
  label: string;
  busy?: boolean;
  onSubmit: () => void;
  /** leave the submit button out until the form can be sent */
  hideSubmit?: boolean;
  children?: ReactNode;
}) {
  const back = useContext(FormBackContext);
  return (
    <View style={styles.row}>
      {back ? <Button variant="ghost" label={back.label} onPress={back.onPress} style={styles.back} /> : null}
      <View style={styles.actions}>
        {children}
        {hideSubmit ? null : <Button label={label} onPress={onSubmit} busy={busy} />}
      </View>
    </View>
  );
}

export const FormSkeleton = () => <ListSkeleton rows={4} />;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md },
  // Back hugs the left edge; the form's own buttons stay together on the right
  back: { marginRight: 'auto' },
  actions: {
    flexShrink: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.xs,
    marginLeft: 'auto',
  },
});
