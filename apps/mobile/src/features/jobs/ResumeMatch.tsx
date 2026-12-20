import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FileSearch } from 'lucide-react-native';
import type { ResumeMatch as Match } from '@jobbuddy/shared';
import { Button, ErrorNote, Section, Select, Text } from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { useResumeMatch, useResumeMatches } from '@mobile/features/jobs/api';
import { useResumes } from '@mobile/features/resumes/api';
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

/** AI reads one resume against this posting and lists what to add or change, so it can be tailored per job. */
export function ResumeMatch({ jobId }: { jobId: string }) {
  const { data: settings } = useSettings();
  const { data: resumes } = useResumes();
  const run = useResumeMatch(jobId);
  // the last successful check per resume, saved on the server
  const { data: saved } = useResumeMatches(jobId);
  const [picked, setPicked] = useState<string | null>(null);

  const aiOn = !!settings?.ai.enabled;
  const list = resumes ?? [];
  // open on the resume checked last, else the default one
  const resumeId =
    picked ??
    (saved?.[0] && list.some(r => r.id === saved[0]!.resumeId) ? saved[0].resumeId : null) ??
    list.find(r => r.isDefault)?.id ??
    list[0]?.id ??
    null;
  const result = saved?.find(m => m.resumeId === resumeId);

  const check = () => {
    if (resumeId) run.mutate(resumeId);
  };

  return (
    <Section title={tx('jobTools.matchTitle')}>
      {!aiOn ? (
        <Text variant="small" color="textDim">
          {tx('jobTools.matchAiOff')}
        </Text>
      ) : !list.length ? (
        <Text variant="small" color="textDim">
          {tx('jobTools.matchNoResumes')}
        </Text>
      ) : (
        <View style={styles.gap}>
          {!result ? (
            <Text variant="small" color="textDim">
              {tx('jobTools.matchHint')}
            </Text>
          ) : null}
          {list.length > 1 ? (
            <Select
              label={tx('jobTools.matchPick')}
              value={resumeId ?? undefined}
              onChange={id => {
                setPicked(id);
                run.reset();
              }}
              options={list.map(r => ({ value: r.id, label: r.name || r.fileName }))}
            />
          ) : null}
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
          <ErrorNote error={run.error} />
          {result ? <Result match={result} /> : null}
        </View>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  gap: { gap: spacing.xs },
  gapHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: radius.sm, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
});
