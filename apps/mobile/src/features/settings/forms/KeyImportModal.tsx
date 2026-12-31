import { useState } from 'react';
import { Share, StyleSheet } from 'react-native';
import { toast } from '@mobile/lib/toast';
import { keyImportTemplate, parseKeyImport, type ProviderName } from '@jobbuddy/shared';
import { Button, FormFooter, TextField } from '@mobile/components/ui';
import { ContactSheet } from '@mobile/features/contacts/ContactSheet';
import { tx } from '@mobile/i18n';

export type KeyValues = Partial<Record<ProviderName, Record<string, string>>>;

/**
 * "Import" for one group of providers: a JSON template with every key field empty, to copy (share sheet or
 * select the text), fill and paste back. Imported values only fill the form fields; the user still presses Save.
 * Values are never logged or shown in errors.
 */
export function KeyImportModal({
  providers,
  visible,
  onClose,
  onImport,
}: {
  providers: readonly ProviderName[];
  visible: boolean;
  onClose: () => void;
  onImport: (values: KeyValues) => void;
}) {
  const [text, setText] = useState(() => keyImportTemplate(providers));
  const [error, setError] = useState<string>();

  const submit = () => {
    const result = parseKeyImport(text, providers);
    if (!result.ok)
      return setError(
        result.error === 'unknown'
          ? tx('keyImport.unknown', { names: result.unknown.join(', ') })
          : tx('keyImport.syntax'),
      );
    if (!result.count) return setError(tx('keyImport.nothing'));
    onImport(result.values);
    toast.success(tx('keyImport.done', { count: result.count }));
    setText(keyImportTemplate(providers));
    setError(undefined);
    onClose();
  };

  return (
    <ContactSheet visible={visible} title={tx('keyImport.title')} subtitle={tx('keyImport.help')} onClose={onClose}>
      <TextField
        label={tx('keyImport.field')}
        value={text}
        onChangeText={v => {
          setText(v);
          setError(undefined);
        }}
        multiline
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        error={error}
        style={styles.json}
      />
      <FormFooter label={tx('keyImport.submit')} onSubmit={submit}>
        <Button label={tx('keyImport.cancel')} variant="ghost" onPress={onClose} />
        <Button label={tx('keyImport.copy')} variant="outline" onPress={() => void Share.share({ message: text })} />
      </FormFooter>
    </ContactSheet>
  );
}

const styles = StyleSheet.create({
  json: { minHeight: 260, fontFamily: 'monospace', fontSize: 13 },
});
