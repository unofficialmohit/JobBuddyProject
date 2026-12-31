import { Suspense } from 'react';
import { AuthForm } from '@web/features/account/auth-form';
import { pageTitle } from '@web/i18n/request';

export const generateMetadata = pageTitle('createAccount');

export default function Page() {
  return (
    <Suspense>
      <AuthForm mode="signup" />
    </Suspense>
  );
}
