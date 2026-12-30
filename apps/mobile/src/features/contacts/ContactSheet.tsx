import type { ReactNode } from 'react';
import { Modal } from 'react-native';
import { X } from 'lucide-react-native';
import { Header, IconButton, Screen } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';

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
        <Header
          title={title}
          subtitle={subtitle}
          right={<IconButton icon={X} label={tx('contacts.close')} onPress={onClose} />}
        />
        {children}
      </Screen>
    </Modal>
  );
}
