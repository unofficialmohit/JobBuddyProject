import { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useScrollToTop } from '@react-navigation/native';
import type { KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { groupThreads } from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  ErrorNote,
  Facts,
  FitScore,
  Header,
  Row,
  Screen,
  Section,
  Skeleton,
  Text,
} from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { useJobs } from '@mobile/features/jobs/api';
import { useEmails, useSummary } from '@mobile/features/outreach/api';
import { count } from '@mobile/features/outreach/review/helpers';
import { tx } from '@mobile/i18n';
import { day, num, WORK_MODE_LABEL } from '@mobile/lib/format';
import type { TabScreen } from '@mobile/navigation/types';
import { spacing } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { goToTab } from '@mobile/navigation/actions';

const NEW_MATCHES = {
  bucket: ['qualified' as const],
  status: ['new' as const],
  mode: [],
  q: '',
  sort: 'score' as const,
};

type Nav = TabScreen<'Today'>['navigation'];

/** What waits for the user, first and largest: it is what they open this page for. */
function Waiting({ navigation }: { navigation: Nav }) {
  const { data: summary } = useSummary();
  const { data: settings } = useSettings();
  if (!summary) return <Skeleton height={120} />;
  const rules = settings?.sending;
  return (
    <View style={styles.waiting}>
      <Text variant="barTitle">{summary.drafts ? count(summary.drafts, 'today.drafts') : tx('today.noDrafts')}</Text>
      <Text variant="small" color="textDim">
        {summary.queued ? count(summary.queued, 'today.queued') : tx('today.nothingQueued')}
        {rules ? ` ${tx('today.sendingWindow', { start: rules.windowStart, end: rules.windowEnd })}` : ''}
      </Text>
      {summary.drafts ? (
        <Button
          label={tx('today.reviewDrafts')}
          onPress={() => goToTab(navigation, 'Review')}
          style={styles.waitingAction}
        />
      ) : (
        <Button
          label={tx('today.findJobs')}
          variant="outline"
          onPress={() => goToTab(navigation, 'Jobs')}
          style={styles.waitingAction}
        />
      )}
    </View>
  );
}

function Numbers() {
  const { data: summary } = useSummary();
  if (!summary) return null;
  const { today } = summary;
  return (
    <Facts
      facts={[
        [tx('today.sentToday'), tx('today.sentOf', { sent: num(today.sent), limit: num(today.limit) })],
        [tx('today.leftToday'), num(today.remaining)],
        [tx('today.repliesToday'), num(today.replies)],
        [tx('today.bouncesToday'), num(today.bounces)],
      ]}
    />
  );
}

function Replies({ navigation }: { navigation: Nav }) {
  const replied = useEmails({ status: ['replied'] });
  const threads = useMemo(
    () => groupThreads(replied.data?.pages.flatMap(p => p.emails) ?? []).slice(0, 5),
    [replied.data],
  );
  return (
    <Section
      rows
      title={tx('today.replies')}
      right={
        <Button
          label={tx('today.allReplies')}
          variant="ghost"
          size="sm"
          edge="right"
          onPress={() => goToTab(navigation, 'Outbox')}
        />
      }
    >
      {replied.isPending ? (
        <Skeleton height={96} />
      ) : replied.error ? (
        <ErrorNote error={replied.error} />
      ) : !threads.length ? (
        <Text variant="small" color="textDim">
          {tx('today.noReplies')}
        </Text>
      ) : (
        <View>
          {threads.map(t => {
            const last = [...t.steps].reverse().find(s => s.status === 'replied') ?? t.first;
            return (
              <Row key={t.id} onPress={() => navigation.navigate('Conversation', { emailId: t.id })}>
                <Text variant="bodyMedium" numberOfLines={1}>
                  {t.first.contact?.name ?? t.first.to}
                </Text>
                <Text variant="small" color="textDim" numberOfLines={1}>
                  {t.first.company} · {tx('today.emailed', { when: day(last.sentAt) })}
                </Text>
              </Row>
            );
          })}
        </View>
      )}
    </Section>
  );
}

function NewMatches({ navigation }: { navigation: Nav }) {
  const jobs = useJobs(NEW_MATCHES);
  const list = jobs.data?.pages[0]?.jobs.slice(0, 5) ?? [];
  const total = jobs.data?.pages[0]?.total ?? 0;
  return (
    <Section
      rows
      title={tx('today.newJobs')}
      right={
        <Button
          label={total > 5 ? tx('today.allJobsCount', { n: num(total) }) : tx('today.allJobs')}
          variant="ghost"
          size="sm"
          edge="right"
          onPress={() => goToTab(navigation, 'Jobs')}
        />
      }
    >
      {jobs.isPending ? (
        <Skeleton height={160} />
      ) : jobs.error ? (
        <ErrorNote error={jobs.error} />
      ) : !list.length ? (
        <Text variant="small" color="textDim">
          {tx('today.noJobs')}
        </Text>
      ) : (
        <View>
          {list.map(job => (
            <Row key={job.id} onPress={() => navigation.navigate('JobDetail', { id: job.id })}>
              <View style={styles.jobRow}>
                <View style={styles.flex}>
                  <Text variant="bodyMedium" numberOfLines={1}>
                    {job.title}
                  </Text>
                  <Text variant="small" color="textDim" numberOfLines={1}>
                    {job.company}
                    {job.workMode ? ` · ${WORK_MODE_LABEL[job.workMode]}` : ''}
                    {job.location ? ` · ${job.location}` : ''}
                  </Text>
                </View>
                <FitScore score={job.match.score} bucket={job.match.bucket} />
              </View>
            </Row>
          ))}
        </View>
      )}
    </Section>
  );
}

function CampaignFunnel({ navigation }: { navigation: Nav }) {
  const { data: summary } = useSummary();
  if (!summary?.campaigns.length) return null;
  return (
    <Section rows title={tx('today.campaigns')}>
      <View>
        {summary.campaigns.map(c => (
          <Row
            key={c.id}
            onPress={() => navigation.navigate('Campaign', { id: c.id })}
            accessibilityLabel={tx('today.campaignLabel', {
              name: c.name,
              drafted: num(c.drafted),
              sent: num(c.sent),
              replied: num(c.replied),
            })}
          >
            <Text variant="bodyMedium" numberOfLines={1}>
              {c.name}
            </Text>
            <View style={styles.stats}>
              <Text variant="small" color="textDim">
                {tx('today.drafted')} {num(c.drafted)}
              </Text>
              <Text variant="small" color="textDim">
                {tx('today.sent')} {num(c.sent)}
              </Text>
              <Text variant="small" color="textDim">
                {tx('today.replied')}{' '}
                {c.sent
                  ? tx('today.rate', { pct: Math.round((c.replied / c.sent) * 100), whole: num(c.sent) })
                  : num(0)}
              </Text>
            </View>
          </Row>
        ))}
      </View>
    </Section>
  );
}

export function TodayScreen({ navigation }: TabScreen<'Today'>) {
  const summary = useSummary();
  const jobs = useJobs(NEW_MATCHES);
  const replied = useEmails({ status: ['replied'] });
  const pull = usePullRefresh(summary.refetch, jobs.refetch, replied.refetch);
  const page = useRef<KeyboardAwareScrollViewRef>(null);
  useScrollToTop(page);

  return (
    <Screen
      scrollRef={page}
      refreshing={pull.isRefreshing}
      onRefresh={pull.onRefresh}
      header={<Header title={tx('today.title')} />}
    >
      {summary.error ? (
        <EmptyState
          title={tx('today.loadError')}
          body={summary.error instanceof Error ? summary.error.message : undefined}
          action={<Button label={tx('today.retry')} variant="outline" onPress={() => void summary.refetch()} />}
        />
      ) : (
        <View>
          <Waiting navigation={navigation} />
          <Numbers />
          <Replies navigation={navigation} />
          <NewMatches navigation={navigation} />
          <CampaignFunnel navigation={navigation} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  waiting: { gap: spacing.xs, paddingTop: spacing.xs, paddingBottom: spacing.lg },
  waitingAction: { alignSelf: 'flex-start', marginTop: spacing.xs },
  jobRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
});
