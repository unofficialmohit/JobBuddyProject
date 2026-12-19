'use client';

import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { changePasswordSchema, type ChangePasswordInput } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { FormActions } from '@web/features/settings/forms/form-actions';
import { api, fieldErrors } from '@web/lib/api';
import { tx } from '@web/i18n';

type FormValues = ChangePasswordInput & { confirm: string };

/** The proxy swaps the session cookies for the fresh pair the API returns, so this device stays signed in. */
const useChangePassword = () =>
  useMutation({
    mutationFn: (body: ChangePasswordInput) => api<void>('/account/password', { method: 'POST', body }),
  });

function PasswordField({
  id,
  label,
  error,
  autoComplete,
  placeholder,
  register,
}: {
  id: string;
  label: string;
  placeholder: string;
  error?: string;
  autoComplete: string;
  register: React.ComponentProps<'input'>;
}) {
  const [shown, setShown] = useState(false);
  return (
    <Field label={label} htmlFor={id} error={error}>
      <div className="flex items-center gap-2">
        <Input
          id={id}
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          {...register}
        />
        <Button type="button" variant="ghost" size="sm" onClick={() => setShown(v => !v)} aria-pressed={shown}>
          {shown ? tx('changePassword.hide') : tx('changePassword.show')}
        </Button>
      </div>
    </Field>
  );
}

export function PasswordForm() {
  const change = useChangePassword();
  const form = useForm<FormValues>({
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(values => {
    const checked = changePasswordSchema.safeParse({
      currentPassword: values.currentPassword,
      newPassword: values.newPassword,
    });
    if (!checked.success) {
      for (const issue of checked.error.issues) {
        form.setError(issue.path[0] === 'currentPassword' ? 'currentPassword' : 'newPassword', {
          message: issue.message,
        });
      }
      return;
    }
    if (values.newPassword !== values.confirm) {
      form.setError('confirm', { message: tx('changePassword.mismatch') });
      return;
    }
    change.mutate(checked.data, {
      onSuccess: () => {
        toast.success(tx('changePassword.done'));
        form.reset();
      },
      onError: err => {
        const fields = fieldErrors(err);
        if (fields.currentPassword) form.setError('currentPassword', { message: fields.currentPassword });
        if (fields.newPassword) form.setError('newPassword', { message: fields.newPassword });
      },
    });
  });

  const fieldFailed = Object.keys(fieldErrors(change.error)).length > 0;

  return (
    <form onSubmit={e => void onSubmit(e)} className="flex flex-col gap-5" noValidate>
      <div>
        <h2 className="text-lg font-semibold">{tx('changePassword.title')}</h2>
        <p className="text-sm text-muted-foreground">{tx('changePassword.intro')}</p>
      </div>
      <PasswordField
        id="current-password"
        label={tx('changePassword.current')}
        placeholder={tx('placeholders.password')}
        autoComplete="current-password"
        error={errors.currentPassword?.message}
        register={form.register('currentPassword')}
      />
      <PasswordField
        id="new-password"
        label={tx('changePassword.new')}
        placeholder={tx('placeholders.newPassword')}
        autoComplete="new-password"
        error={errors.newPassword?.message}
        register={form.register('newPassword')}
      />
      <PasswordField
        id="confirm-password"
        label={tx('changePassword.confirm')}
        placeholder={tx('placeholders.confirmPassword')}
        autoComplete="new-password"
        error={errors.confirm?.message}
        register={form.register('confirm')}
      />
      <ErrorNote error={fieldFailed ? null : change.error} />
      <FormActions
        busy={change.isPending}
        label={tx('changePassword.submit')}
        busyLabel={tx('changePassword.saving')}
      />
    </form>
  );
}
