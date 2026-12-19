'use client';

import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Workspace } from '@web/components/common/workspace';
import { Skeleton } from '@web/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@web/components/ui/tabs';
import { useProfile } from '@web/features/account/api';
import { AiForm } from '@web/features/settings/forms/ai-form';
import { ProfileForm } from '@web/features/settings/forms/profile-form';
import { ProvidersForm } from '@web/features/settings/forms/providers-form';
import { ResumeForm } from '@web/features/settings/forms/resume-form';
import { SendingForm } from '@web/features/settings/forms/sending-form';
import { SmtpForm } from '@web/features/settings/forms/smtp-form';
import { Suppressions } from '@web/features/settings/suppressions';

const SECTIONS = [
  { key: 'profile', label: 'Profile' },
  { key: 'resume', label: 'Resume' },
  { key: 'email', label: 'Email account' },
  { key: 'sending', label: 'Sending rules' },
  { key: 'ai', label: 'AI' },
  { key: 'keys', label: 'API keys' },
  { key: 'blocked', label: 'Do not email' },
] as const;

export function SettingsScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const section = SECTIONS.find(s => s.key === params.get('section'))?.key ?? 'profile';
  const { data: profile, isPending } = useProfile();

  return (
    <Workspace title="Settings">
      <Tabs
        value={section}
        onValueChange={v => router.replace(`${pathname}?section=${v}` as Route, { scroll: false })}
        className="gap-6"
      >
        <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b">
          {SECTIONS.map(s => (
            <TabsTrigger key={s.key} value={s.key} className="flex-none">
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div className="max-w-3xl">
          <TabsContent value="profile">
            {isPending ? (
              <Skeleton className="h-96" />
            ) : (
              <ProfileForm key={profile ? 'saved' : 'new'} profile={profile} />
            )}
          </TabsContent>
          <TabsContent value="resume">
            <ResumeForm />
          </TabsContent>
          <TabsContent value="email">
            <SmtpForm />
          </TabsContent>
          <TabsContent value="sending">
            <SendingForm />
          </TabsContent>
          <TabsContent value="ai">
            <AiForm />
          </TabsContent>
          <TabsContent value="keys">
            <ProvidersForm />
          </TabsContent>
          <TabsContent value="blocked">
            <Suppressions />
          </TabsContent>
        </div>
      </Tabs>
    </Workspace>
  );
}
