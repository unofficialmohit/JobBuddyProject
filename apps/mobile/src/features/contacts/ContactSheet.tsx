import type { ReactNode } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { X } from 'lucide-react-native';
import { Header, IconButton, Screen } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { spacing } from '@mobile/theme';

/** A full-screen sheet for the add and import forms. */
export function ContactSheet({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <Screen preset="form" edges={['top', 'bottom']}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Header title={title} subtitle={subtitle} />
          </View>
          <IconButton icon={X} label={tx('contacts.close')} onPress={onClose} />
        </View>
        {children}
      </Screen>
    </Modal>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xxs },
  flex: { flex: 1 },
});
