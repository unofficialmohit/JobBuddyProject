import { StyleSheet, View } from 'react-native';
import { toast } from 'sonner-native';
import { Button, EmptyState, ErrorNote, ListSkeleton, Screen, Section, Text } from '@mobile/components/ui';
import { CampaignForm } from '@mobile/features/campaigns/CampaignForm';
import { rate } from '@mobile/features/campaigns/rate';
import { useCampaigns, useSaveCampaign, useSummary } from '@mobile/features/outreach/api';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import { num } from '@mobile/lib/format';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';

export function CampaignScreen({ navigation, route }: AppScreen<'Campaign'>) {
  const { colors } = useTheme();
  const id = route.params?.id;
  const { data: campaigns, isPending } = useCampaigns();
  const { data: summary } = useSummary();
  const save = useSaveCampaign();
  const campaign = id ? campaigns?.find(c => c.id === id) : undefined;
  const f = summary?.campaigns.find(c => c.id === id);
  const back = navigation.goBack;
  const links = {
    onOpenTemplates: () => navigation.navigate('Templates'),
    onOpenSendingRules: () => navigation.navigate('SettingsForm', { form: 'sending' }),
  };

  if (!id) {
    return (
      <Screen preset="form" edges={['top', 'bottom']}>
        <BackBar title={tx('campaign.newTitle')} subtitle={tx('campaign.newSubtitle')} onBack={back} />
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
      <Screen edges={['top', 'bottom']}>
        <BackBar title="" onBack={back} />
        <ListSkeleton />
      </Screen>
    );
  if (!campaign) {
    return (
      <Screen edges={['top', 'bottom']}>
        <BackBar title={tx('campaign.notFound')} onBack={back} />
        <EmptyState title={tx('campaign.notFound')} body={tx('campaign.notFoundBody')} />
      </Screen>
    );
  }

  const paused = campaign.status === 'paused';
  const sent = f?.sent ?? 0;
  const facts: [string, string][] = [
    [tx('campaigns.toReview'), num(campaign.threads.draft ?? 0)],
    [tx('campaigns.queued'), num(campaign.threads.queued ?? 0)],
    [tx('campaign.firstSent'), num(sent)],
    [tx('campaigns.replied'), rate(f?.replied ?? 0, sent)],
    [tx('campaigns.bounced'), rate(f?.bounced ?? 0, sent)],
  ];

  return (
    <Screen preset="form" edges={['top', 'bottom']}>
      <BackBar title={campaign.name} subtitle={paused ? tx('campaign.pausedNote') : undefined} onBack={back} />
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button
            variant="outline"
            label={tx('campaign.reviewDrafts')}
            onPress={() => navigation.navigate('Tabs', { screen: 'Review' })}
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
  actions: { flexDirection: 'row', gap: spacing.xs },
  flex: { flex: 1 },
  facts: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: 'hidden' },
  fact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
  },
});
