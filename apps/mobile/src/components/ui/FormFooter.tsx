import { createContext, useContext, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '@mobile/components/ui/Button';
import { Footer } from '@mobile/components/ui/Screen';
import { ErrorNote } from '@mobile/components/ui/States';
import { spacing } from '@mobile/theme';

type Back = { label: string; onPress: () => void };

/**
 * Lets a wrapper (the setup wizard) put a Back button on the same row as a form's submit button, without every form
 * having to pass it through.
 */
export const FormBackContext = createContext<Back | null>(null);

/**
 * The submit button of a form, always in view at the bottom of the screen, however long the form is. It can be pressed
 * from anywhere on the page, so what went wrong is said right above it and not at the end of the fields.
 */
export function FormFooter({
  label,
  onSubmit,
  busy,
  disabled,
  hideSubmit,
  error,
  note,
  children,
}: {
  label: string;
  onSubmit: () => void;
  busy?: boolean;
  disabled?: boolean;
  /** leave the submit button out until the form can be sent */
  hideSubmit?: boolean;
  /** why it was not sent: `formError(…)` */
  error?: unknown;
  /** more to say about it than one line */
  note?: ReactNode;
  /** other buttons, before the submit button */
  children?: ReactNode;
}) {
  const back = useContext(FormBackContext);
  if (hideSubmit && !back && !children && !error && !note) return null;
  return (
    <Footer>
      <View style={styles.box}>
        {note ? (
          <ScrollView style={styles.note} alwaysBounceVertical={false} persistentScrollbar>
            {note}
          </ScrollView>
        ) : null}
        <ErrorNote error={error} />
        <View style={styles.row}>
          {back ? <Button variant="outline" label={back.label} onPress={back.onPress} /> : null}
          {children}
          {hideSubmit ? null : (
            <Button label={label} onPress={onSubmit} busy={busy} disabled={disabled} style={styles.submit} />
          )}
        </View>
      </View>
    </Footer>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, gap: spacing.xs },
  // a mail server can have a lot to say; the fields above stay in view
  note: { flexGrow: 0, maxHeight: 140 },
  // where the words are too long for one row, the submit button gets a row of its own
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  submit: { flexGrow: 1 },
});
