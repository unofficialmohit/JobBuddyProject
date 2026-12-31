import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Plus, X } from '@mobile/components/ui/icons';
import { MAX_FOLLOW_UPS, type CampaignView } from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  Field,
  FormFooter,
  IconButton,
  Select,
  SwitchRow,
  Text,
  TextField,
} from '@mobile/components/ui';
import { fieldErrors } from '@mobile/api/client';
import { useSettings } from '@mobile/features/account/api';
import { useResumes } from '@mobile/features/resumes/api';
import { useSaveCampaign, useTemplates } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import { formError } from '@mobile/lib/form';
import { spacing } from '@mobile/theme';

type Props = {
  campaign?: CampaignView;
  onSaved: (c: CampaignView) => void;
  onOpenTemplates: () => void;
  onOpenSendingRules: () => void;
};

export function CampaignForm({ campaign, onSaved, onOpenTemplates, onOpenSendingRules }: Props) {
  const { data: templates } = useTemplates();
  const { data: settings } = useSettings();
  const { data: resumes } = useResumes();
  const save = useSaveCampaign();
  const initials = templates?.filter(t => t.kind === 'initial') ?? [];
  const followUps = templates?.filter(t => t.kind === 'follow_up') ?? [];
  const aiOn = !!settings?.ai.enabled;
  const gaps = settings?.sending.followUps.length ?? 0;

  const [name, setName] = useState(campaign?.name ?? '');
  const [templateId, setTemplateId] = useState(campaign?.templateId ?? '');
  // a new campaign starts with one follow-up per gap in the sending rules, until the list is edited
  const [edited, setEdited] = useState<string[] | null>(campaign?.followUpTemplateIds ?? null);
  const followUpIds =
    edited ??
    (followUps.length
      ? Array.from(
          { length: Math.min(gaps, MAX_FOLLOW_UPS) },
          (_, i) => followUps[Math.min(i, followUps.length - 1)]?.id ?? '',
        )
      : []);
  const [attachResume, setAttachResume] = useState(campaign?.attachResume ?? true);
  // '' means no pick of its own: the campaign follows the default resume
  const [resumeId, setResumeId] = useState(campaign?.resumeId ?? '');
  const [useAi, setUseAi] = useState(campaign?.useAi ?? aiOn);
  const errors = fieldErrors(save.error);
  const firstTemplate = templateId || initials[0]?.id || '';

  const submit = () => {
    const input = {
      name: name.trim(),
      templateId: firstTemplate,
      followUpTemplateIds: followUpIds,
      attachResume,
      resumeId: attachResume && resumeId && resumes?.some(r => r.id === resumeId) ? resumeId : null,
      useAi: useAi && aiOn,
    };
    save.mutate(campaign ? { id: campaign.id, input } : { input }, { onSuccess: onSaved });
  };

  if (templates && !initials.length) {
    return (
      <EmptyState
        title={tx('campaign.noTemplatesTitle')}
        body={tx('campaign.noTemplatesBody')}
        action={<Button variant="outline" label={tx('campaign.goTemplates')} onPress={onOpenTemplates} />}
      />
    );
  }

  const options = (list: typeof initials) => list.map(t => ({ value: t.id, label: t.name }));
  return (
    <View style={styles.form}>
      <TextField
        label={tx('campaign.name')}
        placeholder={tx('placeholders.campaignName')}
        hint={tx('campaign.nameHint')}
        error={errors.name}
        value={name}
        onChangeText={setName}
        maxLength={80}
      />
      <Select
        label={tx('campaign.firstEmail')}
        value={firstTemplate || undefined}
        options={options(initials)}
        onChange={setTemplateId}
        error={errors.templateId}
      />
      <Field
        label={tx('campaign.followUps')}
        error={errors.followUpTemplateIds}
        hint={followUpIds.length > gaps ? undefined : tx('campaign.followUpsHint')}
      >
        <View style={styles.form}>
          {followUpIds.length > gaps ? (
            <View style={styles.tight}>
              <Text variant="caption" color="textDim">
                {tx('campaign.followUpsTooMany', { gaps })}
              </Text>
              <Button
                variant="ghost"
                size="sm"
                label={tx('campaign.changeRules')}
                onPress={onOpenSendingRules}
                style={styles.start}
              />
            </View>
          ) : null}
          {followUpIds.map((id, i) => (
            <View key={i} style={styles.followUp}>
              <View style={styles.flex}>
                <Select
                  label={tx('campaign.followUpN', { n: i + 1 })}
                  value={id || undefined}
                  options={options(followUps)}
                  onChange={v => setEdited(followUpIds.map((x, j) => (j === i ? v : x)))}
                />
              </View>
              <IconButton
                icon={X}
                label={tx('campaign.removeFollowUp', { n: i + 1 })}
                onPress={() => setEdited(followUpIds.filter((_, j) => j !== i))}
              />
            </View>
          ))}
          {followUpIds.length < MAX_FOLLOW_UPS && followUps.length ? (
            <Button
              variant="outline"
              size="sm"
              icon={Plus}
              label={tx('campaign.addFollowUp')}
              onPress={() =>
                setEdited([...followUpIds, followUps[Math.min(followUpIds.length, followUps.length - 1)]?.id ?? ''])
              }
              style={styles.start}
            />
          ) : null}
        </View>
      </Field>
      <SwitchRow
        label={tx('campaign.attachResume')}
        hint={tx('campaign.attachResumeHint')}
        value={attachResume}
        onChange={setAttachResume}
      />
      {attachResume && resumes?.length ? (
        <Select
          label={tx('resumes.pickerLabel')}
          hint={tx('resumes.pickerHint')}
          value={resumeId || resumes.find(r => r.isDefault)?.id}
          options={resumes.map(r => ({
            value: r.id,
            label: r.isDefault ? tx('resumes.pickerDefault', { name: r.name }) : r.name,
          }))}
          onChange={setResumeId}
          error={errors.resumeId}
        />
      ) : null}
      {attachResume && resumes && !resumes.length ? (
        <Text variant="caption" color="textDim">
          {tx('resumes.pickerNone')}
        </Text>
      ) : null}
      <SwitchRow
        label={tx('campaign.useAi')}
        hint={aiOn ? tx('campaign.useAiOn') : tx('campaign.useAiOff')}
        value={useAi && aiOn}
        onChange={setUseAi}
        disabled={!aiOn}
      />
      <FormFooter
        label={save.isPending ? tx('campaign.saving') : campaign ? tx('campaign.save') : tx('campaign.create')}
        onSubmit={submit}
        busy={save.isPending}
        disabled={!name.trim() || !firstTemplate}
        error={formError(save.error)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  tight: { gap: 2 },
  start: { alignSelf: 'flex-start' },
  followUp: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xxs },
  flex: { flex: 1 },
});
