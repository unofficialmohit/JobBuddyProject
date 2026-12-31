import type { ReactNode } from 'react';
import { Modal } from 'react-native';
import { X } from '@mobile/components/ui/icons';
import { Header, IconButton, Screen, Text } from '@mobile/components/ui';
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
      <Screen
        preset="form"
        edges={['top', 'bottom']}
        header={
          <Header
            size="inner"
            title={title}
            right={<IconButton icon={X} label={tx('contacts.close')} onPress={onClose} />}
          />
        }
      >
        {subtitle ? (
          <Text variant="small" color="textDim" style={{ marginBottom: spacing.md }}>
            {subtitle}
          </Text>
        ) : null}
        {children}
      </Screen>
    </Modal>
  );
}
