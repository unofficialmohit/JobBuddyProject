import { StyleSheet, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { IconButton } from '@mobile/components/ui/Button';
import { spacing, TOUCH } from '@mobile/theme';

/** The way back in every top bar: its touch area reaches into the page's side padding, so the arrow starts where the content does. */
export function BackButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.button}>
      <IconButton icon={ArrowLeft} label={label} onPress={onPress} />
    </View>
  );
}

/** How far a title beside the back button starts from the page's edge, for a line under that title. */
export const BACK_INSET = TOUCH - spacing.md + spacing.xxs;

const styles = StyleSheet.create({ button: { marginLeft: -spacing.md, marginRight: spacing.xxs } });
