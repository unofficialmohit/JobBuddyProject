import { useState } from 'react';
import { View } from 'react-native';
import { toast } from 'sonner-native';
import { AI_PROVIDERS, AI_SUGGESTED_MODELS, type AiProvider, type SettingsView } from '@jobbuddy/shared';
import { Button, ErrorNote, Select, SwitchRow, Text, TextField } from '@mobile/components/ui';
import { useSaveAi, useSettings, useTestAi } from '@mobile/features/account/api';
import { FormFooter, FormSkeleton } from '@mobile/features/settings/forms/FormFooter';
import { tx } from '@mobile/i18n';
import { fieldErrors } from '@mobile/api/client';
import type { FormProps } from '@mobile/lib/form';
import { gap } from '@mobile/features/settings/forms/styles';

function Inner({
  onDone,
  submitLabel = tx('common.save'),
  skippable,
  settings,
}: FormProps & { skippable?: boolean; settings: SettingsView }) {
  const saved = settings.ai.enabled ? settings.ai : null;
  const save = useSaveAi();
  const test = useTestAi();
  const [enabled, setEnabled] = useState(!!saved || !!skippable);
  const [provider, setProvider] = useState<AiProvider>((saved?.provider as AiProvider | undefined) ?? 'gemini');
  const [model, setModel] = useState(saved?.model ?? AI_SUGGESTED_MODELS.gemini);
  const [apiKey, setApiKey] = useState('');
  const errors = fieldErrors(save.error);
  const keyState = saved && saved.provider === provider ? saved.apiKey : null;

  const changeProvider = (next: AiProvider) => {
    setProvider(next);
    if (!model || model === AI_SUGGESTED_MODELS[provider]) setModel(AI_SUGGESTED_MODELS[next]);
  };

  const submit = () => {
    const input = enabled
      ? { enabled: true as const, provider, model: model.trim(), ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }
      : { enabled: false as const };
    save.mutate(input, {
      onSuccess: () => {
        setApiKey('');
        toast.success(enabled ? tx('ai.saved') : tx('ai.off'));
        onDone?.();
      },
    });
  };

  return (
    <View style={gap.form}>
      <SwitchRow label={tx('ai.use')} hint={tx('ai.useHint')} value={enabled} onChange={setEnabled} />
      {enabled ? (
        <>
          <Select
            label={tx('ai.provider')}
            value={provider}
            onChange={changeProvider}
            options={AI_PROVIDERS.map(p => ({ value: p, label: tx(`ai.providers.${p}`) }))}
          />
          <TextField
            label={tx('ai.model')}
            placeholder={tx('placeholders.aiModel')}
            value={model}
            onChangeText={setModel}
            autoCapitalize="none"
            autoCorrect={false}
            error={errors.model}
            hint={tx('ai.suggested', { model: AI_SUGGESTED_MODELS[provider] })}
          />
          <TextField
            label={tx('ai.apiKey')}
            placeholder={tx('placeholders.apiKey')}
            value={apiKey}
            onChangeText={setApiKey}
            secret
            autoCapitalize="none"
            autoCorrect={false}
            error={errors.apiKey}
            hint={keyState?.set ? tx('common.keySaved', { hint: keyState.hint ?? '••••' }) : tx('common.keyEncrypted')}
          />
        </>
      ) : null}
      <ErrorNote error={Object.keys(errors).length ? null : save.error} />
      {test.data ? (
        <Text variant="small" color="stateReplied">
          {tx('ai.connected', { reply: test.data.reply })}
        </Text>
      ) : (
        <ErrorNote error={test.error} />
      )}
      <FormFooter label={submitLabel} busy={save.isPending} onSubmit={submit}>
        {skippable ? (
          <Button
            variant="ghost"
            label={tx('ai.skip')}
            disabled={save.isPending}
            onPress={() => save.mutate({ enabled: false }, { onSuccess: () => onDone?.() })}
          />
        ) : null}
        {saved ? (
          <Button variant="outline" label={tx('ai.test')} busy={test.isPending} onPress={() => test.mutate()} />
        ) : null}
      </FormFooter>
    </View>
  );
}

export function AiForm(props: FormProps & { skippable?: boolean }) {
  const { data } = useSettings();
  return data ? <Inner {...props} settings={data} /> : <FormSkeleton />;
}
