'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { contactInputSchema } from '@jobbuddy/shared';
import { ErrorNote } from '@web/components/common/empty-state';
import { Field } from '@web/components/common/field';
import { Button } from '@web/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@web/components/ui/dialog';
import { Input } from '@web/components/ui/input';
import { useAddContact } from '@web/features/contacts/api';
import { useJobContacts } from '@web/features/jobs/api';
import { confidenceLabel } from '@web/features/jobs/job-contacts';
import { useCampaigns, useDraft, useJobCampaigns } from '@web/features/outreach/api';
import { CampaignForm } from '@web/features/outreach/campaign-form';
import { tx } from '@web/i18n';

type Step = 'campaign' | 'recipient' | 'confirm';
const STEPS: Step[] = ['campaign', 'recipient', 'confirm'];
const NEW_EMAIL = 'new';

function Choice({
  name,
  value,
  checked,
  onChange,
  children,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border bg-card px-4 py-3 has-[:checked]:border-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="mt-1 accent-primary"
      />
      <span className="min-w-0 flex-1 text-sm">{children}</span>
    </label>
  );
}

/**
 * Put one job into a campaign in three steps: pick the campaign (or create the first one), pick who receives the
 * email (a found contact or a typed address), then confirm. The result is a draft; nothing is sent from here.
 */
export function AddToCampaignDialog({
  jobId,
  company,
  open,
  onOpenChange,
}: {
  jobId: string;
  company: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: campaigns, isPending } = useCampaigns();
  const { data: contacts } = useJobContacts(jobId);
  const { data: joined } = useJobCampaigns(jobId);
  const draft = useDraft();
  const addContact = useAddContact();
  const [step, setStep] = useState<Step>('campaign');
  const [campaignId, setCampaignId] = useState('');
  const [contactId, setContactId] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [typedError, setTypedError] = useState('');

  const inIds = new Set(joined?.map(j => j.campaignId));
  const active = campaigns?.filter(c => c.status === 'active' && !inIds.has(c.id)) ?? [];
  const campaign = active.find(c => c.id === (campaignId || active[0]?.id));
  const found = contacts ?? [];
  const chosenContact = contactId || found[0]?.id || NEW_EMAIL;
  const typing = chosenContact === NEW_EMAIL;
  const recipient = typing ? email.trim() : (found.find(c => c.id === chosenContact)?.email ?? '');
  const skipped = draft.data && !draft.data.created.length ? draft.data.skipped[0]?.reason : undefined;
  const busy = draft.isPending || addContact.isPending;

  const close = (next: boolean) => {
    if (!next) {
      draft.reset();
      addContact.reset();
      setStep('campaign');
      setTypedError('');
    }
    onOpenChange(next);
  };

  const go = (to: Step) => {
    draft.reset();
    addContact.reset();
    setTypedError('');
    setStep(to);
  };

  const submit = async () => {
    if (!campaign) return;
    let id = chosenContact;
    if (typing) {
      const checked = contactInputSchema.safeParse({ email: email.trim(), name: name.trim() || undefined, company });
      if (!checked.success) {
        setTypedError(checked.error.issues[0]?.message ?? '');
        return;
      }
      try {
        id = (await addContact.mutateAsync(checked.data)).id;
      } catch {
        return;
      }
      // keep the saved contact selected so a retry does not add the address twice
      setContactId(id);
    }
    draft.mutate(
      { campaignId: campaign.id, request: { items: [{ jobId, contactId: id }] } },
      {
        onSuccess: r => {
          if (!r.created.length) return;
          toast.success(tx('outreach.addToCampaign.toast', { name: campaign.name }));
          const note = r.warnings.map(w => w.reason).join(' ');
          if (note) toast.warning(note);
          close(false);
        },
      },
    );
  };

  const index = STEPS.indexOf(step);

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{tx('outreach.addToCampaign.title')}</DialogTitle>
          <DialogDescription>
            {tx('outreach.addToCampaign.step', { n: index + 1 })} ·{' '}
            {step === 'campaign'
              ? tx('outreach.addToCampaign.pickHelp')
              : step === 'recipient'
                ? tx('outreach.addToCampaign.recipientHelp')
                : tx('outreach.addToCampaign.confirmHelp')}
          </DialogDescription>
        </DialogHeader>

        {step === 'campaign' ? (
          isPending ? null : active.length ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">{tx('outreach.addToCampaign.campaignLegend')}</legend>
              {active.map(c => (
                <Choice
                  key={c.id}
                  name="add-campaign"
                  value={c.id}
                  checked={c.id === campaign?.id}
                  onChange={setCampaignId}
                >
                  <span className="font-medium">{c.name}</span>
                </Choice>
              ))}
            </fieldset>
          ) : campaigns?.some(c => c.status === 'active') ? (
            <p className="text-sm">{tx('direct.campaigns.inAll')}</p>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="text-sm">{tx('outreach.addToCampaign.createFirst')}</p>
              <CampaignForm
                onSaved={c => {
                  setCampaignId(c.id);
                  setStep('recipient');
                }}
              />
            </div>
          )
        ) : null}

        {step === 'recipient' ? (
          <div className="flex flex-col gap-3">
            <fieldset className="flex flex-col gap-2">
              <legend className="sr-only">{tx('outreach.addToCampaign.recipientLegend')}</legend>
              {found.map(c => (
                <Choice
                  key={c.id}
                  name="add-recipient"
                  value={c.id}
                  checked={c.id === chosenContact}
                  onChange={setContactId}
                >
                  <span className="block truncate font-medium">{c.email}</span>
                  <span className="block truncate text-muted-foreground">
                    {[c.name, c.role, confidenceLabel(c.confidence)].filter(Boolean).join(' · ')}
                  </span>
                </Choice>
              ))}
              <Choice name="add-recipient" value={NEW_EMAIL} checked={typing} onChange={setContactId}>
                <span className="font-medium">{tx('outreach.addToCampaign.enterEmail')}</span>
                {found.length ? null : (
                  <span className="block text-muted-foreground">{tx('outreach.addToCampaign.noContacts')}</span>
                )}
              </Choice>
            </fieldset>
            {typing ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={tx('jobs.contacts.email')} htmlFor="add-email">
                  <Input
                    id="add-email"
                    type="email"
                    autoComplete="off"
                    autoFocus
                    placeholder={tx('placeholders.email')}
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </Field>
                <Field label={tx('jobs.contacts.name')} htmlFor="add-name" optional>
                  <Input
                    placeholder={tx('placeholders.personName')}
                    id="add-name"
                    value={name}
                    onChange={e => setName(e.target.value)}
                  />
                </Field>
              </div>
            ) : null}
          </div>
        ) : null}

        {step === 'confirm' ? (
          <dl className="divide-y rounded-lg border bg-card text-sm">
            <div className="flex items-baseline justify-between gap-4 px-4 py-2.5">
              <dt className="text-muted-foreground">{tx('outreach.campaignLabel')}</dt>
              <dd className="truncate font-medium">{campaign?.name}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 px-4 py-2.5">
              <dt className="text-muted-foreground">{tx('outreach.addToCampaign.to')}</dt>
              <dd className="truncate font-medium">{recipient}</dd>
            </div>
          </dl>
        ) : null}

        {skipped ? (
          <p role="alert" className="text-sm text-destructive">
            {tx('outreach.addToCampaign.skipped')} {skipped}
          </p>
        ) : null}
        {typedError ? (
          <p role="alert" className="text-sm text-destructive">
            {typedError}
          </p>
        ) : null}

        <DialogFooter>
          <ErrorNote error={draft.error ?? addContact.error} />
          {index > 0 ? (
            <Button variant="ghost" onClick={() => go(STEPS[index - 1]!)} disabled={busy}>
              {tx('outreach.addToCampaign.back')}
            </Button>
          ) : null}
          <Button variant="outline" onClick={() => close(false)}>
            {tx('common.cancel')}
          </Button>
          {step === 'campaign' && campaign ? (
            <Button onClick={() => go('recipient')}>{tx('outreach.addToCampaign.next')}</Button>
          ) : null}
          {step === 'recipient' ? (
            <Button onClick={() => go('confirm')} disabled={typing && !email.trim()}>
              {tx('outreach.addToCampaign.next')}
            </Button>
          ) : null}
          {step === 'confirm' ? (
            <Button onClick={() => void submit()} disabled={busy}>
              {busy ? tx('outreach.addToCampaign.adding') : tx('outreach.addToCampaign.add')}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
