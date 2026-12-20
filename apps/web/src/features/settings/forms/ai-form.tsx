'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { AI_PROVIDERS, AI_SUGGESTED_MODELS, type AiProvider, type SettingsView } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { Switch } from '@web/components/ui/switch';
import { useAiModels, useSaveAi, useSettings, useTestAi } from '@web/features/account/api';
import { FormActions, FormSkeleton, type FormProps } from '@web/features/settings/forms/form-actions';
import { fieldErrors } from '@web/lib/api';
import { tx } from '@web/i18n';

const PROVIDER_LABEL: Record<AiProvider, string> = {
  gemini: 'Google Gemini',
  claude: 'Anthropic Claude',
  openai: 'OpenAI',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  mistral: 'Mistral',
  deepseek: 'DeepSeek',
};

function AiFormInner({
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
  // the key to list models with: set when the key field loses focus, so we don't call on every keystroke
  const [probeKey, setProbeKey] = useState('');
  const errors = fieldErrors(save.error);
  const keyState = saved && saved.provider === provider ? saved.apiKey : null;
  const models = useAiModels(provider, probeKey, enabled && (probeKey.length >= 8 || !!keyState?.set));
  const liveModels = models.data ?? [];

  // the prefilled model was retired: show the provider's current one instead (never replace a model the user typed)
  const prefilled = !model || model === AI_SUGGESTED_MODELS[provider] || model === saved?.model;
  const shownModel = prefilled && liveModels.length && !liveModels.includes(model) ? liveModels[0]! : model;

  const changeProvider = (next: AiProvider) => {
    setProvider(next);
    setProbeKey(apiKey.trim());
    // keep a model the user typed; swap only the suggestion for the old provider
    if (!shownModel || shownModel === AI_SUGGESTED_MODELS[provider] || shownModel === liveModels[0])
      setModel(AI_SUGGESTED_MODELS[next]);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = enabled
      ? {
          enabled: true as const,
          provider,
          model: shownModel.trim(),
          ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}),
        }
      : { enabled: false as const };
    save.mutate(input, {
      onSuccess: () => {
        setApiKey('');
        toast.success(enabled ? tx('settings.ai.saved') : tx('settings.ai.off'));
        onDone?.();
      },
    });
  };

  const skip = () => save.mutate({ enabled: false }, { onSuccess: () => onDone?.() });

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <label className="flex items-start gap-3">
        <Switch checked={enabled} onCheckedChange={setEnabled} className="mt-0.5" />
        <span>
          <span className="block text-sm font-medium">{tx('settings.ai.use')}</span>
          <span className="block text-sm text-muted-foreground">{tx('settings.ai.useHelp')}</span>
        </span>
      </label>

      {enabled ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('settings.ai.provider')} htmlFor="ai-provider">
            <NativeSelect
              id="ai-provider"
              value={provider}
              onChange={e => changeProvider(e.target.value as AiProvider)}
            >
              {AI_PROVIDERS.map(p => (
                <option key={p} value={p}>
                  {PROVIDER_LABEL[p]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field
            label={tx('settings.ai.model')}
            htmlFor="ai-model"
            error={errors.model}
            hint={tx('settings.ai.suggested', { model: liveModels[0] ?? AI_SUGGESTED_MODELS[provider] })}
          >
            <Input
              placeholder={tx('placeholders.aiModel')}
              id="ai-model"
              value={shownModel}
              onChange={e => setModel(e.target.value)}
              list="ai-model-options"
              autoComplete="off"
              className="h-9"
            />
            <datalist id="ai-model-options">
              {liveModels.map(m => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </Field>
          <Field
            label={tx('settings.apiKey')}
            htmlFor="ai-key"
            className="sm:col-span-2"
            error={errors.apiKey}
            hint={
              keyState?.set ? tx('settings.keySaved', { hint: keyState.hint ?? '••••' }) : tx('settings.keyEncrypted')
            }
          >
            <Input
              placeholder={tx('placeholders.apiKey')}
              id="ai-key"
              type="password"
              autoComplete="off"
              value={apiKey}
              onChange={e => setApiKey(e.target.value)}
              onBlur={() => setProbeKey(apiKey.trim())}
              className="h-9"
            />
          </Field>
        </div>
      ) : null}

      <ErrorNote error={Object.keys(errors).length ? null : save.error} />
      {test.data ? (
        <p className="text-sm text-state-replied">{tx('settings.ai.connected', { reply: test.data.reply })}</p>
      ) : (
        <ErrorNote error={test.error} />
      )}

      <FormActions busy={save.isPending} label={submitLabel}>
        {skippable ? (
          <Button type="button" variant="ghost" onClick={skip} disabled={save.isPending}>
            {tx('settings.ai.skip')}
          </Button>
        ) : null}
        {saved ? (
          <Button type="button" variant="outline" onClick={() => test.mutate()} disabled={test.isPending}>
            {test.isPending ? tx('settings.testing') : tx('settings.testConnection')}
          </Button>
        ) : null}
      </FormActions>
    </form>
  );
}

/** Waits for the saved settings, so the form starts from them. */
export function AiForm(props: FormProps & { skippable?: boolean }) {
  const { data: settings } = useSettings();
  return settings ? <AiFormInner {...props} settings={settings} /> : <FormSkeleton />;
}
