'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { loginSchema, signupSchema, type LoginInput, type PublicUser } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { authCall } from '@web/lib/api';
import { tx } from '@web/i18n';

/** Only same-site paths, so a crafted ?next= link cannot send people elsewhere. */
function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
}

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const params = useSearchParams();
  const form = useForm<LoginInput>({
    resolver: zodResolver(mode === 'login' ? loginSchema : signupSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async values => {
    try {
      await authCall<{ user: PublicUser }>(mode, values);
      // a full navigation, so every page starts with the new session
      router.replace(mode === 'signup' ? '/onboarding' : safeNext(params.get('next')));
      router.refresh();
    } catch (err) {
      form.setError('root', { message: err instanceof Error ? err.message : tx('errors.generic') });
    }
  });

  return (
    <form onSubmit={e => void onSubmit(e)} noValidate className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">
          {mode === 'login' ? tx('auth.logIn') : tx('auth.createTitle')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === 'login' ? tx('auth.welcomeBack') : tx('auth.setupTakes')}
        </p>
      </div>
      <Field label={tx('auth.email')} htmlFor="email" error={errors.email?.message}>
        <Input
          placeholder={tx('placeholders.email')}
          id="email"
          type="email"
          autoComplete="email"
          autoFocus
          {...form.register('email')}
        />
      </Field>
      <Field
        label={tx('auth.password')}
        htmlFor="password"
        error={errors.password?.message}
        hint={mode === 'signup' ? tx('auth.passwordHint') : undefined}
      >
        <Input
          placeholder={tx('placeholders.password')}
          id="password"
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          {...form.register('password')}
        />
      </Field>
      <ErrorNote error={errors.root ? new Error(errors.root.message) : null} />
      <Button type="submit" size="lg" disabled={isSubmitting}>
        {isSubmitting
          ? mode === 'login'
            ? tx('auth.loggingIn')
            : tx('auth.creating')
          : mode === 'login'
            ? tx('auth.logIn')
            : tx('auth.createAccount')}
      </Button>
      <p className="text-sm text-muted-foreground">
        {mode === 'login' ? (
          <>
            {tx('auth.newHere')}{' '}
            <Link className="font-medium text-foreground underline" href="/signup">
              {tx('auth.createLink')}
            </Link>
          </>
        ) : (
          <>
            {tx('auth.haveAccount')}{' '}
            <Link className="font-medium text-foreground underline" href="/login">
              {tx('auth.logIn')}
            </Link>
          </>
        )}
      </p>
    </form>
  );
}
