import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, type TextInput, View } from 'react-native';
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
  askFirst,
  BackBar,
  Button,
  EmptyState,
  Field,
  FormFooter,
  FormSkeleton,
  GlassGroup,
  PressableGlass,
  Screen,
  Segmented,
  Text,
  TextField,
} from '@mobile/components/ui';
import { useDeleteTemplate, useSaveTemplate, useTemplates } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { formError } from '@mobile/lib/form';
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
    askFirst({
      title: tx('template.deleteTitle', { name: draft.name }),
      body: tx('template.deleteBody'),
      keep: tx('template.keep'),
      answers: [
        {
          label: tx('template.delete'),
          danger: true,
          onPress: () =>
            remove.mutate(id, {
              onSuccess: () => {
                toast.success(tx('template.deleted'));
                onDeleted();
              },
            }),
        },
      ],
    });

  const labels = { initial: tx('template.kind.initial'), follow_up: tx('template.kind.follow_up') };
  return (
    <Screen
      preset="form"
      edges={['top', 'bottom']}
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
          <GlassGroup style={styles.chips}>
            {VARIABLES.map(v => (
              <PressableGlass
                key={v}
                accessibilityRole="button"
                accessibilityLabel={`${tx('template.insert')} ${v}`}
                onPress={() => insert(v)}
                corner={radius.md}
                hitSlop={4}
                glassStyle={styles.chip}
              >
                <Text variant="small">{`{{${v}}}`}</Text>
              </PressableGlass>
            ))}
          </GlassGroup>
        </Field>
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
      <FormFooter
        label={save.isPending ? tx('template.saving') : draft.id ? tx('template.save') : tx('template.create')}
        onSubmit={submit}
        busy={save.isPending}
        disabled={!dirty || !!unknown.length || !draft.name.trim() || !draft.body.trim()}
        error={formError(save.error) ?? remove.error}
      >
        {draft.id ? (
          <Button
            variant="danger"
            label={tx('template.delete')}
            onPress={() => confirmDelete(draft.id as string)}
            busy={remove.isPending}
          />
        ) : null}
      </FormFooter>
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
        <FormSkeleton />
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
  chip: { minHeight: 40, paddingHorizontal: spacing.sm, justifyContent: 'center' },
  preview: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    borderCurve: 'continuous',
    padding: spacing.md,
    gap: spacing.sm,
  },
});
