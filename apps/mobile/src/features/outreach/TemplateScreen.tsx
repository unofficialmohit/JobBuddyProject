import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, StyleSheet, type TextInput, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import {
  TEMPLATE_VARIABLES,
  unknownVariables,
  type TemplateKind,
  type TemplateVariable,
  type TemplateView,
} from '@jobbuddy/shared';
import { fieldErrors } from '@mobile/api/client';
import {
  Button,
  EmptyState,
  ErrorNote,
  Field,
  ListSkeleton,
  Screen,
  Segmented,
  Text,
  TextField,
  Touchable,
} from '@mobile/components/ui';
import { useDeleteTemplate, useSaveTemplate, useTemplates } from '@mobile/features/outreach/api';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';

type Draft = { id?: string; name: string; kind: TemplateKind; subject: string; body: string };
const KINDS = ['initial', 'follow_up'] as const;
const VARIABLES = Object.keys(TEMPLATE_VARIABLES) as TemplateVariable[];
const blank: Draft = { name: '', kind: 'initial', subject: '', body: 'Hi {{firstName}},\n\n' };

/** The text with each variable replaced by its sample value. */
function preview(text: string): string {
  return text.replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (whole, name: string) =>
    name in TEMPLATE_VARIABLES ? tx(`template.sample.${name}`) : whole,
  );
}

function Editor({
  initial,
  onSaved,
  onDeleted,
  onBack,
}: {
  initial: Draft;
  onSaved: (t: TemplateView) => void;
  onDeleted: () => void;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  const save = useSaveTemplate();
  const remove = useDeleteTemplate();
  const [draft, setDraft] = useState(initial);
  const [sel, setSel] = useState({ start: initial.body.length, end: initial.body.length });
  const [hint, setHint] = useState<string | null>(null);
  const bodyRef = useRef<ComponentRef<typeof TextInput>>(null);
  const errors = fieldErrors(save.error);
  const unknown = useMemo(() => unknownVariables(`${draft.subject}\n${draft.body}`), [draft.subject, draft.body]);
  const dirty =
    draft.name !== initial.name ||
    draft.kind !== initial.kind ||
    draft.subject !== initial.subject ||
    draft.body !== initial.body;

  const insert = (name: TemplateVariable) => {
    const token = `{{${name}}}`;
    const at = sel.start;
    setDraft(d => ({ ...d, body: d.body.slice(0, sel.start) + token + d.body.slice(sel.end) }));
    const end = at + token.length;
    setSel({ start: end, end });
    setHint(`${token}: ${TEMPLATE_VARIABLES[name]}`);
    bodyRef.current?.focus();
  };

  const submit = () =>
    save.mutate(
      { id: draft.id, input: { name: draft.name, kind: draft.kind, subject: draft.subject, body: draft.body } },
      {
        onSuccess: t => {
          toast.success(tx('template.saved'));
          onSaved(t);
        },
      },
    );

  const confirmDelete = (id: string) =>
    Alert.alert(tx('template.deleteTitle', { name: draft.name }), tx('template.deleteBody'), [
      { text: tx('template.keep'), style: 'cancel' },
      {
        text: tx('template.delete'),
        style: 'destructive',
        onPress: () =>
          remove.mutate(id, {
            onSuccess: () => {
              toast.success(tx('template.deleted'));
              onDeleted();
            },
          }),
      },
    ]);

  const labels = { initial: tx('template.kind.initial'), follow_up: tx('template.kind.follow_up') };
  const footer = (
    <>
      {draft.id ? (
        <Button
          variant="ghost"
          label={tx('template.delete')}
          onPress={() => confirmDelete(draft.id as string)}
          busy={remove.isPending}
        />
      ) : null}
      <Button
        label={save.isPending ? tx('template.saving') : draft.id ? tx('template.save') : tx('template.create')}
        onPress={submit}
        busy={save.isPending}
        disabled={!dirty || !!unknown.length || !draft.name.trim() || !draft.body.trim()}
      />
    </>
  );

  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
      footer={footer}
      header={<BackBar title={draft.id ? tx('template.editTitle') : tx('template.newTitle')} onBack={onBack} />}
    >
      <View style={styles.form}>
        <TextField
          label={tx('template.name')}
          placeholder={tx('placeholders.templateName')}
          value={draft.name}
          onChangeText={name => setDraft(d => ({ ...d, name }))}
          error={errors.name}
          maxLength={80}
        />
        <Field label={tx('template.usedFor')}>
          <Segmented
            options={KINDS}
            labels={labels}
            value={draft.kind}
            onChange={kind => setDraft(d => ({ ...d, kind }))}
          />
        </Field>
        {draft.kind === 'initial' ? (
          <TextField
            label={tx('template.subject')}
            placeholder={tx('placeholders.subject')}
            value={draft.subject}
            onChangeText={subject => setDraft(d => ({ ...d, subject }))}
            error={errors.subject}
            maxLength={200}
          />
        ) : (
          <Text variant="small" color="textDim">
            {tx('template.followUpNote')}
          </Text>
        )}
        <TextField
          ref={bodyRef}
          label={tx('template.message')}
          placeholder={tx('placeholders.message')}
          multiline
          value={draft.body}
          onChangeText={body => setDraft(d => ({ ...d, body }))}
          selection={sel}
          onSelectionChange={e => setSel(e.nativeEvent.selection)}
          error={
            errors.body ??
            (unknown.length ? tx('template.unknown', { names: unknown.map(v => `{{${v}}}`).join(', ') }) : undefined)
          }
          maxLength={5000}
        />
        <Field label={tx('template.insert')} hint={hint ?? tx('template.insertHint')}>
          <View style={styles.chips}>
            {VARIABLES.map(v => (
              <Touchable
                key={v}
                accessibilityRole="button"
                accessibilityLabel={`${tx('template.insert')} ${v}`}
                onPress={() => insert(v)}
                pressedStyle={{ backgroundColor: colors.muted }}
                style={[styles.chip, { borderColor: colors.input, backgroundColor: colors.card }]}
              >
                <Text variant="small">{`{{${v}}}`}</Text>
              </Touchable>
            ))}
          </View>
        </Field>
        <ErrorNote error={Object.keys(errors).length ? null : (save.error ?? remove.error)} />
        <Field label={tx('template.preview')}>
          <View style={[styles.preview, { borderColor: colors.border, backgroundColor: colors.card }]}>
            <Text variant="bodyMedium" color={draft.kind === 'initial' ? 'text' : 'textDim'}>
              {draft.kind === 'initial'
                ? preview(draft.subject) || tx('template.previewNoSubject')
                : tx('template.previewFollowUpSubject')}
            </Text>
            <Text>{preview(draft.body)}</Text>
          </View>
        </Field>
      </View>
    </Screen>
  );
}

export function TemplateScreen({ navigation, route }: AppScreen<'Template'>) {
  const id = route.params?.id;
  const { data, isPending } = useTemplates();
  if (!id) {
    return (
      <Editor
        key="new"
        initial={blank}
        onBack={navigation.goBack}
        onSaved={t => navigation.replace('Template', { id: t.id })}
        onDeleted={navigation.goBack}
      />
    );
  }
  if (isPending)
    return (
      <Screen edges={['top', 'bottom']} header={<BackBar title="" onBack={navigation.goBack} />}>
        <ListSkeleton />
      </Screen>
    );
  const t = data?.find(x => x.id === id);
  if (!t) {
    return (
      <Screen edges={['top', 'bottom']} header={<BackBar title={tx('template.notFound')} onBack={navigation.goBack} />}>
        <EmptyState title={tx('template.notFound')} body={tx('template.notFoundBody')} />
      </Screen>
    );
  }
  return (
    <Editor
      key={`${t.id}-${t.updatedAt}`}
      initial={{ id: t.id, name: t.name, kind: t.kind, subject: t.subject, body: t.body }}
      onBack={navigation.goBack}
      onSaved={() => undefined}
      onDeleted={navigation.goBack}
    />
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: {
    minHeight: 40,
    borderWidth: 1,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
  },
  preview: { borderWidth: 1, borderRadius: radius.lg, borderCurve: 'continuous', padding: spacing.md, gap: spacing.sm },
});
