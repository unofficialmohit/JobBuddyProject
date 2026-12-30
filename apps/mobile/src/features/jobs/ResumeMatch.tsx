import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FileSearch } from 'lucide-react-native';
import type { ResumeMatch as Match } from '@jobbuddy/shared';
import { Button, ErrorNote, Section, Select, Text } from '@mobile/components/ui';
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

function Result({ match }: { match: Match }) {
  const { colors } = useTheme();
  const scoreColor: keyof Colors = match.score >= 75 ? 'fitQualified' : match.score >= 50 ? 'fitReview' : 'danger';
  return (
    <View style={styles.gap}>
      <Text variant="heading" color={scoreColor}>
        {tx('jobTools.matchScore', { score: match.score })}
      </Text>
      <Text variant="small">{match.summary}</Text>
      <Text variant="caption" color="textDim">
        {tx('jobTools.checkedAt', { when: dayTime(match.checkedAt) })}
      </Text>

      {match.gaps.length ? (
        <View style={styles.gap}>
          <Text variant="smallMedium">{tx('jobTools.gaps')}</Text>
          {match.gaps.map((g, i) => (
            <View key={i} style={[styles.gap, styles.card, { borderColor: colors.border }]}>
              <View style={styles.gapHead}>
                <Text variant="bodyMedium" style={styles.flex}>
                  {g.item}
                </Text>
                <Text variant="caption" color={IMPORTANCE_COLOR[g.importance]}>
                  {tx(`jobTools.importance.${g.importance}`)}
                </Text>
              </View>
              {g.why ? (
                <Text variant="small" color="textDim">
                  {tx('jobTools.why')}: {g.why}
                </Text>
              ) : null}
              {g.fix ? (
                <Text variant="small">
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
                <Text variant="small" color="textDim">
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
                <Text variant="small" color="onAccent">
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

  return (
    <Section title={tx('jobTools.matchTitle')}>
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
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.xs },
  gapHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    padding: spacing.sm,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.sm, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
});
