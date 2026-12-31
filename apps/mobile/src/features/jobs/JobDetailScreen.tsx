import { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Bookmark, ExternalLink, History, Sparkles } from '@mobile/components/ui/icons';
import Animated from 'react-native-reanimated';
import { PASTED_JOB_URL, skillLabel, type JobDetail, type MatchAction, type MatchReason } from '@jobbuddy/shared';
import { Button, ErrorNote, FoldSection, IconButton, Later, Section, Skeleton, Text } from '@mobile/components/ui';
import { FIT_COLOR } from '@mobile/components/ui/Status';
import { useProfile, useSettings } from '@mobile/features/account/api';
import { BackBar } from '@mobile/features/jobs/BackBar';
import { JobCampaignAction } from '@mobile/features/jobs/JobCampaignAction';
import { JobContacts } from '@mobile/features/jobs/JobContacts';
import { BlockCompany, BlockedNote } from '@mobile/features/jobs/BlockCompany';
import { JobResume } from '@mobile/features/jobs/JobResume';
import { ResumeMatch } from '@mobile/features/jobs/ResumeMatch';
import { useAiScore, useJob, useJobAction, useJobDetails } from '@mobile/features/jobs/api';
import { sourceName } from '@mobile/features/jobs/labels';
import { tx } from '@mobile/i18n';
import { ago, postedOn, salary, tidyText, WORK_MODE_LABEL } from '@mobile/lib/format';
import { haptics } from '@mobile/lib/haptics';
import type { AppScreen } from '@mobile/navigation/types';
import { Screen } from '@mobile/components/ui';
import { radius, spacing, useTheme } from '@mobile/theme';
import { appear } from '@mobile/theme/motion';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';
import { leave, openOrBack } from '@mobile/navigation/actions';

function Reasons({ reasons }: { reasons: MatchReason[] }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={tx('jobDetail.reasonsLabel')}>
      {reasons.map((r, i) => (
        <View key={i} style={[styles.reason, { borderBottomColor: colors.border }]}>
          <Text variant="small" color="textDim" style={styles.flex}>
            <Text variant="smallMedium">{tx(`jobDetail.factor.${r.factor}`)}</Text>
            {`  ${r.text}`}
          </Text>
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
            <Text variant="caption" color={matched ? 'onAccent' : 'textDim'}>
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
    <FoldSection
      title={tx('jobDetail.aiFit')}
      summary={
        score.isPending
          ? tx('jobDetail.aiScoring')
          : ai
            ? tx('jobDetail.aiResult', {
                score: ai.score.toFixed(1),
                decision: tx(`jobDetail.decision.${ai.decision}`),
              })
            : aiOn
              ? tx('jobTools.notChecked')
              : undefined
      }
      summaryColor={ai && !score.isPending ? 'text' : 'textDim'}
    >
      <Text variant="small" color="textDim">
        {ai ? ai.reason : aiOn ? tx('jobDetail.aiOn') : tx('jobDetail.aiOff')}
      </Text>
      {aiOn ? (
        <Button
          label={
            score.isPending ? tx('jobDetail.aiScoring') : ai ? tx('jobDetail.aiScoreAgain') : tx('jobDetail.aiScore')
          }
          icon={Sparkles}
          variant="outline"
          size="sm"
          busy={score.isPending}
          onPress={() => score.mutate(job.id)}
          style={styles.start}
        />
      ) : null}
      <ErrorNote error={score.error} />
    </FoldSection>
  );
}

export function JobDetailScreen({ route, navigation }: AppScreen<'JobDetail'>) {
  const { id } = route.params;
  const { data: job, isPending, error, refetch } = useJob(id);
  const pull = usePullRefresh(refetch);
  const act = useJobAction();
  const [showFull, setShowFull] = useState(false);
  const { colors } = useTheme();
  const { data: profile } = useProfile();
  const details = useJobDetails();
  // a job listed without its text (e.g. Wellfound search pages): read its own page once when opened
  const tried = useRef(false);
  const needsDetails = !!job && !job.description.trim() && /^https?:\/\//.test(job.url);
  useEffect(() => {
    if (!needsDetails || tried.current) return;
    tried.current = true;
    details.mutate(id);
  }, [needsDetails, id, details]);
  const back = () => leave(navigation);

  if (!job) {
    return (
      <Screen header={<BackBar title="" onBack={back} />}>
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
  const posting = tx('jobDetail.posting', { source: sourceName(job.source) });
  const mark = (action: MatchAction) => () => {
    haptics.impact();
    act.mutate({ id: job.id, action });
  };
  const facts = [
    job.location,
    job.workMode ? WORK_MODE_LABEL[job.workMode] : null,
    salary(job.salary),
    job.postedAt ? tx('jobDetail.posted', { when: `${postedOn(job.postedAt)} · ${ago(job.postedAt)}` }) : null,
  ].filter(Boolean);
  // a salary in another currency than the user's: their range is not applied to it
  const jobCurrency = job.salary?.currency?.toUpperCase();
  const otherCurrency =
    jobCurrency && profile && jobCurrency !== profile.salaryCurrency
      ? tx('jobTools.otherCurrency', { job: jobCurrency, mine: profile.salaryCurrency })
      : null;
  const description = tidyText(job.description);
  const long = description.length > 600 || description.split('\n').length > 12;

  return (
    <Screen
      edges={['top', 'bottom']}
      refreshing={pull.isRefreshing}
      onRefresh={pull.onRefresh}
      footer={<JobCampaignAction jobId={job.id} />}
      header={
        <BackBar
          title={job.company}
          onBack={back}
          right={
            <>
              {job.companyBlocked ? null : <BlockCompany job={job} />}
              <IconButton
                icon={History}
                label={tx('jobTools.historyTitle')}
                onPress={() => openOrBack(navigation, 'Conversation', { jobId: job.id })}
              />
            </>
          }
        />
      }
    >
      <View style={styles.head}>
        <Text variant="heading" accessibilityRole="header">
          {job.title}
        </Text>
        {facts.length ? (
          <Text variant="small" color="textDim">
            {facts.join(' · ')}
          </Text>
        ) : null}
        {otherCurrency ? (
          <Text variant="caption" color="textDim">
            {otherCurrency}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Animated.View key={match.status} entering={act.isIdle ? undefined : appear} style={styles.marks}>
            {match.status === 'new' ? (
              <>
                <Button
                  icon={Bookmark}
                  label={tx('jobDetail.shortlist')}
                  variant="outline"
                  size="sm"
                  onPress={mark('shortlist')}
                />
                <Button label={tx('jobDetail.dismiss')} variant="ghost" size="sm" onPress={mark('dismiss')} />
              </>
            ) : (
              <Button
                label={match.status === 'shortlisted' ? tx('jobDetail.removeShortlist') : tx('jobDetail.restore')}
                variant="outline"
                size="sm"
                onPress={mark('undo')}
              />
            )}
          </Animated.View>
          {job.url === PASTED_JOB_URL ? null : (
            <Button
              // the source's name alone keeps the buttons on one line
              label={job.source === 'manual' ? posting : sourceName(job.source)}
              accessibilityHint={posting}
              icon={ExternalLink}
              variant="ghost"
              size="sm"
              onPress={() => void Linking.openURL(job.url)}
            />
          )}
        </View>
        <ErrorNote error={act.error} />
        {job.companyBlocked ? <BlockedNote job={job} /> : null}
      </View>

      <Later>
        <View style={[styles.folds, { borderBottomColor: colors.border }]}>
          <FoldSection
            title={tx('jobDetail.match')}
            summary={tx('jobDetail.matchOf', {
              score: match.score,
              bucket: tx(`bucket.${match.bucket}`).toLowerCase(),
            })}
            summaryColor={FIT_COLOR[match.bucket]}
          >
            <Reasons reasons={match.reasons} />
            <SkillList label={tx('jobDetail.skillsAsked')} skills={match.matchedSkills} matched />
            <SkillList label={tx('jobDetail.skillsMissing')} skills={match.missingSkills} matched={false} />
          </FoldSection>
          <AiFit job={job} />
          <JobResume jobId={job.id} />
          <ResumeMatch jobId={job.id} />
          <JobContacts jobId={job.id} company={job.company} />
        </View>

        {!description && needsDetails ? (
          <Section title={tx('jobDetail.thePosting')} style={styles.posting}>
            {details.isPending ? (
              <Text variant="small" color="textDim">
                {tx('jobTools.loadingDetails')}
              </Text>
            ) : (
              <>
                <Text variant="small" color="textDim">
                  {details.isSuccess ? tx('jobTools.noDetails') : tx('jobTools.detailsMissing')}
                </Text>
                <ErrorNote error={details.error} />
                <Button
                  label={tx('jobTools.loadDetails')}
                  variant="outline"
                  size="sm"
                  onPress={() => details.mutate(id)}
                  style={styles.start}
                />
              </>
            )}
          </Section>
        ) : null}

        {description ? (
          <Section title={tx('jobDetail.thePosting')} style={styles.posting}>
            <Text variant="small" numberOfLines={long && !showFull ? 10 : undefined}>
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
      </Later>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.xs, paddingTop: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  marks: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  gap: { gap: spacing.xs },
  flex: { flex: 1 },
  start: { alignSelf: 'flex-start' },
  folds: { marginTop: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth },
  posting: { marginTop: spacing.md, gap: spacing.xs },
  reason: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  points: { minWidth: 48, textAlign: 'right' },
  skillGroup: { gap: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.sm, paddingHorizontal: spacing.xs, paddingVertical: 2 },
  more: { alignItems: 'flex-start' },
});
