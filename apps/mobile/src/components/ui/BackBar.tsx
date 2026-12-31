import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { ArrowLeft } from '@mobile/components/ui/icons';
import { IconButton } from '@mobile/components/ui/Button';
import { GlassGroup } from '@mobile/components/ui/Glass';
import { Header } from '@mobile/components/ui/Layout';
import { tx } from '@mobile/i18n';
import { spacing } from '@mobile/theme';

/** The title row of every screen that has a way back. `small`: the page itself starts with a bigger heading (a job). */
export function BackBar({
  title,
  right,
  onBack,
  small = false,
}: {
  title: string;
  right?: ReactNode;
  onBack: () => void;
  small?: boolean;
}) {
  return (
    <Header
      title={title}
      size={small ? 'small' : 'inner'}
      left={
        <GlassGroup style={styles.back}>
          <IconButton icon={ArrowLeft} label={tx('common.back')} onPress={onBack} />
        </GlassGroup>
      }
      right={right}
    />
  );
}

const styles = StyleSheet.create({ back: { marginRight: spacing.sm } });
