import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  BackBar,
  Button,
  EmptyState,
  Field,
  FormFooter,
  LoadError,
  type Option,
  Screen,
  Section,
  Select,
  Skeleton,
  Text,
} from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { DraftEditor } from '@mobile/features/jobs/DraftEditor';
import { useJob, useJobContacts } from '@mobile/features/jobs/api';
import { useCampaigns, useDraft } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { plural } from '@mobile/lib/format';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { goToTab, leave } from '@mobile/navigation/actions';

/**
 * Draft the email thread for one job in a chosen campaign. Nothing is sent: drafts wait in Review.
 * Shows what was drafted and, if the job was skipped, why.
 */
export function DraftScreen({ route, navigation }: AppScreen<'Draft'>) {
  const { jobId, contactId } = route.params;
  const { data: job } = useJob(jobId);
  const { data: contacts } = useJobContacts(contactId ? jobId : null);
  const { data: campaigns, isPending, error, refetch } = useCampaigns();
  const { data: settings } = useSettings();
  const draft = useDraft();
  const active = campaigns?.filter(c => c.status === 'active') ?? [];
  const [campaignId, setCampaignId] = useState('');
  const chosen = campaignId || active[0]?.id || '';
  const result = draft.data;
  const contact = contactId ? contacts?.find(c => c.id === contactId) : undefined;
  const options: Option<string>[] = active.map(c => ({ value: c.id, label: c.name }));

  const submit = () =>
    draft.mutate({ campaignId: chosen, request: { items: [{ jobId, ...(contactId ? { contactId } : {}) }] } });

  const goReview = () => goToTab(navigation, 'Review');

  return (
    <Screen
      preset="form"
      header={<BackBar title={result ? tx('draft.resultTitle') : tx('draft.title')} onBack={() => leave(navigation)} />}
      edges={['top', 'bottom']}
      footer={
        result ? (
          <>
            <Button label={tx('draft.close')} variant="ghost" onPress={() => leave(navigation)} />
            {result.created.length ? <Button label={tx('draft.reviewDrafts')} onPress={goReview} /> : null}
          </>
        ) : undefined
      }
    >
      <View style={styles.body}>
        <Text color="textDim">{result ? tx('draft.nothingSent') : tx('draft.intro')}</Text>

        {result ? (
          <>
            <Text>
              {tx('draft.written', { drafts: plural(result.created.length, 'draft') })}
              {result.aiFallbacks ? tx('draft.aiFallback', { openers: plural(result.aiFallbacks, 'opener') }) : ''}.
            </Text>
            {result.skipped.length ? (
              <View style={styles.skipped}>
                <Text variant="subheading">{tx('draft.skipped')}</Text>
                {result.skipped.map(s => (
                  <Text key={s.jobId} variant="small" color="textDim">
                    {job ? `${job.title} at ${job.company}` : tx('draft.aJob')}: {s.reason}
                  </Text>
                ))}
              </View>
            ) : null}
            {result.created.map((email, i) => (
              <Section key={email.id} title={tx('draft.editDraft', { n: i + 1 })} style={{ marginTop: spacing.md }}>
                <Text variant="small" color="textDim" numberOfLines={1}>
                  {tx('draft.toAddress', { email: email.to })}
                </Text>
                <DraftEditor email={email} canRewrite={!!settings?.ai.enabled} />
              </Section>
            ))}
          </>
        ) : (
          <>
            {job ? (
              <Field label={tx('draft.forJob')}>
                <Text numberOfLines={2}>{`${job.title} · ${job.company}`}</Text>
              </Field>
            ) : null}
            <Field label={tx('draft.to')}>
              <Text numberOfLines={1}>
                {contact
                  ? `${contact.name ?? contact.email}${contact.name ? ` · ${contact.email}` : ''}`
                  : tx('draft.bestContact')}
              </Text>
            </Field>
            {isPending ? (
              <Skeleton height={48} />
            ) : error ? (
              <LoadError error={error} onRetry={() => void refetch()} />
            ) : active.length ? (
              <Select label={tx('draft.campaign')} value={chosen} options={options} onChange={setCampaignId} />
            ) : (
              <EmptyState
                title={tx('draft.noCampaign')}
                action={
                  <Button
                    label={tx('draft.createCampaign')}
                    variant="outline"
                    size="sm"
                    onPress={() => navigation.navigate('Campaign', {})}
                  />
                }
              />
            )}
            <FormFooter
              label={draft.isPending ? tx('draft.writing') : tx('draft.write')}
              onSubmit={submit}
              disabled={!chosen}
              busy={draft.isPending}
              error={draft.error}
            />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.md, paddingTop: spacing.sm },
  skipped: { gap: 4 },
});
