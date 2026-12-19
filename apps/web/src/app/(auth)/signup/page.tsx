import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthForm } from '@web/features/account/auth-form';
import { tx } from '@web/i18n';

export const generateMetadata = (): Metadata => ({ title: tx('meta.createAccount') });

export default function Page() {
  return (
    <Suspense>
      <AuthForm mode="signup" />
    </Suspense>
  );
}
