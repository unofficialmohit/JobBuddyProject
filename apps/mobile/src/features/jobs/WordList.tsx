import { View } from 'react-native';
import { Text } from '@mobile/components/ui';

/** Skills or keywords under a small title, as a plain list of words. */
export function WordList({ title, words, dim = false }: { title: string; words: string[]; dim?: boolean }) {
  if (!words.length) return null;
  return (
    <View>
      <Text variant="smallMedium">{title}</Text>
      <Text variant="small" color={dim ? 'textDim' : 'text'}>
        {words.join(', ')}
      </Text>
    </View>
  );
}
