import { StyleSheet, View } from 'react-native';
import { ArrowLeft } from '@mobile/components/ui/icons';
import { IconButton } from '@mobile/components/ui/Button';
import { spacing } from '@mobile/theme';

/** The way back in every top bar: its touch area reaches into the page's side padding, so the arrow starts where the content does. */
export function BackButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.button}>
      <IconButton icon={ArrowLeft} label={label} onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({ button: { marginLeft: -spacing.md, marginRight: spacing.xxs } });
