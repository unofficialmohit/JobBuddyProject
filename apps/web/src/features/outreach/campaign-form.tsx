'use client';

import { Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { MAX_FOLLOW_UPS, type CampaignView } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import { Input } from '@web/components/ui/input';
import { Switch } from '@web/components/ui/switch';
import { useSettings } from '@web/features/account/api';
import { useSaveCampaign, useTemplates } from '@web/features/outreach/api';
import { fieldErrors } from '@web/lib/api';

export function CampaignForm({ campaign, onSaved }: { campaign?: CampaignView; onSaved?: (c: CampaignView) => void }) {
  const { data: templates } = useTemplates();
  const { data: settings } = useSettings();
  const save = useSaveCampaign();
  const initials = templates?.filter(t => t.kind === 'initial') ?? [];
  const followUps = templates?.filter(t => t.kind === 'follow_up') ?? [];
  const aiOn = !!settings?.ai.enabled;
  const gaps = settings?.sending.followUps.length ?? 0;

  const [name, setName] = useState(campaign?.name ?? '');
  const [templateId, setTemplateId] = useState(campaign?.templateId ?? '');
  // a new campaign starts with one follow-up per gap in the sending rules, until the list is edited
  const [editedFollowUps, setFollowUpIds] = useState<string[] | null>(campaign?.followUpTemplateIds ?? null);
  const followUpIds =
    editedFollowUps ??
    (followUps.length
      ? Array.from(
          { length: Math.min(gaps, MAX_FOLLOW_UPS) },
          (_, i) => followUps[Math.min(i, followUps.length - 1)]!.id,
        )
      : []);
  const editFollowUps = (change: (ids: string[]) => string[]) => setFollowUpIds(change(followUpIds));
  const [attachResume, setAttachResume] = useState(campaign?.attachResume ?? true);
  const [useAi, setUseAi] = useState(campaign?.useAi ?? aiOn);
  const errors = fieldErrors(save.error);
  const firstTemplate = templateId || initials[0]?.id || '';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const input = {
      name: name.trim(),
      templateId: firstTemplate,
      followUpTemplateIds: followUpIds,
      attachResume,
      useAi,
    };
    save.mutate(campaign ? { id: campaign.id, input } : { input }, { onSuccess: c => onSaved?.(c) });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <Field label="Name" htmlFor="campaign-name" error={errors.name} hint="For you only, e.g. “React Native, India”.">
        <Input id="campaign-name" className="h-9" value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label="First email" htmlFor="campaign-template" error={errors.templateId}>
        <NativeSelect id="campaign-template" value={firstTemplate} onChange={e => setTemplateId(e.target.value)}>
          {initials.map(t => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field
        label="Follow-ups"
        error={errors.followUpTemplateIds}
        hint={
          followUpIds.length > gaps ? (
            <>
              Your sending rules have {gaps} follow-up {gaps === 1 ? 'gap' : 'gaps'}, so only the first {gaps} will be
              sent.{' '}
              <Link className="underline" href="/settings?section=sending">
                Change the sending rules
              </Link>
            </>
          ) : (
            'Sent in the same thread when there is no reply, after the gaps in your sending rules.'
          )
        }
      >
        <ol className="flex flex-col gap-2">
          {followUpIds.map((id, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-24 flex-none text-sm">Follow-up {i + 1}</span>
              <NativeSelect
                aria-label={`Follow-up ${i + 1} template`}
                className="flex-1"
                value={id}
                onChange={e => editFollowUps(ids => ids.map((x, j) => (j === i ? e.target.value : x)))}
              >
                {followUps.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </NativeSelect>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove follow-up ${i + 1}`}
                onClick={() => editFollowUps(ids => ids.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            </li>
          ))}
        </ol>
        {followUpIds.length < MAX_FOLLOW_UPS && followUps.length ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => editFollowUps(ids => [...ids, followUps[Math.min(ids.length, followUps.length - 1)]!.id])}
          >
            <Plus /> Add a follow-up
          </Button>
        ) : null}
      </Field>
      <label className="flex items-start gap-3">
        <Switch checked={attachResume} onCheckedChange={setAttachResume} className="mt-0.5" />
        <span>
          <span className="block text-sm font-medium">Attach my resume</span>
          <span className="block text-sm text-muted-foreground">To the first email only.</span>
        </span>
      </label>
      <label className="flex items-start gap-3">
        <Switch checked={useAi && aiOn} onCheckedChange={setUseAi} disabled={!aiOn} className="mt-0.5" />
        <span>
          <span className="block text-sm font-medium">Write each opener with AI</span>
          <span className="block text-sm text-muted-foreground">
            {aiOn
              ? 'One or two sentences per job: one way you match the role and one proof point from your resume.'
              : 'Turn on an AI provider in Settings to use this. Without it, openers come from your skills and the match.'}
          </span>
        </span>
      </label>
      <ErrorNote error={Object.keys(errors).length ? null : save.error} />
      <div className="flex justify-end border-t pt-4">
        <Button type="submit" disabled={save.isPending || !name.trim() || !firstTemplate}>
          {save.isPending ? 'Saving…' : campaign ? 'Save campaign' : 'Create campaign'}
        </Button>
      </div>
    </form>
  );
}
