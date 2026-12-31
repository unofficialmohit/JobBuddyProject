'use client';

import { Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { MAX_FOLLOW_UPS, type CampaignView } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { FormFooter } from '@web/components/common/form-footer';
import { Field } from '@web/components/common/field';
import { NativeSelect } from '@web/components/common/native-select';
import { Button } from '@web/components/ui/button';
import { DialogFooter } from '@web/components/ui/dialog';
import { Input } from '@web/components/ui/input';
import { Switch } from '@web/components/ui/switch';
import { useSettings } from '@web/features/account/api';
import { useResumes } from '@web/features/resumes/api';
import { useSaveCampaign, useTemplates } from '@web/features/outreach/api';
import { fieldErrors } from '@web/lib/api';
import { tx } from '@web/i18n';

export function CampaignForm({ campaign, onSaved }: { campaign?: CampaignView; onSaved?: (c: CampaignView) => void }) {
  const { data: templates } = useTemplates();
  const { data: settings } = useSettings();
  const { data: resumes } = useResumes();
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
  // '' means no pick of its own: the campaign follows the default resume
  const [resumeId, setResumeId] = useState(campaign?.resumeId ?? '');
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
      resumeId: attachResume && resumeId && resumes?.some(r => r.id === resumeId) ? resumeId : null,
      useAi,
    };
    save.mutate(campaign ? { id: campaign.id, input } : { input }, { onSuccess: c => onSaved?.(c) });
  };

  const error = Object.keys(errors).length ? null : save.error;
  const submitButton = (
    <Button type="submit" disabled={save.isPending || !name.trim() || !firstTemplate}>
      {save.isPending ? tx('outreach.form.saving') : campaign ? tx('outreach.form.save') : tx('outreach.form.create')}
    </Button>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <Field
        label={tx('outreach.form.name')}
        htmlFor="campaign-name"
        error={errors.name}
        hint={tx('outreach.form.nameHint')}
      >
        <Input
          placeholder={tx('placeholders.campaignName')}
          id="campaign-name"
          className="h-9"
          value={name}
          onChange={e => setName(e.target.value)}
        />
      </Field>
      <Field label={tx('outreach.firstEmail')} htmlFor="campaign-template" error={errors.templateId}>
        <NativeSelect id="campaign-template" value={firstTemplate} onChange={e => setTemplateId(e.target.value)}>
          {initials.map(t => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field
        label={tx('outreach.form.followUps')}
        error={errors.followUpTemplateIds}
        hint={
          followUpIds.length > gaps ? (
            <>
              {gaps === 1 ? tx('outreach.form.tooManyOne', { gaps }) : tx('outreach.form.tooManyMany', { gaps })}{' '}
              <Link className="underline" href="/settings?section=sending">
                {tx('outreach.form.changeRules')}
              </Link>
            </>
          ) : (
            tx('outreach.form.followUpsHint')
          )
        }
      >
        <ol className="flex flex-col gap-2">
          {followUpIds.map((id, i) => (
            <li key={i} className="flex items-center gap-2">
              <span className="w-24 flex-none text-sm">{tx('outreach.followUpN', { n: i + 1 })}</span>
              <NativeSelect
                aria-label={tx('outreach.form.followUpTemplate', { n: i + 1 })}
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
                aria-label={tx('outreach.form.removeFollowUp', { n: i + 1 })}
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
            <Plus /> {tx('outreach.form.addFollowUp')}
          </Button>
        ) : null}
      </Field>
      <label className="flex items-start gap-3">
        <Switch checked={attachResume} onCheckedChange={setAttachResume} className="mt-0.5" />
        <span>
          <span className="block text-sm font-medium">{tx('outreach.form.attach')}</span>
          <span className="block text-sm text-muted-foreground">{tx('outreach.form.attachHint')}</span>
        </span>
      </label>
      {attachResume ? (
        <Field
          label={tx('resumes.pickerLabel')}
          htmlFor="campaign-resume"
          error={errors.resumeId}
          hint={
            resumes?.length ? (
              tx('resumes.pickerHint')
            ) : (
              <>
                {tx('resumes.pickerNone')}{' '}
                <Link className="underline" href="/settings?section=resume">
                  {tx('resumes.pickerManage')}
                </Link>
              </>
            )
          }
        >
          {resumes?.length ? (
            <NativeSelect
              id="campaign-resume"
              value={resumeId || resumes.find(r => r.isDefault)?.id || ''}
              onChange={e => setResumeId(e.target.value)}
            >
              {resumes.map(r => (
                <option key={r.id} value={r.id}>
                  {r.isDefault ? tx('resumes.pickerDefault', { name: r.name }) : r.name}
                </option>
              ))}
            </NativeSelect>
          ) : null}
        </Field>
      ) : null}
      <label className="flex items-start gap-3">
        <Switch checked={useAi && aiOn} onCheckedChange={setUseAi} disabled={!aiOn} className="mt-0.5" />
        <span>
          <span className="block text-sm font-medium">{tx('outreach.form.useAi')}</span>
          <span className="block text-sm text-muted-foreground">
            {aiOn ? tx('outreach.form.aiOn') : tx('outreach.form.aiOff')}
          </span>
        </span>
      </label>
      {campaign ? (
        <FormFooter error={error}>{submitButton}</FormFooter>
      ) : (
        // a new one is made in a dialog
        <DialogFooter>
          <ErrorNote error={error} />
          {submitButton}
        </DialogFooter>
      )}
    </form>
  );
}
