import { readFile } from '@dr.pogodin/react-native-fs';
import { errorCodes, isErrorWithCode, keepLocalCopy, pick, types } from '@react-native-documents/picker';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, ErrorNote, Text, TextField } from '@mobile/components/ui';
import { ContactSheet } from '@mobile/features/contacts/ContactSheet';
import { useImportContacts } from '@mobile/features/contacts/api';
import { tx } from '@mobile/i18n';
import { num } from '@mobile/lib/format';
import { spacing } from '@mobile/theme';

export function ImportContacts({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const importCsv = useImportContacts();
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const result = importCsv.data;

  const close = () => {
    importCsv.reset();
    setCsv('');
    setFileName(null);
    setReadError(null);
    onClose();
  };

  const choose = async () => {
    setReadError(null);
    try {
      const [res] = await pick({ type: [types.csv, types.plainText], mode: 'import' });
      if (!res) return;
      const name = res.name ?? 'contacts.csv';
      const [copy] = await keepLocalCopy({ files: [{ uri: res.uri, fileName: name }], destination: 'cachesDirectory' });
      if (copy?.status !== 'success') return setReadError(tx('contacts.readFailed'));
      setCsv(await readFile(decodeURI(copy.localUri.replace(/^file:\/\//, '')), 'utf8'));
      setFileName(name);
    } catch (e) {
      if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) return;
      setReadError(tx('contacts.readFailed'));
    }
  };

  return (
    <ContactSheet
      visible={visible}
      title={tx('contacts.importTitle')}
      subtitle={tx('contacts.importBody')}
      onClose={close}
    >
      {result ? (
        <View style={{ gap: spacing.sm }}>
          <Text>{tx('contacts.importResult', { added: num(result.added), skipped: num(result.skipped) })}</Text>
          {result.errors.map(e => (
            <Text key={e.line} variant="small" color="textDim">
              {tx('contacts.importLine', { line: e.line, message: e.message })}
            </Text>
          ))}
          <Button label={tx('contacts.done')} onPress={close} block />
        </View>
      ) : (
        <View style={{ gap: spacing.lg }}>
          <View style={{ gap: spacing.xs }}>
            <Button variant="outline" label={tx('contacts.pickFile')} onPress={() => void choose()} block />
            {fileName ? (
              <Text variant="small" color="textDim" numberOfLines={1}>
                {tx('contacts.pickedFile', { name: fileName })}
              </Text>
            ) : null}
          </View>
          <TextField
            label={tx('contacts.pasteLabel')}
            multiline
            value={csv}
            onChangeText={setCsv}
            placeholder={tx('contacts.pastePlaceholder')}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {readError ? (
            <Text variant="small" color="danger">
              {readError}
            </Text>
          ) : null}
          <ErrorNote error={importCsv.error} />
          <Button
            label={importCsv.isPending ? tx('contacts.importing') : tx('contacts.import')}
            onPress={() => importCsv.mutate(csv)}
            busy={importCsv.isPending}
            disabled={!csv.trim()}
            block
          />
        </View>
      )}
    </ContactSheet>
  );
}
