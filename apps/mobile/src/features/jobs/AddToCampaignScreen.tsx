import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import { contactInputSchema } from '@jobbuddy/shared';
import {
  BackBar,
  FormFooter,
  LoadError,
  RadioRow,
  Screen,
  Section,
  Skeleton,
  Text,
  TextField,
} from '@mobile/components/ui';
import { CampaignForm } from '@mobile/features/campaigns/CampaignForm';
import { useAddContact } from '@mobile/features/contacts/api';
import { useJob, useJobCampaigns, useJobContacts } from '@mobile/features/jobs/api';
import { useCampaigns, useDraft } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { formError, mergedErrors, zodErrors } from '@mobile/lib/form';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

const MANUAL = 'manual';

/** Put a job in a campaign: pick the campaign, pick who gets the email, confirm. Nothing is sent from here. */
export function AddToCampaignScreen({ route, navigation }: AppScreen<'AddToCampaign'>) {
  const { jobId } = route.params;
  const { data: job } = useJob(jobId);
  const { data: joined } = useJobCampaigns(jobId);
  const { data: campaigns, isPending: loadingCampaigns, error: campaignsError, refetch } = useCampaigns();
  const { data: contacts, isPending: loadingContacts } = useJobContacts(jobId);
  const addContact = useAddContact();
  const draft = useDraft();
  // a job joins each campaign once; the campaigns it is already in are left out
  const inIds = new Set(joined?.map(j => j.campaignId) ?? []);
  const active = campaigns?.filter(c => c.status === 'active' && !inIds.has(c.id)) ?? [];

  const [campaignId, setCampaignId] = useState('');
  const [recipient, setRecipient] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});
  const [skipped, setSkipped] = useState<string | null>(null);

  const chosenCampaign = active.some(c => c.id === campaignId) ? campaignId : (active[0]?.id ?? '');
  const hasContacts = !!contacts?.length;
  const chosenRecipient = recipient || (hasContacts ? (contacts[0]?.id ?? '') : MANUAL);
  const manual = chosenRecipient === MANUAL;
  const busy = addContact.isPending || draft.isPending;

  const runDraft = (contactId: string) =>
    draft.mutate(
      { campaignId: chosenCampaign, request: { items: [{ jobId, contactId }] } },
      {
        onSuccess: result => {
          if (result.created.length) {
            const warning = result.warnings[0]?.reason;
            if (warning) toast.warning(tx('jobTools.addedWarning', { reason: warning }));
            else toast.success(tx('addCampaign.done'));
            leave(navigation);
          } else {
            setSkipped(result.skipped[0]?.reason ?? tx('addCampaign.notAdded'));
          }
        },
      },
    );

  const submit = () => {
    setSkipped(null);
    if (!manual) return runDraft(chosenRecipient);
    const checked = contactInputSchema.safeParse({
      email: email.trim(),
      name: name.trim() || undefined,
      company: job?.company ?? '',
    });
    setLocal(zodErrors(checked.error));
    if (!checked.success) return toast.error(tx('common.checkFields'));
    addContact.mutate(checked.data, { onSuccess: c => runDraft(c.id) });
  };

  const e = mergedErrors(local, addContact.error);
  const back = () => leave(navigation);
  const ready = !!chosenCampaign && (manual ? !!email.trim() : !!chosenRecipient);

  let body;
  if (loadingCampaigns) {
    body = <Skeleton height={120} />;
  } else if (campaignsError) {
    body = <LoadError error={campaignsError} onRetry={() => void refetch()} />;
  } else if (!active.length) {
    body = (
      <Section title={tx('addCampaign.createTitle')}>
        <Text variant="small" color="textDim">
          {tx('addCampaign.createBody')}
        </Text>
        <CampaignForm
          onSaved={c => {
            setCampaignId(c.id);
            toast.success(tx('campaign.created', { name: c.name }));
          }}
          onOpenTemplates={() => navigation.navigate('Templates')}
          onOpenSendingRules={() => navigation.navigate('SettingsForm', { form: 'sending' })}
        />
      </Section>
    );
  } else {
    body = (
      <>
        <Section rows title={tx('addCampaign.pickCampaign')}>
          <View accessibilityRole="radiogroup">
            {active.map(c => (
              <RadioRow
                key={c.id}
                label={c.name}
                selected={c.id === chosenCampaign}
                onPress={() => setCampaignId(c.id)}
              >
                <Text numberOfLines={1}>{c.name}</Text>
              </RadioRow>
            ))}
          </View>
        </Section>
        <Section rows title={tx('addCampaign.pickRecipient')}>
          {loadingContacts ? (
            <Skeleton height={56} />
          ) : (
            <View accessibilityRole="radiogroup">
              {contacts?.map(c => (
                <RadioRow
                  key={c.id}
                  label={c.name ?? c.email}
                  selected={c.id === chosenRecipient}
                  onPress={() => setRecipient(c.id)}
                >
                  <Text numberOfLines={1}>{c.email}</Text>
                  <Text variant="small" color="textDim" numberOfLines={1}>
                    {[c.name, c.role].filter(Boolean).join(' · ')}
                    {c.name || c.role ? ' · ' : ''}
                    {tx(`jobDetail.contacts.confidence.${c.confidence}`)}
                  </Text>
                </RadioRow>
              ))}
              <RadioRow label={tx('addCampaign.enterEmail')} selected={manual} onPress={() => setRecipient(MANUAL)}>
                <Text>{tx('addCampaign.enterEmail')}</Text>
              </RadioRow>
            </View>
          )}
          {manual && !loadingContacts ? (
            <View style={styles.person}>
              <TextField
                label={tx('jobDetail.contacts.email')}
                placeholder={tx('placeholders.email')}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                error={e.email}
              />
              <TextField
                label={tx('jobDetail.contacts.name')}
                placeholder={tx('placeholders.personName')}
                optional
                value={name}
                onChangeText={setName}
                error={e.name}
              />
            </View>
          ) : null}
        </Section>
        <FormFooter
          label={busy ? tx('addCampaign.adding') : tx('addCampaign.confirm')}
          onSubmit={submit}
          disabled={!ready}
          busy={busy}
          error={formError(addContact.error, local) ?? draft.error}
          note={
            skipped ? (
              <View style={styles.gap}>
                <Text variant="smallMedium" color="danger">
                  {tx('addCampaign.skipped')}
                </Text>
                <Text variant="small" color="textDim">
                  {skipped}
                </Text>
              </View>
            ) : null
          }
        />
      </>
    );
  }

  return (
    <Screen preset="form" header={<BackBar title={tx('addCampaign.title')} onBack={back} />} edges={['top', 'bottom']}>
      <View style={styles.body}>
        {job ? <Text color="textDim">{`${job.title} · ${job.company}`}</Text> : null}
        {body}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm, paddingTop: spacing.sm },
  gap: { gap: spacing.xs },
  person: { gap: spacing.md, marginTop: spacing.md },
});
