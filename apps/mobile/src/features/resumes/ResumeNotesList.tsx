import { StyleSheet, View } from 'react-native';
import type { ResumeNotes } from '@jobbuddy/shared';
import { Text } from '@mobile/components/ui';
import { tx } from '@mobile/i18n';
import { radius, spacing, useTheme } from '@mobile/theme';

export const hasNotes = (n: ResumeNotes | null) => !!n && n.changes.length + n.check.length + n.missing.length > 0;

/** What the AI says about the resume it wrote: what to check, what it changed, what the job asks for beyond it. */
export function ResumeNotesList({ notes }: { notes: ResumeNotes }) {
  const { colors } = useTheme();
  const groups = [
    { key: 'check', title: tx('jobResume.check'), items: notes.check, warn: true },
    { key: 'changes', title: tx('jobResume.changes'), items: notes.changes, warn: false },
    { key: 'missing', title: tx('jobResume.missing'), items: notes.missing, warn: false },
  ].filter(g => g.items.length);
  return (
    <View style={styles.groups}>
      {groups.map(g => (
        <View key={g.key} style={[styles.group, g.warn && [styles.warn, { borderColor: colors.fitReview }]]}>
          <Text variant="smallMedium" color={g.warn ? 'fitReview' : 'text'}>
            {g.title}
          </Text>
          {g.items.map((item, i) => (
            <Text key={i} variant="small" color={g.warn ? 'text' : 'textDim'}>
              • {item}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  groups: { gap: spacing.sm },
  group: { gap: spacing.xxs },
  warn: { borderWidth: 1, borderRadius: radius.md, borderCurve: 'continuous', padding: spacing.sm },
});
