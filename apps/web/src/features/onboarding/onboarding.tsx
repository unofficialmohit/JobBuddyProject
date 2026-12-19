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

type StepKey = 'ai' | 'resume' | 'profile' | 'smtp' | 'sending' | 'keys';

const STEPS: { key: StepKey; title: string; intro: string; optional?: boolean }[] = [
  {
    key: 'ai',
    title: 'AI provider',
    intro: 'Optional. Bring a key from any of these providers, or skip and use templates.',
    optional: true,
  },
  { key: 'resume', title: 'Resume', intro: 'Your resume is attached to emails and fills in your details.' },
  { key: 'profile', title: 'Your details', intro: 'Jobs are scored against these. Skills matter most.' },
  { key: 'smtp', title: 'Email account', intro: 'Emails go out from your own mailbox, and replies are read from it.' },
  {
    key: 'sending',
    title: 'Sending rules',
    intro: 'How many emails go out, when, and when follow-ups are sent. The defaults suit a personal mailbox.',
  },
  {
    key: 'keys',
    title: 'More sources',
    intro: 'Optional. Keys for more job sources and email finders.',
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
      toast.error(`${missing.title} is still needed.`);
      setStep(missing.key);
      return;
    }
    router.replace('/dashboard');
  };

  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between border-b px-5 py-3 sm:px-8">
        <p className="text-lg font-semibold">JobBuddy</p>
        <Button variant="ghost" size="sm" onClick={() => void logout()}>
          Log out
        </Button>
      </header>

      <div className="mx-auto grid max-w-5xl gap-10 px-5 py-8 sm:px-8 md:grid-cols-[13rem_minmax(0,1fr)] md:py-12">
        <nav aria-label="Setup steps">
          <p className="mb-3 text-sm text-muted-foreground">
            Step {index + 2} of {STEPS.length + 1}
          </p>
          <ol className="flex gap-1 overflow-x-auto md:flex-col">
            <li className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm whitespace-nowrap text-muted-foreground">
              <Check className="size-4 text-state-replied" aria-hidden /> Account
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
                      <Check className="size-4 text-state-replied" aria-label="done" />
                    ) : (
                      <span aria-hidden className="size-4 rounded-full border-2 border-border" />
                    )}
                    {s.title}
                    {s.optional ? <span className="sr-only">(optional)</span> : null}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <main className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-[-0.02em]">{current.title}</h1>
          <p className="mt-1 mb-8 max-w-[60ch] text-muted-foreground">{current.intro}</p>

          {step === 'ai' ? <AiForm skippable submitLabel="Save and continue" onDone={next} /> : null}
          {step === 'resume' ? (
            <ResumeForm
              submitLabel="Upload and continue"
              onDone={data => {
                setParsed(data);
                next();
              }}
            />
          ) : null}
          {step === 'profile' ? (
            <ProfileForm profile={profile} resume={parsed} submitLabel="Save and continue" onDone={next} />
          ) : null}
          {step === 'smtp' ? <SmtpForm submitLabel="Save and check" onDone={next} /> : null}
          {step === 'sending' ? <SendingForm submitLabel="Save and continue" onDone={next} /> : null}
          {step === 'keys' ? (
            <ProvidersForm skippable submitLabel="Save and finish" onDone={() => void finish()} />
          ) : null}
        </main>
      </div>
    </div>
  );
}
