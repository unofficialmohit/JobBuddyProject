'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { Trans } from 'react-i18next';
import { useForm, useWatch, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';
import {
  SMTP_PRESETS,
  smtpSettingsSchema,
  type SmtpPreset,
  type SmtpSettingsInput,
  type SettingsView,
} from '@jobbuddy/shared';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { useSaveSmtp, useSettings, useTestSmtp } from '@web/features/account/api';
import { FormActions, FormSkeleton, type FormProps } from '@web/features/settings/forms/form-actions';
import { fieldErrors } from '@web/lib/api';
import { tx } from '@web/i18n';

const PRESETS = ['gmail', 'outlook', 'zoho', 'custom'] as const;
const presetLabel = (preset: SmtpPreset) => tx(`settings.smtp.preset.${preset}`);

function help(preset: SmtpPreset): React.ReactNode {
  if (preset === 'gmail') {
    return (
      <Trans
        i18nKey="settings.smtp.help.gmail"
        components={{
          link: (
            <a
              className="underline"
              href="https://myaccount.google.com/apppasswords"
              target="_blank"
              rel="noreferrer"
            />
          ),
        }}
      />
    );
  }
  if (preset === 'outlook') return tx('settings.smtp.help.outlook');
  if (preset === 'zoho') return tx('settings.smtp.help.zoho');
  return undefined;
}

const port = { valueAsNumber: true } as const;

function SmtpFormInner({
  onDone,
  submitLabel = tx('settings.smtp.saveCheck'),
  settings,
}: FormProps & { settings: SettingsView }) {
  const saved = settings.smtp;
  const save = useSaveSmtp();
  const test = useTestSmtp();
  const [checkFailed, setCheckFailed] = useState(false);

  const form = useForm<SmtpSettingsInput>({
    resolver: zodResolver(smtpSettingsSchema),
    defaultValues: saved
      ? { ...saved, replyTo: saved.replyTo || undefined, password: undefined }
      : { preset: 'gmail', ...SMTP_PRESETS.gmail, user: '', fromName: '' },
  });
  const { errors } = form.formState;
  const preset = useWatch({ control: form.control, name: 'preset' });

  useEffect(() => {
    for (const [path, message] of Object.entries(fieldErrors(save.error))) {
      form.setError(path as FieldPath<SmtpSettingsInput>, { message });
    }
  }, [save.error, form]);

  const choosePreset = (next: SmtpPreset) => {
    form.setValue('preset', next);
    if (next !== 'custom') {
      const p = SMTP_PRESETS[next];
      for (const key of ['host', 'port', 'secure', 'imapHost', 'imapPort'] as const) form.setValue(key, p[key]);
    }
  };

  const onSubmit = form.handleSubmit(values => {
    if (!saved?.password.set && !values.password) {
      form.setError('password', { message: tx('settings.smtp.enterPassword') });
      return;
    }
    setCheckFailed(false);
    save.mutate(
      { ...values, password: values.password || undefined, replyTo: values.replyTo || undefined },
      {
        onSuccess: () => {
          form.setValue('password', undefined);
          test.mutate(undefined, {
            onSuccess: () => {
              toast.success(tx('settings.smtp.saved'));
              onDone?.();
            },
            onError: () => setCheckFailed(true),
          });
        },
      },
    );
  });

  return (
    <form onSubmit={e => void onSubmit(e)} className="flex flex-col gap-5" noValidate>
      <Field label={tx('settings.smtp.provider')} htmlFor="preset" hint={help(preset)}>
        <NativeSelect id="preset" value={preset} onChange={e => choosePreset(e.target.value as SmtpPreset)}>
          {PRESETS.map(p => (
            <option key={p} value={p}>
              {presetLabel(p)}
            </option>
          ))}
        </NativeSelect>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('settings.smtp.address')} htmlFor="smtp-user" error={errors.user?.message}>
          <Input
            placeholder={tx('placeholders.email')}
            id="smtp-user"
            type="email"
            autoComplete="email"
            className="h-9"
            {...form.register('user')}
          />
        </Field>
        <Field
          label={tx('settings.smtp.appPassword')}
          htmlFor="smtp-pass"
          error={errors.password?.message}
          hint={saved?.password.set ? tx('settings.smtp.passwordSaved') : tx('settings.smtp.passwordNew')}
        >
          <Input
            placeholder={tx('placeholders.smtpPassword')}
            id="smtp-pass"
            type="password"
            autoComplete="off"
            className="h-9"
            {...form.register('password')}
          />
        </Field>
        <Field label={tx('settings.smtp.fromName')} htmlFor="from-name" error={errors.fromName?.message}>
          <Input
            placeholder={tx('placeholders.personName')}
            id="from-name"
            autoComplete="name"
            className="h-9"
            {...form.register('fromName')}
          />
        </Field>
        <Field label={tx('settings.smtp.replyTo')} htmlFor="reply-to" optional error={errors.replyTo?.message}>
          <Input
            placeholder={tx('placeholders.email')}
            id="reply-to"
            type="email"
            className="h-9"
            {...form.register('replyTo')}
          />
        </Field>
      </div>

      <details className="rounded-lg border px-4 py-3" open={preset === 'custom'}>
        <summary className="cursor-pointer text-sm font-medium">{tx('settings.smtp.server')}</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)_7rem]">
          <Field label={tx('settings.smtp.host')} htmlFor="host" error={errors.host?.message}>
            <Input placeholder={tx('placeholders.smtpHost')} id="host" className="h-9" {...form.register('host')} />
          </Field>
          <Field label={tx('settings.smtp.port')} htmlFor="port" error={errors.port?.message}>
            <Input
              placeholder={tx('placeholders.smtpPort')}
              id="port"
              type="number"
              className="h-9"
              {...form.register('port', port)}
            />
          </Field>
          <Field
            label={tx('settings.smtp.imapHost')}
            htmlFor="imap-host"
            error={errors.imapHost?.message}
            hint={tx('settings.smtp.imapHint')}
          >
            <Input
              placeholder={tx('placeholders.imapHost')}
              id="imap-host"
              className="h-9"
              {...form.register('imapHost')}
            />
          </Field>
          <Field label={tx('settings.smtp.port')} htmlFor="imap-port" error={errors.imapPort?.message}>
            <Input
              placeholder={tx('placeholders.imapPort')}
              id="imap-port"
              type="number"
              className="h-9"
              {...form.register('imapPort', port)}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-4">
            <input type="checkbox" className="size-4 accent-primary" {...form.register('secure')} />
            {tx('settings.smtp.tls')}
          </label>
        </div>
      </details>

      <FormActions
        busy={save.isPending || test.isPending}
        label={submitLabel}
        busyLabel={tx('settings.smtp.checking')}
        error={checkFailed || Object.keys(fieldErrors(save.error)).length ? null : save.error}
        note={
          checkFailed ? (
            <div role="alert" className="flex flex-col gap-1 text-sm">
              <p className="font-medium text-destructive">{tx('settings.smtp.checkFailed')}</p>
              <p className="text-muted-foreground">
                {test.error instanceof Error ? test.error.message : ''} {tx('settings.smtp.checkHelp')}
              </p>
            </div>
          ) : null
        }
      >
        {checkFailed && onDone ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            {tx('settings.smtp.continueAnyway')}
          </Button>
        ) : null}
      </FormActions>
    </form>
  );
}

/** Waits for the saved settings, so the form starts from them. */
export function SmtpForm(props: FormProps) {
  const { data: settings } = useSettings();
  return settings ? <SmtpFormInner {...props} settings={settings} /> : <FormSkeleton />;
}
