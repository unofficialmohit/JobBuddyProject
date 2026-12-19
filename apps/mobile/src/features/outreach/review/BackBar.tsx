import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ArrowLeft } from 'lucide-react-native';
import { IconButton } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { leave } from '@mobile/navigation/actions';

/** Stack screens have no native header, so they carry their own way back. */
export function BackBar() {
  const navigation = useNavigation();
  return (
    <View style={{ alignItems: 'flex-start', marginLeft: -12 }}>
      <IconButton icon={ArrowLeft} label={tx('emailEdit.back')} onPress={() => leave(navigation)} />
    </View>
  );
}
