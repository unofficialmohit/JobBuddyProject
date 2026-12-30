import type { ReactNode } from 'react';
import { BackButton, Header } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';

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
    <Header
      title={title}
      subtitle={subtitle}
      left={<BackButton label={tx('settingsScreen.back')} onPress={onBack} />}
      right={right}
    />
  );
}
