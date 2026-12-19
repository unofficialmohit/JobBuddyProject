'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useState } from 'react';
import { useForm, useWatch, type FieldPath } from 'react-hook-form';
import { toast } from 'sonner';
import {
  SMTP_PRESETS,
  smtpSettingsSchema,
  type SmtpPreset,
  type SmtpSettingsInput,
  type SettingsView,
} from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { useSaveSmtp, useSettings, useTestSmtp } from '@web/features/account/api';
import { FormActions, FormSkeleton, type FormProps } from '@web/features/settings/forms/form-actions';
import { fieldErrors } from '@web/lib/api';

const PRESET_LABEL: Record<SmtpPreset, string> = {
  gmail: 'Gmail or Google Workspace',
  outlook: 'Outlook or Microsoft 365',
  zoho: 'Zoho Mail',
  custom: 'Another provider',
};

const HELP: Partial<Record<SmtpPreset, React.ReactNode>> = {
  gmail: (
    <>
      Gmail needs 2-Step Verification on, then an App Password from{' '}
      <a className="underline" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">
        Google Account → App passwords
      </a>
      . Your normal password will not work.
    </>
  ),
  outlook: 'Use an app password if your account has two-step verification on.',
  zoho: 'Create an application-specific password in Zoho Mail settings.',
};

const port = { valueAsNumber: true } as const;

function SmtpFormInner({ onDone, submitLabel = 'Save and check', settings }: FormProps & { settings: SettingsView }) {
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
      form.setError('password', { message: 'Enter the App Password' });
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
              toast.success('Email account saved. Login works.');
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
      <Field label="Email provider" htmlFor="preset" hint={HELP[preset]}>
        <NativeSelect id="preset" value={preset} onChange={e => choosePreset(e.target.value as SmtpPreset)}>
          {(Object.keys(PRESET_LABEL) as SmtpPreset[]).map(p => (
            <option key={p} value={p}>
              {PRESET_LABEL[p]}
            </option>
          ))}
        </NativeSelect>
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Email address" htmlFor="smtp-user" error={errors.user?.message}>
          <Input id="smtp-user" type="email" autoComplete="email" className="h-9" {...form.register('user')} />
        </Field>
        <Field
          label="App Password"
          htmlFor="smtp-pass"
          error={errors.password?.message}
          hint={saved?.password.set ? 'Saved. Leave empty to keep it.' : 'Stored encrypted, never shown again.'}
        >
          <Input id="smtp-pass" type="password" autoComplete="off" className="h-9" {...form.register('password')} />
        </Field>
        <Field label="Name people see" htmlFor="from-name" error={errors.fromName?.message}>
          <Input id="from-name" autoComplete="name" className="h-9" {...form.register('fromName')} />
        </Field>
        <Field label="Reply-to" htmlFor="reply-to" optional error={errors.replyTo?.message}>
          <Input id="reply-to" type="email" className="h-9" {...form.register('replyTo')} />
        </Field>
      </div>

      <details className="rounded-lg border px-4 py-3" open={preset === 'custom'}>
        <summary className="cursor-pointer text-sm font-medium">Server settings</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)_7rem]">
          <Field label="SMTP host" htmlFor="host" error={errors.host?.message}>
            <Input id="host" className="h-9" {...form.register('host')} />
          </Field>
          <Field label="Port" htmlFor="port" error={errors.port?.message}>
            <Input id="port" type="number" className="h-9" {...form.register('port', port)} />
          </Field>
          <Field
            label="IMAP host"
            htmlFor="imap-host"
            error={errors.imapHost?.message}
            hint="Reads replies and bounces."
          >
            <Input id="imap-host" className="h-9" {...form.register('imapHost')} />
          </Field>
          <Field label="Port" htmlFor="imap-port" error={errors.imapPort?.message}>
            <Input id="imap-port" type="number" className="h-9" {...form.register('imapPort', port)} />
          </Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-4">
            <input type="checkbox" className="size-4 accent-primary" {...form.register('secure')} />
            Use TLS from the start (port 465). Leave off for STARTTLS on port 587.
          </label>
        </div>
      </details>

      {checkFailed ? (
        <div role="alert" className="flex flex-col gap-1 text-sm">
          <p className="font-medium text-destructive">Saved, but the login did not work.</p>
          <p className="text-muted-foreground">
            {test.error instanceof Error ? test.error.message : ''} Check the address and App Password, then try again.
          </p>
        </div>
      ) : (
        <ErrorNote error={Object.keys(fieldErrors(save.error)).length ? null : save.error} />
      )}

      <FormActions busy={save.isPending || test.isPending} label={submitLabel} busyLabel="Checking…">
        {checkFailed && onDone ? (
          <Button type="button" variant="ghost" onClick={onDone}>
            Continue anyway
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
