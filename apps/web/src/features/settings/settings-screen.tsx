'use client';

import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Workspace } from '@web/components/common/workspace';
import { Skeleton } from '@web/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@web/components/ui/tabs';
import { useProfile } from '@web/features/account/api';
import { AiForm } from '@web/features/settings/forms/ai-form';
import { PasswordForm } from '@web/features/settings/forms/password-form';
import { ProfileForm } from '@web/features/settings/forms/profile-form';
import { ProvidersForm } from '@web/features/settings/forms/providers-form';
import { ResumesManager } from '@web/features/resumes/resumes-manager';
import { SendingForm } from '@web/features/settings/forms/sending-form';
import { SmtpForm } from '@web/features/settings/forms/smtp-form';
import { AppearanceButtons } from '@web/features/appearance/appearance-buttons';
import { ThemeSection } from '@web/features/appearance/theme-section';
import { BlockedCompanies } from '@web/features/settings/blocked-companies';
import { EmailFinders } from '@web/features/settings/email-finders';
import { JobListSettings } from '@web/features/settings/job-list';
import { JobSources } from '@web/features/settings/job-sources';
import { Suppressions } from '@web/features/settings/suppressions';
import { SystemSection } from '@web/features/settings/system/system-section';
import { tx } from '@web/i18n';

const SECTIONS = [
  { key: 'profile', labelKey: 'settings.sections.profile' },
  { key: 'password', labelKey: 'changePassword.tab' },
  { key: 'theme', labelKey: 'settings.appearance.theme' },
  { key: 'resume', labelKey: 'settings.sections.resume' },
  { key: 'email', labelKey: 'settings.sections.email' },
  { key: 'sending', labelKey: 'settings.sections.sending' },
  { key: 'ai', labelKey: 'settings.sections.ai' },
  { key: 'sources', labelKey: 'settings.sections.sources' },
  { key: 'finders', labelKey: 'finders.title' },
  { key: 'keys', labelKey: 'settings.sections.keys' },
  { key: 'companies', labelKey: 'companies.title' },
  { key: 'blocked', labelKey: 'settings.sections.blocked' },
] as const;

export function SettingsScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const section = SECTIONS.find(s => s.key === params.get('section'))?.key ?? 'profile';
  const { data: profile, isPending } = useProfile();

  return (
    <Workspace title={tx('settings.title')} tools={<AppearanceButtons />}>
      <div className="flex flex-col gap-10">
        <Tabs
          value={section}
          onValueChange={v => router.replace(`${pathname}?section=${v}` as Route, { scroll: false })}
          className="gap-6"
        >
          <TabsList variant="line" className="w-full justify-start overflow-x-auto border-b">
            {SECTIONS.map(s => (
              <TabsTrigger key={s.key} value={s.key} className="flex-none">
                {tx(s.labelKey)}
              </TabsTrigger>
            ))}
          </TabsList>
          <div className="max-w-3xl">
            <TabsContent value="profile">
              <JobListSettings />
              {isPending ? (
                <Skeleton className="h-96" />
              ) : (
                <ProfileForm key={profile ? 'saved' : 'new'} profile={profile} />
              )}
            </TabsContent>
            <TabsContent value="password">
              <PasswordForm />
            </TabsContent>
            <TabsContent value="theme">
              <ThemeSection />
            </TabsContent>
            <TabsContent value="resume">
              <ResumesManager />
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
            <TabsContent value="sources">
              <JobSources />
            </TabsContent>
            <TabsContent value="finders">
              <EmailFinders />
            </TabsContent>
            <TabsContent value="keys">
              <ProvidersForm />
            </TabsContent>
            <TabsContent value="companies">
              <BlockedCompanies />
            </TabsContent>
            <TabsContent value="blocked">
              <Suppressions />
            </TabsContent>
          </div>
        </Tabs>
        <SystemSection />
      </div>
    </Workspace>
  );
}
