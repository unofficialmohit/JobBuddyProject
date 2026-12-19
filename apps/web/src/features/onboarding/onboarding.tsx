'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';
import { cn } from 'cn';
import type { OnboardingStatus, ResumeData } from '@jobbuddy/shared';
import { Button } from '@web/components/ui/button';
import { Skeleton } from '@web/components/ui/skeleton';
import { logout, useMe, useProfile } from '@web/features/account/api';
import { AiForm } from '@web/features/settings/forms/ai-form';
import { ProfileForm } from '@web/features/settings/forms/profile-form';
import { ProvidersForm } from '@web/features/settings/forms/providers-form';
import { ResumeForm } from '@web/features/settings/forms/resume-form';
import { SendingForm } from '@web/features/settings/forms/sending-form';
import { SmtpForm } from '@web/features/settings/forms/smtp-form';
import { qk } from '@web/lib/query-keys';
import { tx } from '@web/i18n';
import { Brand } from '@web/components/common/brand';

type StepKey = 'ai' | 'resume' | 'profile' | 'smtp' | 'sending' | 'keys';

const STEPS: { key: StepKey; titleKey: string; introKey: string; optional?: boolean }[] = [
  {
    key: 'ai',
    titleKey: 'setup.steps.ai.title',
    introKey: 'setup.steps.ai.intro',
    optional: true,
  },
  { key: 'resume', titleKey: 'setup.steps.resume.title', introKey: 'setup.steps.resume.intro' },
  { key: 'profile', titleKey: 'setup.steps.profile.title', introKey: 'setup.steps.profile.intro' },
  { key: 'smtp', titleKey: 'setup.steps.smtp.title', introKey: 'setup.steps.smtp.intro' },
  {
    key: 'sending',
    titleKey: 'setup.steps.sending.title',
    introKey: 'setup.steps.sending.intro',
  },
  {
    key: 'keys',
    titleKey: 'setup.steps.keys.title',
    introKey: 'setup.steps.keys.intro',
    optional: true,
  },
];

const done = (key: StepKey, s: OnboardingStatus) => (key === 'keys' ? s.complete : s[key]);

export function Onboarding() {
  const router = useRouter();
  const client = useQueryClient();
  const { data: me } = useMe();
  const { data: profile, isPending: profilePending } = useProfile();
  const [chosen, setStep] = useState<StepKey | null>(null);
  const [parsed, setParsed] = useState<ResumeData | null>(null);

  // start at the first step that is not done yet, and keep it: a step finishing in the background
  // (the resume upload marks "resume" done before parsing ends) must not move the page on its own
  const firstOpen = me ? (STEPS.find(s => !done(s.key, me.onboarding))?.key ?? 'keys') : null;
  if (chosen === null && firstOpen) setStep(firstOpen);
  const step = chosen ?? firstOpen;

  if (!me || !step || profilePending) {
    return (
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-12" aria-busy>
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  const index = STEPS.findIndex(s => s.key === step);
  const current = STEPS[index]!;
  const next = () => {
    const following = STEPS[index + 1];
    if (following) setStep(following.key);
  };
  const finish = async () => {
    await client.invalidateQueries({ queryKey: qk.me });
    const status = client.getQueryData<{ onboarding: OnboardingStatus }>(qk.me)?.onboarding;
    const missing = status && STEPS.find(s => !s.optional && !done(s.key, status));
    if (missing) {
      toast.error(tx('setup.stillNeeded', { step: tx(missing.titleKey) }));
      setStep(missing.key);
      return;
    }
    router.replace('/dashboard');
  };

  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between border-b px-5 py-3 sm:px-8">
        <Brand />
        <Button variant="ghost" size="sm" onClick={() => void logout()}>
          {tx('nav.logOut')}
        </Button>
      </header>

      <div className="mx-auto grid max-w-5xl gap-10 px-5 py-8 sm:px-8 md:grid-cols-[13rem_minmax(0,1fr)] md:py-12">
        <nav aria-label={tx('setup.stepsLabel')}>
          <p className="mb-3 text-sm text-muted-foreground">
            {tx('setup.stepOf', { n: index + 2, total: STEPS.length + 1 })}
          </p>
          <ol className="flex gap-1 overflow-x-auto md:flex-col">
            <li className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm whitespace-nowrap text-muted-foreground">
              <Check className="size-4 text-state-replied" aria-hidden /> {tx('setup.account')}
            </li>
            {STEPS.map(s => {
              const isDone = done(s.key, me.onboarding);
              const isCurrent = s.key === step;
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    onClick={() => setStep(s.key)}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm whitespace-nowrap hover:bg-muted',
                      isCurrent ? 'bg-accent font-medium text-accent-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {isDone ? (
                      <Check className="size-4 text-state-replied" aria-label={tx('setup.done')} />
                    ) : (
                      <span aria-hidden className="size-4 rounded-full border-2 border-border" />
                    )}
                    {tx(s.titleKey)}
                    {s.optional ? <span className="sr-only">{tx('setup.optional')}</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <main className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{tx(current.titleKey)}</h1>
          <p className="mt-1 mb-8 max-w-[60ch] text-muted-foreground">{tx(current.introKey)}</p>

          {step === 'ai' ? <AiForm skippable submitLabel={tx('setup.saveContinue')} onDone={next} /> : null}
          {step === 'resume' ? (
            <ResumeForm
              submitLabel={tx('setup.uploadContinue')}
              onDone={data => {
                setParsed(data);
                next();
              }}
            />
          ) : null}
          {step === 'profile' ? (
            <ProfileForm profile={profile} resume={parsed} submitLabel={tx('setup.saveContinue')} onDone={next} />
          ) : null}
          {step === 'smtp' ? <SmtpForm submitLabel={tx('settings.smtp.saveCheck')} onDone={next} /> : null}
          {step === 'sending' ? <SendingForm submitLabel={tx('setup.saveContinue')} onDone={next} /> : null}
          {step === 'keys' ? (
            <ProvidersForm skippable submitLabel={tx('setup.saveFinish')} onDone={() => void finish()} />
          ) : null}
        </main>
      </div>
    </div>
  );
}
