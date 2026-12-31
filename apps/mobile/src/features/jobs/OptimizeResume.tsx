import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { toast } from '@mobile/lib/toast';
import type { JobResume } from '@jobbuddy/shared';
import { askFirst, Button, ErrorNote, GlassGroup, PressableGlass, Text } from '@mobile/components/ui';
import { useJobResume, type useOptimizeResume, type useResumePrompt } from '@mobile/features/resumes/api';
import { ResumeFileButtons } from '@mobile/features/resumes/ResumeFileButtons';
import { ResumeNotesList } from '@mobile/features/resumes/ResumeNotesList';
import { UploadJobResume } from '@mobile/features/resumes/UploadJobResume';
import { tx } from '@mobile/i18n';
import { radius, spacing } from '@mobile/theme';

function MadeResume({ own }: { own: NonNullable<JobResume['own']> }) {
  return (
    <View style={styles.part}>
      <View accessibilityLiveRegion="polite">
        <Text variant="bodyMedium">{tx('jobResume.ready')}</Text>
        <Text variant="small" color="textDim">
          {tx('jobResume.readyHelp')}
        </Text>
      </View>
      <Text variant="small">{own.fileName}</Text>
      <GlassGroup style={styles.actions}>
        <ResumeFileButtons resume={own} />
      </GlassGroup>
      {own.notes ? <ResumeNotesList notes={own.notes} /> : null}
    </View>
  );
}

/** A prompt to paste into another AI, and the way back: uploading the PDF it made. */
function OtherAiPrompt({ jobId, prompt, reason }: { jobId: string; prompt: string; reason?: string }) {
  const [whole, setWhole] = useState(false);
  const copy = () => {
    Clipboard.setString(prompt);
    toast.success(tx('jobResume.copied'));
  };
  return (
    <View style={styles.part}>
      {reason ? (
        <View accessibilityLiveRegion="polite">
          <Text variant="bodyMedium">{tx('jobResume.notMade')}</Text>
          <Text variant="small" color="textDim">
            {reason}
          </Text>
        </View>
      ) : null}
      <View>
        <Text variant="smallMedium">{tx('jobResume.promptTitle')}</Text>
        <Text variant="small" color="textDim">
          {tx('jobResume.promptHelp')}
        </Text>
      </View>
      {/* folded to its first lines; a tap shows all of it */}
      <PressableGlass
        sink={1.01}
        accessibilityRole="button"
        accessibilityState={{ expanded: whole }}
        onPress={() => setWhole(v => !v)}
        corner={radius.md}
        glassStyle={styles.prompt}
      >
        <Text variant="caption" numberOfLines={whole ? undefined : 8}>
          {prompt}
        </Text>
      </PressableGlass>
      <Button variant="outline" label={tx('jobResume.copy')} onPress={copy} />
      <UploadJobResume jobId={jobId} />
    </View>
  );
}

/**
 * Has the AI write the picked resume anew for this job, or gives a prompt to do that with another AI: when the
 * user's AI cannot make it, when they ask for it, or when no AI is set up.
 */
export function OptimizeResume({
  jobId,
  resumeId,
  aiOn,
  optimize,
  ask,
}: {
  jobId: string;
  resumeId: string;
  aiOn: boolean;
  /** held by the parent: the new resume changes what is picked there, and the outcome has to stay on screen */
  optimize: ReturnType<typeof useOptimizeResume>;
  ask: ReturnType<typeof useResumePrompt>;
}) {
  const { data: job } = useJobResume(jobId);
  const run = () => {
    ask.reset();
    optimize.mutate(resumeId);
  };
  const start = () => {
    if (!job?.own) return run();
    askFirst({
      title: tx('jobResume.replaceTitle'),
      body: tx('jobResume.replaceBody', { name: job.own.fileName }),
      answers: [{ label: tx('jobResume.replace'), onPress: run }],
    });
  };
  const getPrompt = () => {
    optimize.reset();
    ask.mutate(resumeId);
  };
  const result = optimize.data;
  // only while this job still uses it: another one may have been picked or uploaded since
  const made = result?.made && result.resume.own?.id === job?.chosenId ? result.resume.own : null;

  return (
    <View style={styles.gap}>
      {aiOn ? (
        <Button
          variant="outline"
          label={tx(optimize.isPending ? 'jobResume.optimizing' : 'jobResume.optimize')}
          busy={optimize.isPending}
          disabled={ask.isPending}
          onPress={start}
        />
      ) : null}
      <Button
        variant={aiOn ? 'ghost' : 'outline'}
        label={tx(ask.isPending ? 'jobResume.promptWriting' : 'jobResume.promptButton')}
        busy={ask.isPending}
        disabled={optimize.isPending}
        onPress={getPrompt}
      />
      <Text variant="caption" color="textDim" accessibilityLiveRegion="polite">
        {tx(optimize.isPending ? 'jobResume.slow' : aiOn ? 'jobResume.optimizeHelp' : 'jobResume.promptOnly')}
      </Text>
      <ErrorNote error={optimize.error ?? ask.error} />
      {made ? <MadeResume own={made} /> : null}
      {result && !result.made ? <OtherAiPrompt jobId={jobId} prompt={result.prompt} reason={result.reason} /> : null}
      {ask.data ? <OtherAiPrompt jobId={jobId} prompt={ask.data} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { gap: spacing.xs },
  part: { gap: spacing.sm, paddingTop: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  prompt: { padding: spacing.sm },
});
