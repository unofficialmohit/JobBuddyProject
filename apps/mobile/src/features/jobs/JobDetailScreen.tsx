import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { ExternalLink, Sparkles } from 'lucide-react-native';
import { PASTED_JOB_URL, skillLabel, type JobDetail, type MatchReason } from '@jobbuddy/shared';
import { Button, ErrorNote, FitScore, Section, Skeleton, Text } from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { BackBar } from '@mobile/features/jobs/BackBar';
import { JobCampaignAction } from '@mobile/features/jobs/JobCampaignAction';
import { JobContacts } from '@mobile/features/jobs/JobContacts';
import { useAiScore, useJob, useJobAction } from '@mobile/features/jobs/api';
import { sourceName } from '@mobile/features/jobs/labels';
import { tx } from '@mobile/i18n';
import { ago, postedOn, salary, WORK_MODE_LABEL } from '@mobile/lib/format';
import type { AppScreen } from '@mobile/navigation/types';
import { Screen } from '@mobile/components/ui';
import { radius, spacing, useTheme } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { leave } from '@mobile/navigation/actions';

function Reasons({ reasons }: { reasons: MatchReason[] }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={tx('jobDetail.reasonsLabel')}>
      {reasons.map((r, i) => (
        <View key={i} style={[styles.reason, { borderBottomColor: colors.border }]}>
          <View style={styles.reasonText}>
            <Text variant="smallMedium">{tx(`jobDetail.factor.${r.factor}`)}</Text>
            <Text variant="small" color="textDim">
              {r.text}
            </Text>
          </View>
          <Text variant="small" color={r.points < 0 ? 'danger' : 'text'} style={styles.points}>
            {tx(r.max ? 'jobDetail.points' : 'jobDetail.pointsOnly', {
              points: `${r.points > 0 ? '+' : ''}${r.points}`,
              max: r.max,
            })}
          </Text>
        </View>
      ))}
    </View>
  );
}

function SkillList({ label, skills, matched }: { label: string; skills: string[]; matched: boolean }) {
  const { colors } = useTheme();
  if (!skills.length) return null;
  return (
    <View style={styles.skillGroup}>
      <Text variant="small" color="textDim">
        {label}
      </Text>
      <View style={styles.chips}>
        {skills.map(s => (
          <View
            key={s}
            style={[
              styles.chip,
              matched
                ? { backgroundColor: colors.accent }
                : { borderColor: colors.input, borderWidth: 1, borderStyle: 'dashed' },
            ]}
          >
            <Text variant="small" color={matched ? 'onAccent' : 'textDim'}>
              {skillLabel(s)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function AiFit({ job }: { job: JobDetail }) {
  const { data: settings } = useSettings();
  const score = useAiScore();
  const ai = job.match.ai;
  const aiOn = !!settings?.ai.enabled;
  return (
    <Section
      title={tx('jobDetail.aiFit')}
      right={
        aiOn ? (
          <Button
            label={
              score.isPending ? tx('jobDetail.aiScoring') : ai ? tx('jobDetail.aiScoreAgain') : tx('jobDetail.aiScore')
            }
            icon={Sparkles}
            variant="outline"
            size="sm"
            busy={score.isPending}
            onPress={() => score.mutate(job.id)}
          />
        ) : null
      }
    >
      {ai ? (
        <View style={styles.gap}>
          <Text variant="bodyMedium">
            {tx('jobDetail.aiResult', {
              score: ai.score.toFixed(1),
              decision: tx(`jobDetail.decision.${ai.decision}`),
            })}
          </Text>
          <Text variant="small" color="textDim">
            {ai.reason}
          </Text>
        </View>
      ) : (
        <Text variant="small" color="textDim">
          {aiOn ? tx('jobDetail.aiOn') : tx('jobDetail.aiOff')}
        </Text>
      )}
      <ErrorNote error={score.error} />
    </Section>
  );
}

export function JobDetailScreen({ route, navigation }: AppScreen<'JobDetail'>) {
  const { id } = route.params;
  const { data: job, isPending, error, refetch } = useJob(id);
  const pull = usePullRefresh(refetch);
  const act = useJobAction();
  const [showFull, setShowFull] = useState(false);
  const back = () => leave(navigation);

  if (!job) {
    return (
      <Screen>
        <BackBar title="" onBack={back} />
        {isPending ? (
          <View style={styles.gap} accessibilityLabel={tx('common.loading')} accessible>
            <Skeleton height={28} width="70%" />
            <Skeleton height={16} width="50%" />
            <Skeleton height={180} />
          </View>
        ) : (
          <ErrorNote error={error ?? new Error(tx('jobDetail.notFound'))} />
        )}
      </Screen>
    );
  }

  const { match } = job;
  const facts = [
    job.location,
    job.workMode ? WORK_MODE_LABEL[job.workMode] : null,
    salary(job.salary),
    job.postedAt ? tx('jobDetail.posted', { when: `${postedOn(job.postedAt)} · ${ago(job.postedAt)}` }) : null,
  ].filter(Boolean);
  const description = job.description.trim();
  const long = description.length > 1800;

  return (
    <Screen
      edges={['top', 'bottom']}
      refreshing={pull.isRefreshing}
      onRefresh={pull.onRefresh}
      footer={<JobCampaignAction jobId={job.id} />}
    >
      <BackBar title={job.company} onBack={back} />
      <View style={styles.head}>
        <Text variant="title">{job.title}</Text>
        <Text color="textDim">
          {job.company}
          {facts.length ? ` · ${facts.join(' · ')}` : ''}
        </Text>
        <View style={styles.actions}>
          {match.status === 'new' ? (
            <>
              <Button
                label={tx('jobDetail.shortlist')}
                variant="outline"
                size="sm"
                disabled={act.isPending}
                onPress={() => act.mutate({ id: job.id, action: 'shortlist' })}
              />
              <Button
                label={tx('jobDetail.dismiss')}
                variant="ghost"
                size="sm"
                disabled={act.isPending}
                onPress={() => act.mutate({ id: job.id, action: 'dismiss' })}
              />
            </>
          ) : (
            <Button
              label={match.status === 'shortlisted' ? tx('jobDetail.removeShortlist') : tx('jobDetail.restore')}
              variant="outline"
              size="sm"
              disabled={act.isPending}
              onPress={() => act.mutate({ id: job.id, action: 'undo' })}
            />
          )}
          {job.url === PASTED_JOB_URL ? null : (
            <Button
              label={tx('jobDetail.posting', { source: sourceName(job.source) })}
              icon={ExternalLink}
              variant="ghost"
              size="sm"
              onPress={() => void Linking.openURL(job.url)}
            />
          )}
        </View>
        <ErrorNote error={act.error} />
      </View>

      <Section
        title={tx('jobDetail.match')}
        right={
          <View style={styles.score}>
            <FitScore score={match.score} bucket={match.bucket} />
            <Text variant="caption" color="textDim">
              {tx('jobDetail.matchOf', { score: match.score, bucket: tx(`bucket.${match.bucket}`).toLowerCase() })}
            </Text>
          </View>
        }
      >
        <Reasons reasons={match.reasons} />
        <SkillList label={tx('jobDetail.skillsAsked')} skills={match.matchedSkills} matched />
        <SkillList label={tx('jobDetail.skillsMissing')} skills={match.missingSkills} matched={false} />
      </Section>

      <AiFit job={job} />

      <JobContacts jobId={job.id} company={job.company} />

      {description ? (
        <Section title={tx('jobDetail.thePosting')}>
          <Text variant="small" numberOfLines={long && !showFull ? 14 : undefined}>
            {description}
          </Text>
          {long ? (
            <View style={styles.more}>
              <Button
                label={showFull ? tx('jobDetail.showLess') : tx('jobDetail.showWhole')}
                variant="ghost"
                size="sm"
                onPress={() => setShowFull(v => !v)}
              />
            </View>
          ) : null}
        </Section>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs, paddingTop: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  gap: { gap: spacing.xs },
  score: { alignItems: 'flex-end' },
  reason: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  reasonText: { flex: 1, gap: 2 },
  points: { minWidth: 48, textAlign: 'right' },
  skillGroup: { gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.sm, paddingHorizontal: 10, paddingVertical: 4 },
  more: { alignItems: 'flex-start' },
});
