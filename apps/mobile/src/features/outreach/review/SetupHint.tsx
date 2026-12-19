import { View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ApiError } from '@mobile/api/client';
import { Button, ErrorNote } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import type { AppStackParams } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

/** An error note; when email is not set up it also links to the email settings. */
export function SetupHint({ error }: { error: unknown }) {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParams>>();
  if (!error) return null;
  const setup = error instanceof ApiError && error.code === 'SETUP_REQUIRED';
  return (
    <View style={{ gap: spacing.xs, alignItems: 'flex-start' }}>
      <ErrorNote error={error} />
      {setup ? (
        <Button
          label={tx('review.openSettings')}
          variant="outline"
          size="sm"
          onPress={() => navigation.navigate('SettingsForm', { form: 'smtp' })}
        />
      ) : null}
    </View>
  );
}
