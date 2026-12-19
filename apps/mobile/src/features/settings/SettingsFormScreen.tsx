import { View } from 'react-native';
import { Screen, Text } from '@mobile/components/ui';
import { AiForm } from '@mobile/features/settings/forms/AiForm';
import { ProfileForm } from '@mobile/features/settings/forms/ProfileForm';
import { ProvidersForm } from '@mobile/features/settings/forms/ProvidersForm';
import { ResumesManager } from '@mobile/features/resumes/ResumesManager';
import { SendingForm } from '@mobile/features/settings/forms/SendingForm';
import { SmtpForm } from '@mobile/features/settings/forms/SmtpForm';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { leave } from '@mobile/navigation/actions';

export function SettingsFormScreen({ navigation, route }: AppScreen<'SettingsForm'>) {
  const { form } = route.params;
  const done = () => leave(navigation);
  return (
    <Screen preset="form" edges={['top', 'bottom']}>
      <BackBar title={tx(`setup.steps.${form}.title`)} onBack={navigation.goBack} />
      <Text color="textDim" style={{ marginBottom: spacing.lg }}>
        {tx(`setup.steps.${form}.intro`)}
      </Text>
      <View>
        {form === 'ai' ? <AiForm onDone={done} /> : null}
        {form === 'resume' ? <ResumesManager /> : null}
        {form === 'profile' ? <ProfileForm onDone={done} /> : null}
        {form === 'smtp' ? <SmtpForm onDone={done} /> : null}
        {form === 'sending' ? <SendingForm onDone={done} /> : null}
        {form === 'keys' ? <ProvidersForm onDone={done} /> : null}
      </View>
    </Screen>
  );
}
