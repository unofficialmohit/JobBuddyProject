import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Sparkles } from 'lucide-react-native';
import { toast } from 'sonner-native';
import type { ComposeRequest } from '@jobbuddy/shared';
import { Button, ErrorNote, Screen, Select, Text, TextField } from '@mobile/components/ui';
import { useSettings } from '@mobile/features/account/api';
import { BackBar } from '@mobile/features/jobs/BackBar';
import {
  useComposeJobEmail,
  useJob,
  useJobContacts,
  useRephraseEmail,
  useSendJobEmail,
} from '@mobile/features/jobs/api';
import { useTemplates } from '@mobile/features/outreach/api';
import { useResumes } from '@mobile/features/resumes/api';
import { tx } from '@mobile/i18n';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';

const NO_RESUME = 'none';

/**
 * Step 2 of a direct email: the template filled in for the chosen person (their name, the job, the resume), edited
 * here, optionally rephrased by AI, then sent now. Warnings (address or company emailed before) show above the button.
 */
export function SendEmailComposeScreen({ route, navigation }: AppScreen<'SendEmailCompose'>) {
  const { jobId, contactId, to: typed } = route.params;
  const { colors } = useTheme();
  const { data: job } = useJob(jobId);
  const { data: contacts } = useJobContacts(jobId);
  const { data: resumes } = useResumes();
  const { data: templates } = useTemplates();
  const { data: settings } = useSettings();
  const aiOn = !!settings?.ai.enabled;
  const compose = useComposeJobEmail(jobId);
  const rephrase = useRephraseEmail(jobId);
  const send = useSendJobEmail(jobId);

  const contact = contactId ? contacts?.find(c => c.id === contactId) : undefined;
  const to = contactId ? (contact?.email ?? '') : (typed ?? '');
  const initial = templates?.filter(t => t.kind === 'initial') ?? [];
  const defaultResume = resumes?.find(r => r.isDefault)?.id ?? resumes?.[0]?.id ?? NO_RESUME;

  const [resume, setResume] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [aiFallback, setAiFallback] = useState(false);

  const chosenResume = resume || defaultResume;
  const chosenTemplate = templateId || initial[0]?.id || '';

  /** Refills subject, body and warnings for the current picks (a typed edit is replaced). */
  const prefill = (over: { resume?: string; template?: string } = {}) => {
    const res = over.resume ?? chosenResume;
    const tpl = over.template ?? chosenTemplate;
    const req: ComposeRequest = {
      ...(contactId ? { contactId } : { to: typed! }),
      ...(res !== NO_RESUME ? { resumeId: res } : {}),
      ...(tpl ? { templateId: tpl } : {}),
    };
    compose.mutate(req, {
      onSuccess: m => {
        setSubject(m.subject);
        setBody(m.body);
        setWarnings(m.warnings);
        setAiFallback(m.aiFallback);
      },
    });
  };

  // the first prefill, once resumes and templates have loaded
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !resumes || !templates) return;
    started.current = true;
    prefill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumes, templates]);

  const polish = () =>
    rephrase.mutate(
      { subject: subject.trim(), body: body.trim() },
      {
        onSuccess: m => {
          setSubject(m.subject);
          setBody(m.body);
          toast.success(tx('jobTools.rephrased'));
        },
      },
    );

  const submit = () =>
    send.mutate(
      {
        to,
        ...(contactId ? { contactId } : {}),
        subject: subject.trim(),
        body: body.trim(),
        resumeId: chosenResume === NO_RESUME ? null : chosenResume,
      },
      {
        onSuccess: () => {
          toast.success(tx('jobTools.sent'));
          // close both steps, back to the job
          if (navigation.getState().index >= 2) navigation.pop(2);
          else leave(navigation);
        },
      },
    );

  const busy = compose.isPending || rephrase.isPending;
  const ready = !!to && !!subject.trim() && !!body.trim() && !busy;

  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
      contentStyle={styles.page}
      header={<BackBar title={tx('jobTools.composeTitle')} onBack={() => navigation.goBack()} />}
      footer={
        <View style={styles.footer}>
          {warnings.length ? (
            <View style={[styles.warn, { borderColor: colors.fitReview }]}>
              <Text variant="smallMedium" color="fitReview">
                {tx('jobTools.warningTitle')}
              </Text>
              {warnings.map(w => (
                <Text key={w} variant="small">
                  {w}
                </Text>
              ))}
            </View>
          ) : null}
          <Button
            label={send.isPending ? tx('jobTools.sending') : tx('jobTools.sendNowBtn')}
            onPress={submit}
            disabled={!ready}
            busy={send.isPending}
            block
          />
        </View>
      }
    >
      <View style={styles.gap}>
        {job ? (
          <Text variant="bodyMedium">
            {job.title} · {job.company}
          </Text>
        ) : null}
        <Text variant="small" color="textDim">
          {tx('jobTools.toLine', { to: contact?.name ? `${contact.name} <${to}>` : to })}
        </Text>
        <Text variant="caption" color="textDim">
          {tx('jobTools.sendHint')}
        </Text>
      </View>

      <Select
        label={tx('jobTools.attach')}
        value={chosenResume}
        onChange={v => {
          setResume(v);
          prefill({ resume: v });
        }}
        options={[
          ...(resumes ?? []).map(r => ({ value: r.id, label: r.name || r.fileName })),
          { value: NO_RESUME, label: tx('jobTools.noAttachment') },
        ]}
      />
      {initial.length > 1 ? (
        <Select
          label={tx('jobTools.template')}
          value={chosenTemplate}
          onChange={v => {
            setTemplateId(v);
            prefill({ template: v });
          }}
          options={initial.map(t => ({ value: t.id, label: t.name }))}
        />
      ) : null}

      {compose.isPending || compose.error || aiFallback ? (
        <View style={styles.gap}>
          {compose.isPending ? (
            <Text variant="small" color="textDim">
              {tx('jobTools.prefilling')}
            </Text>
          ) : null}
          <ErrorNote error={compose.error} />
          {aiFallback ? (
            <Text variant="caption" color="textDim">
              {tx('jobTools.aiFallback')}
            </Text>
          ) : null}
        </View>
      ) : null}
      <TextField label={tx('jobTools.subject')} value={subject} onChangeText={setSubject} />
      <TextField
        label={tx('jobTools.body')}
        value={body}
        onChangeText={setBody}
        multiline
        textAlignVertical="top"
        style={styles.message}
      />
      {aiOn ? (
        <View style={styles.gap}>
          <Button
            label={rephrase.isPending ? tx('jobTools.rephrasing') : tx('jobTools.rephrase')}
            icon={Sparkles}
            variant="outline"
            onPress={polish}
            disabled={!subject.trim() || !body.trim() || busy}
            busy={rephrase.isPending}
          />
          <ErrorNote error={rephrase.error} />
        </View>
      ) : null}
      <ErrorNote error={send.error} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { gap: spacing.lg, paddingTop: spacing.sm },
  gap: { gap: spacing.xs },
  message: { minHeight: 200 },
  footer: { flex: 1, gap: spacing.xs },
  warn: { borderWidth: 1, borderRadius: radius.md, padding: spacing.sm, gap: 2 },
});
