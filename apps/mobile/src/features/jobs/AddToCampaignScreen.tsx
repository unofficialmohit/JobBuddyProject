import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { toast } from 'sonner-native';
import { contactInputSchema } from '@jobbuddy/shared';
import { Button, ErrorNote, Screen, Section, Skeleton, Text, TextField } from '@mobile/components/ui';
import { CampaignForm } from '@mobile/features/campaigns/CampaignForm';
import { useAddContact } from '@mobile/features/contacts/api';
import { BackBar } from '@mobile/features/jobs/BackBar';
import { RadioRow } from '@mobile/features/jobs/RadioRow';
import { useJob, useJobCampaign, useJobContacts } from '@mobile/features/jobs/api';
import { useCampaigns, useDraft } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { mergedErrors, zodErrors } from '@mobile/lib/form';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';

const MANUAL = 'manual';

/** Put a job in a campaign: pick the campaign, pick who gets the email, confirm. Nothing is sent from here. */
export function AddToCampaignScreen({ route, navigation }: AppScreen<'AddToCampaign'>) {
  const { jobId } = route.params;
  const { data: job } = useJob(jobId);
  const { data: inCampaign } = useJobCampaign(jobId);
  const { data: campaigns, isPending: loadingCampaigns, error: campaignsError } = useCampaigns();
  const { data: contacts, isPending: loadingContacts } = useJobContacts(jobId);
  const addContact = useAddContact();
  const draft = useDraft();
  const active = campaigns?.filter(c => c.status === 'active') ?? [];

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
            toast.success(tx('addCampaign.done'));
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
  const openCampaign = (id: string) => navigation.replace('Campaign', { id });

  let body;
  if (inCampaign) {
    body = (
      <View style={styles.gap}>
        <Text>{tx('addCampaign.added', { name: inCampaign.campaignName })}</Text>
        <Button label={tx('addCampaign.view')} onPress={() => openCampaign(inCampaign.campaignId)} />
      </View>
    );
  } else if (loadingCampaigns) {
    body = <Skeleton height={120} />;
  } else if (campaignsError) {
    body = <ErrorNote error={campaignsError} />;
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
        <Section title={tx('addCampaign.pickCampaign')}>
          <View style={styles.gap} accessibilityRole="radiogroup">
            {active.map(c => (
              <RadioRow
                key={c.id}
                label={c.name}
                selected={c.id === chosenCampaign}
                onPress={() => setCampaignId(c.id)}
              >
                <Text variant="bodyMedium" numberOfLines={1}>
                  {c.name}
                </Text>
              </RadioRow>
            ))}
          </View>
        </Section>
        <Section title={tx('addCampaign.pickRecipient')}>
          {loadingContacts ? (
            <Skeleton height={56} />
          ) : (
            <View style={styles.gap} accessibilityRole="radiogroup">
              {contacts?.map(c => (
                <RadioRow
                  key={c.id}
                  label={c.name ?? c.email}
                  selected={c.id === chosenRecipient}
                  onPress={() => setRecipient(c.id)}
                >
                  <Text variant="bodyMedium" numberOfLines={1}>
                    {c.email}
                  </Text>
                  <Text variant="small" color="textDim" numberOfLines={1}>
                    {[c.name, c.role].filter(Boolean).join(' · ')}
                    {c.name || c.role ? ' · ' : ''}
                    {tx(`jobDetail.contacts.confidence.${c.confidence}`)}
                  </Text>
                </RadioRow>
              ))}
              <RadioRow label={tx('addCampaign.enterEmail')} selected={manual} onPress={() => setRecipient(MANUAL)}>
                <Text variant="bodyMedium">{tx('addCampaign.enterEmail')}</Text>
              </RadioRow>
            </View>
          )}
          {manual && !loadingContacts ? (
            <View style={styles.gap}>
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
        {skipped ? (
          <View style={styles.gap}>
            <Text variant="smallMedium" color="danger">
              {tx('addCampaign.skipped')}
            </Text>
            <Text variant="small" color="textDim">
              {skipped}
            </Text>
          </View>
        ) : null}
        <ErrorNote error={Object.keys(e).length ? null : (addContact.error ?? draft.error)} />
      </>
    );
  }

  const ready = !inCampaign && !!chosenCampaign && (manual ? !!email.trim() : !!chosenRecipient);
  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
      footer={
        active.length && !inCampaign ? (
          <Button
            label={busy ? tx('addCampaign.adding') : tx('addCampaign.confirm')}
            onPress={submit}
            disabled={!ready}
            busy={busy}
            block
          />
        ) : undefined
      }
    >
      <BackBar title={tx('addCampaign.title')} onBack={back} />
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
});
