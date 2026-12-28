import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { FileJson, Plus } from 'lucide-react-native';
import { qk } from '@mobile/api/keys';
import { Button, Screen, Text } from '@mobile/components/ui';
import { AiForm } from '@mobile/features/settings/forms/AiForm';
import { ProfileForm } from '@mobile/features/settings/forms/ProfileForm';
import { ProvidersForm } from '@mobile/features/settings/forms/ProvidersForm';
import { ResumesManager } from '@mobile/features/resumes/ResumesManager';
import { SendingForm } from '@mobile/features/settings/forms/SendingForm';
import { SmtpForm } from '@mobile/features/settings/forms/SmtpForm';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { HideEmailedSwitch } from '@mobile/features/settings/parts/HideEmailedSwitch';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { tx } from '@mobile/i18n';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { leave } from '@mobile/navigation/actions';

export function SettingsFormScreen({ navigation, route }: AppScreen<'SettingsForm'>) {
  const { form } = route.params;
  const done = () => leave(navigation);
  const addResume = () => navigation.navigate('AddResume');
  const [importing, setImporting] = useState(false);
  const client = useQueryClient();
  const pull = usePullRefresh(() => client.refetchQueries({ queryKey: qk.resumes }));
  const isResumes = form === 'resume';
  return (
    <Screen
      // the resume list can be pulled to refresh, which the form preset leaves out
      preset={isResumes ? 'scroll' : 'form'}
      refreshing={pull.isRefreshing}
      onRefresh={isResumes ? pull.onRefresh : undefined}
      edges={['top', 'bottom']}
      // the title row stays at the top while the form scrolls
      header={
        <BackBar
          title={tx(`setup.steps.${form}.title`)}
          onBack={navigation.goBack}
          right={
            form === 'keys' ? (
              <Button
                variant="outline"
                size="sm"
                icon={FileJson}
                label={tx('keyImport.button')}
                onPress={() => setImporting(true)}
              />
            ) : form === 'resume' ? (
              <Button
                size="sm"
                icon={Plus}
                label={tx('resumes.addShort')}
                accessibilityHint={tx('resumes.addTitle')}
                onPress={addResume}
              />
            ) : undefined
          }
        />
      }
    >
      <Text color="textDim" style={{ marginBottom: spacing.lg }}>
        {tx(`setup.steps.${form}.intro`)}
      </Text>
      <View>
        {form === 'ai' ? <AiForm onDone={done} /> : null}
        {form === 'resume' ? <ResumesManager onAdd={addResume} /> : null}
        {form === 'profile' ? (
          <>
            <HideEmailedSwitch />
            <ProfileForm onDone={done} />
          </>
        ) : null}
        {form === 'smtp' ? <SmtpForm onDone={done} /> : null}
        {form === 'sending' ? <SendingForm onDone={done} /> : null}
        {form === 'keys' ? (
          <ProvidersForm onDone={done} importOpen={importing} onImportClose={() => setImporting(false)} />
        ) : null}
      </View>
    </Screen>
  );
}
