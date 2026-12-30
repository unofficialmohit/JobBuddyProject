import { useState } from 'react';
import { View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import { AI_PROVIDERS, type AiProvider, type SettingsView } from '@jobbuddy/shared';
import { Button, ErrorNote, Select, SwitchRow, Text, TextField } from '@mobile/components/ui';
import { useListAiModels, useSaveAi, useSettings, useTestAi } from '@mobile/features/account/api';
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
  const list = useListAiModels();
  const [enabled, setEnabled] = useState(!!saved || !!skippable);
  const [provider, setProvider] = useState<AiProvider>((saved?.provider as AiProvider | undefined) ?? 'gemini');
  const [model, setModel] = useState(saved?.model ?? '');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<string[] | null>(null);
  const [modelMissing, setModelMissing] = useState(false);
  const errors = fieldErrors(save.error);
  const keyState = saved && saved.provider === provider ? saved.apiKey : null;
  // Save and Test appear only once a model is chosen (turning AI off can always be saved)
  const ready = !enabled || !!model;
  const canList = apiKey.trim().length >= 8 || !!keyState?.set;

  // before the list is fetched, the saved model is the only choice
  const options = models ?? (model ? [model] : []);

  const changeProvider = (next: AiProvider) => {
    setProvider(next);
    test.reset();
    setModels(null);
    list.reset();
    setModel(saved?.provider === next ? saved.model : '');
  };

  const listModels = () =>
    list.mutate(
      { provider, apiKey: apiKey.trim() },
      {
        onSuccess: found => {
          setModels(found);
          // a retired model can't stay selected
          if (!found.includes(model)) setModel(found[0] ?? '');
          setModelMissing(false);
        },
      },
    );

  const submit = () => {
    if (enabled && !model) {
      setModelMissing(true);
      return;
    }
    const input = enabled
      ? { enabled: true as const, provider, model, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) }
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
          <Button
            variant="outline"
            label={tx('ai.listModels')}
            busy={list.isPending}
            disabled={!canList}
            onPress={listModels}
          />
          <ErrorNote error={list.error} />
          {models && !models.length ? (
            <Text variant="small" color="textDim">
              {tx('ai.noModels')}
            </Text>
          ) : null}
          {options.length ? (
            <Select
              label={tx('ai.model')}
              value={model || undefined}
              onChange={m => {
                setModel(m);
                test.reset();
                setModelMissing(false);
              }}
              options={options.map(m => ({ value: m, label: m }))}
              error={modelMissing ? tx('ai.modelRequired') : errors.model}
            />
          ) : modelMissing ? (
            <Text variant="small" color="danger">
              {tx('ai.modelRequired')}
            </Text>
          ) : null}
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
      <FormFooter label={submitLabel} busy={save.isPending} onSubmit={submit} hideSubmit={!ready}>
        {skippable ? (
          <Button
            variant="ghost"
            label={tx('ai.skip')}
            disabled={save.isPending}
            onPress={() => save.mutate({ enabled: false }, { onSuccess: () => onDone?.() })}
          />
        ) : null}
        {enabled && model && canList ? (
          <Button
            variant="outline"
            label={tx('ai.test')}
            busy={test.isPending}
            onPress={() => test.mutate({ provider, model, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) })}
          />
        ) : null}
      </FormFooter>
    </View>
  );
}

export function AiForm(props: FormProps & { skippable?: boolean }) {
  const { data } = useSettings();
  return data ? <Inner {...props} settings={data} /> : <FormSkeleton />;
}
