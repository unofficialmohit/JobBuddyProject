import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FileSearch } from '@mobile/components/ui/icons';
import type { ResumeMatch as Match } from '@jobbuddy/shared';
import { Button, ErrorNote, FoldSection, Select, Text } from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { useResumeMatch, useResumeMatches } from '@mobile/features/jobs/api';
import { OptimizeResume } from '@mobile/features/jobs/OptimizeResume';
import { useJobResumeList, useOptimizeResume, useResumePrompt } from '@mobile/features/resumes/api';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import { radius, spacing, useTheme, type Colors } from '@mobile/theme';

const IMPORTANCE_COLOR: Record<Match['gaps'][number]['importance'], keyof Colors> = {
  high: 'danger',
  medium: 'fitReview',
  low: 'textDim',
};

const scoreColor = (score: number): keyof Colors =>
  score >= 75 ? 'fitQualified' : score >= 50 ? 'fitReview' : 'danger';

/** What the check found; its score is in the section's row. */
function Result({ match }: { match: Match }) {
  const { colors } = useTheme();
  return (
    <View style={styles.gap}>
      <Text variant="small">{match.summary}</Text>
      <Text variant="caption" color="textDim">
        {tx('jobTools.checkedAt', { when: dayTime(match.checkedAt) })}
      </Text>

      {match.gaps.length ? (
        <View>
          <Text variant="smallMedium">{tx('jobTools.gaps')}</Text>
          {match.gaps.map((g, i) => (
            <View key={i} style={[styles.item, { borderBottomColor: colors.border }]}>
              <View style={styles.gapHead}>
                <Text variant="smallMedium" style={styles.flex}>
                  {g.item}
                </Text>
                <Text variant="caption" color={IMPORTANCE_COLOR[g.importance]}>
                  {tx(`jobTools.importance.${g.importance}`)}
                </Text>
              </View>
              {g.why ? (
                <Text variant="caption" color="textDim">
                  {tx('jobTools.why')}: {g.why}
                </Text>
              ) : null}
              {g.fix ? (
                <Text variant="caption">
                  {tx('jobTools.fix')}: {g.fix}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {match.missingKeywords.length ? (
        <View style={styles.gap}>
          <Text variant="smallMedium">{tx('jobTools.keywords')}</Text>
          <View style={styles.chips}>
            {match.missingKeywords.map(k => (
              <View key={k} style={[styles.chip, { borderColor: colors.input }]}>
                <Text variant="caption" color="textDim">
                  {k}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {match.strengths.length ? (
        <View style={styles.gap}>
          <Text variant="smallMedium">{tx('jobTools.strengths')}</Text>
          <View style={styles.chips}>
            {match.strengths.map(k => (
              <View key={k} style={[styles.chip, { backgroundColor: colors.accent, borderColor: colors.accent }]}>
                <Text variant="caption" color="onAccent">
                  {k}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** AI reads one resume against this posting, lists what to add or change, and can write it anew for the job. */
export function ResumeMatch({ jobId }: { jobId: string }) {
  const { data: settings } = useSettings();
  const { options, preferredId } = useJobResumeList(jobId);
  const run = useResumeMatch(jobId);
  const optimize = useOptimizeResume(jobId);
  const ask = useResumePrompt(jobId);
  // the last successful check per resume, saved on the server
  const { data: saved } = useResumeMatches(jobId);
  const [picked, setPicked] = useState<string | null>(null);

  const aiOn = !!settings?.ai.enabled;
  // open on the resume checked last, else the one this job uses; a picked one may have been deleted since
  const exists = (id: string | null | undefined) => options.some(o => o.value === id);
  const lastChecked = saved?.find(m => exists(m.resumeId))?.resumeId;
  const resumeId = [picked, lastChecked, preferredId].find(exists) ?? null;
  const result = saved?.find(m => m.resumeId === resumeId);

  const check = () => {
    if (!resumeId) return;
    setPicked(resumeId); // stays picked when a resume written from it becomes the job's
    run.mutate(resumeId);
  };

  const working = run.isPending
    ? tx('jobTools.matchRunning')
    : optimize.isPending
      ? tx('jobResume.optimizing')
      : ask.isPending
        ? tx('jobResume.promptWriting')
        : null;
  return (
    <FoldSection
      title={tx('jobTools.matchTitle')}
      summary={
        working ??
        (result
          ? tx('jobTools.matchScore', { score: result.score })
          : aiOn && resumeId
            ? tx('jobTools.notChecked')
            : undefined)
      }
      summaryColor={result && !working ? scoreColor(result.score) : 'textDim'}
    >
      {settings && !aiOn ? (
        <Text variant="small" color="textDim">
          {tx('jobTools.matchAiOff')}
        </Text>
      ) : null}
      {!options.length ? (
        aiOn ? (
          <Text variant="small" color="textDim">
            {tx('jobTools.matchNoResumes')}
          </Text>
        ) : null
      ) : (
        <View style={styles.gap}>
          {aiOn && !result ? (
            <Text variant="small" color="textDim">
              {tx('jobTools.matchHint')}
            </Text>
          ) : null}
          {options.length > 1 ? (
            <Select
              label={tx('jobTools.matchPick')}
              value={resumeId ?? undefined}
              onChange={id => {
                setPicked(id);
                run.reset();
                optimize.reset();
                ask.reset();
              }}
              options={options}
            />
          ) : null}
          {aiOn ? (
            <Button
              label={
                run.isPending
                  ? tx('jobTools.matchRunning')
                  : result
                    ? tx('jobTools.matchRunAgain')
                    : tx('jobTools.matchRun')
              }
              icon={FileSearch}
              variant="outline"
              busy={run.isPending}
              onPress={check}
            />
          ) : null}
          <ErrorNote error={run.error} />
          {result ? <Result match={result} /> : null}
          {/* after a check; without an AI the prompt for another one is all there is */}
          {resumeId && (result || optimize.data || ask.data || (settings && !aiOn)) ? (
            <OptimizeResume jobId={jobId} resumeId={resumeId} aiOn={aiOn} optimize={optimize} ask={ask} />
          ) : null}
        </View>
      )}
    </FoldSection>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.xs },
  gapHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  item: { gap: 2, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.sm, borderWidth: 1, paddingHorizontal: spacing.xs, paddingVertical: 2 },
});
