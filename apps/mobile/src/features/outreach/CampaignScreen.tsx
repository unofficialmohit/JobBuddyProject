import { Alert, StyleSheet, View } from 'react-native';
import { Send } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import {
  Button,
  EmptyState,
  ErrorNote,
  ListSkeleton,
  Row,
  Screen,
  Section,
  StatusText,
  Text,
} from '@mobile/components/ui';
import { CampaignForm } from '@mobile/features/campaigns/CampaignForm';
import { rate } from '@mobile/features/campaigns/rate';
import { useApprove, useCampaigns, useEmails, useSaveCampaign, useSummary } from '@mobile/features/outreach/api';
import { SetupHint } from '@mobile/features/outreach/review/SetupHint';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import { num, plural } from '@mobile/lib/format';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';
import { goToTab } from '@mobile/navigation/actions';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';

export function CampaignScreen({ navigation, route }: AppScreen<'Campaign'>) {
  const { colors } = useTheme();
  const id = route.params?.id;
  const { data: campaigns, isPending } = useCampaigns();
  const { data: summary } = useSummary();
  const save = useSaveCampaign();
  const approve = useApprove();
  const emails = useEmails({ status: [], campaignId: id }, !!id);
  const pull = usePullRefresh(emails.refetch);
  const campaign = id ? campaigns?.find(c => c.id === id) : undefined;
  const f = summary?.campaigns.find(c => c.id === id);
  const back = navigation.goBack;
  const links = {
    onOpenTemplates: () => navigation.navigate('Templates'),
    onOpenSendingRules: () => navigation.navigate('SettingsForm', { form: 'sending' }),
  };

  if (!id) {
    return (
      <Screen
        preset="form"
        edges={['top', 'bottom']}
        header={<BackBar title={tx('campaign.newTitle')} onBack={back} />}
      >
        <Text variant="small" color="textDim" style={styles.intro}>
          {tx('campaign.newSubtitle')}
        </Text>
        <CampaignForm
          {...links}
          onSaved={c => {
            toast.success(tx('campaign.created', { name: c.name }));
            navigation.replace('Campaign', { id: c.id });
          }}
        />
      </Screen>
    );
  }
  if (isPending)
    return (
      <Screen edges={['top', 'bottom']} header={<BackBar title="" onBack={back} />}>
        <ListSkeleton />
      </Screen>
    );
  if (!campaign) {
    return (
      <Screen edges={['top', 'bottom']} header={<BackBar title={tx('campaign.notFound')} onBack={back} />}>
        <EmptyState title={tx('campaign.notFound')} body={tx('campaign.notFoundBody')} />
      </Screen>
    );
  }

  const paused = campaign.status === 'paused';
  const jobEmails = emails.data?.pages.flatMap(p => p.emails).filter(m => m.step === 0) ?? [];
  const waiting = campaign.threads.draft ?? 0;
  const sendAll = () =>
    Alert.alert(tx('campaignSend.confirmTitle'), tx('campaignSend.confirmBody', { drafts: plural(waiting, 'draft') }), [
      { text: tx('common.cancel'), style: 'cancel' },
      {
        text: tx('campaignSend.send'),
        onPress: () =>
          approve.mutate(
            { campaignId: campaign.id },
            { onSuccess: r => toast.success(tx('campaignSend.queued', { n: r.approved })) },
          ),
      },
    ]);
  const notes = [
    paused ? tx('campaign.pausedNote') : null,
    campaign.attachResume && campaign.resumeName ? tx('resumes.onCampaign', { name: campaign.resumeName }) : null,
  ].filter(Boolean);
  const sent = f?.sent ?? 0;
  const facts: [string, string][] = [
    [tx('campaigns.toReview'), num(campaign.threads.draft ?? 0)],
    [tx('campaigns.queued'), num(campaign.threads.queued ?? 0)],
    [tx('campaign.firstSent'), num(sent)],
    [tx('campaigns.replied'), rate(f?.replied ?? 0, sent)],
    [tx('campaigns.bounced'), rate(f?.bounced ?? 0, sent)],
  ];

  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
      refreshing={pull.isRefreshing}
      onRefresh={pull.onRefresh}
      header={<BackBar title={campaign.name} onBack={back} />}
    >
      {notes.length ? (
        <Text variant="small" color="textDim">
          {notes.join(' · ')}
        </Text>
      ) : null}
      <View style={styles.send}>
        <Button
          icon={Send}
          label={tx('campaignSend.button', { drafts: plural(waiting, 'draft') })}
          onPress={sendAll}
          disabled={!waiting || paused}
          busy={approve.isPending}
          block
        />
        <Text variant="caption" color="textDim">
          {waiting ? tx('campaignSend.hint') : tx('campaignSend.none')}
        </Text>
        <SetupHint error={approve.error} />
      </View>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button
            variant="outline"
            label={tx('campaign.reviewDrafts')}
            onPress={() => goToTab(navigation, 'Review')}
            block
          />
        </View>
        <View style={styles.flex}>
          <Button
            variant={paused ? 'primary' : 'outline'}
            label={paused ? tx('campaign.resume') : tx('campaign.pause')}
            busy={save.isPending}
            block
            onPress={() =>
              save.mutate(
                { id: campaign.id, input: { status: paused ? 'active' : 'paused' } },
                { onSuccess: () => toast.success(paused ? tx('campaign.resumed') : tx('campaign.paused')) },
              )
            }
          />
        </View>
      </View>
      <ErrorNote error={save.error} />
      <Section title={tx('campaignSend.jobs')}>
        {emails.isPending ? (
          <ListSkeleton />
        ) : emails.error ? (
          <ErrorNote error={emails.error} />
        ) : jobEmails.length ? (
          <View style={styles.list}>
            {jobEmails.map(m => (
              <Row
                key={m.id}
                accessibilityLabel={m.job?.title ?? m.company}
                onPress={() => navigation.navigate('EmailEdit', { id: m.id })}
              >
                <Text variant="bodyMedium" numberOfLines={1}>
                  {m.job ? `${m.job.title} · ${m.company}` : m.company}
                </Text>
                <Text variant="small" color="textDim" numberOfLines={1}>
                  {m.to}
                </Text>
                <StatusText status={m.status} />
              </Row>
            ))}
          </View>
        ) : (
          <Text variant="small" color="textDim">
            {tx('campaignSend.empty')}
          </Text>
        )}
      </Section>
      <Section title={tx('campaign.results')}>
        <View style={[styles.facts, { borderColor: colors.border, backgroundColor: colors.card }]}>
          {facts.map(([label, value], i) => (
            <View
              key={label}
              style={[
                styles.fact,
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
              ]}
            >
              <Text variant="small" color="textDim">
                {label}
              </Text>
              <Text variant="number">{value}</Text>
            </View>
          ))}
        </View>
      </Section>
      <Section title={tx('campaign.settings')}>
        <CampaignForm
          key={campaign.id}
          campaign={campaign}
          {...links}
          onSaved={() => toast.success(tx('campaign.saved'))}
        />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { marginBottom: spacing.md },
  send: { gap: spacing.xs, marginTop: spacing.sm, marginBottom: spacing.xs },
  list: { gap: spacing.xs },
  actions: { flexDirection: 'row', gap: spacing.xs },
  flex: { flex: 1 },
  facts: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
});
