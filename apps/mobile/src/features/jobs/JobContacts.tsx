import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Search, UserPlus } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import { type ContactView, contactInputSchema, splitCompanyInboxes } from '@jobbuddy/shared';
import { Button, ErrorNote, FoldSection, Skeleton, Text, TextField } from '@mobile/components/ui';
import { useAddContact } from '@mobile/features/contacts/api';
import { ContactSheet } from '@mobile/features/contacts/ContactSheet';
import { useDiscoverContacts, useJobContacts, useJobEmailed, useLookupProgress } from '@mobile/features/jobs/api';
import { tx } from '@mobile/i18n';
import { mergedErrors, zodErrors } from '@mobile/lib/form';
import { num } from '@mobile/lib/format';
import { radius, spacing, useTheme } from '@mobile/theme';

function AddContact({ company, onDone }: { company: string; onDone: () => void }) {
  const add = useAddContact();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});

  const submit = () => {
    const checked = contactInputSchema.safeParse({
      email: email.trim(),
      name: name.trim() || undefined,
      role: role.trim() || undefined,
      company,
    });
    setLocal(zodErrors(checked.error));
    if (!checked.success) return toast.error(tx('common.checkFields'));
    add.mutate(checked.data, {
      onSuccess: () => {
        toast.success(tx('jobDetail.contacts.added'));
        onDone();
      },
    });
  };
  const e = mergedErrors(local, add.error);
  return (
    <View style={styles.form}>
      <TextField
        label={tx('jobDetail.contacts.email')}
        placeholder={tx('placeholders.email')}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        error={e.email}
      />
      <TextField
        label={tx('jobDetail.contacts.name')}
        placeholder={tx('placeholders.personName')}
        optional
        value={name}
        onChangeText={setName}
        error={e.name}
      />
      <TextField
        label={tx('jobDetail.contacts.role')}
        placeholder={tx('placeholders.personRole')}
        optional
        value={role}
        onChangeText={setRole}
        error={e.role}
      />
      <ErrorNote error={Object.keys(e).length ? null : add.error} />
      <View style={styles.buttons}>
        <Button
          label={add.isPending ? tx('jobDetail.contacts.saving') : tx('jobDetail.contacts.save')}
          onPress={submit}
          busy={add.isPending}
        />
        <Button label={tx('jobDetail.contacts.cancel')} variant="ghost" onPress={onDone} />
      </View>
    </View>
  );
}

/** Shared mailboxes (hr@, careers@ … sales@, support@) the mail server confirmed or the company published. */
function CompanyInboxes({ inboxes }: { inboxes: ContactView[] }) {
  const { colors } = useTheme();
  return (
    <View style={styles.inboxes}>
      <Text variant="small" color="textDim">
        {tx('jobDetail.contacts.companyInboxes')}
      </Text>
      {inboxes.map(c => (
        <View key={c.id} style={[styles.contact, { borderBottomColor: colors.border }]}>
          <Text variant="smallMedium" numberOfLines={1}>
            {c.email}
          </Text>
          <Text variant="caption" color="textDim">
            {c.verified ? tx('jobDetail.contacts.verifiedInbox') : tx('jobDetail.contacts.seenOnSite')}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Contacts shown before "Show more". */
const SHOWN = 2;

/** The company's hiring contacts, best first, with a button to look for more. */
export function JobContacts({ jobId, company }: { jobId: string; company: string }) {
  const { data: contacts, isPending, error } = useJobContacts(jobId);
  const discover = useDiscoverContacts();
  const { step: checking, watch } = useLookupProgress(jobId);
  const [adding, setAdding] = useState(false);
  const [all, setAll] = useState(false);
  const { colors } = useTheme();
  const { data: emailed } = useJobEmailed(jobId);
  const emailedAt = new Set(emailed?.map(e => e.email) ?? []);
  const { others, inboxes } = splitCompanyInboxes(contacts ?? []);
  // the best two show at first (people before company inboxes); the rest behind "Show more"
  const total = others.length + inboxes.length;
  const shownPeople = all ? others : others.slice(0, SHOWN);
  const shownInboxes = all ? inboxes : inboxes.slice(0, Math.max(0, SHOWN - shownPeople.length));
  const steps = discover.data?.steps.filter(s => s.status !== 'skipped') ?? [];

  return (
    <FoldSection
      title={tx('jobDetail.contacts.title')}
      summary={discover.isPending ? tx('jobDetail.contacts.looking') : contacts ? num(total) : undefined}
    >
      {isPending ? (
        <Skeleton height={56} />
      ) : error ? (
        <ErrorNote error={error} />
      ) : contacts?.length ? (
        <View style={styles.list}>
          {shownPeople.map(c => (
            <View key={c.id} style={[styles.contact, { borderBottomColor: colors.border }]}>
              <View style={styles.nameRow}>
                <Text variant="smallMedium" numberOfLines={1} style={styles.shrink}>
                  {c.name ?? c.email}
                  {c.role ? (
                    <Text variant="small" color="textDim">
                      {` · ${c.role}`}
                    </Text>
                  ) : null}
                </Text>
                {emailedAt.has(c.email) ? (
                  <View style={[styles.badge, { backgroundColor: colors.fitReview }]}>
                    <Text variant="caption" color="onPrimary" numberOfLines={1}>
                      {tx('jobTools.alreadyEmailed')}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text variant="caption" color="textDim" numberOfLines={2}>
                {c.name ? `${c.email} · ` : ''}
                {tx(`jobDetail.contacts.confidence.${c.confidence}`)}
                {c.verified ? tx('jobDetail.contacts.verified') : ''} · {tx(`jobDetail.contacts.source.${c.source}`)}
              </Text>
            </View>
          ))}
          {shownInboxes.length ? <CompanyInboxes inboxes={shownInboxes} /> : null}
          {total > SHOWN ? (
            <View style={styles.addRow}>
              <Button
                label={all ? tx('jobDetail.showLess') : tx('jobTools.showMoreCount', { n: total - SHOWN })}
                variant="ghost"
                size="sm"
                onPress={() => setAll(v => !v)}
              />
            </View>
          ) : null}
        </View>
      ) : (
        <Text variant="small" color="textDim">
          {tx('jobDetail.contacts.none')}
        </Text>
      )}
      {discover.isPending && checking ? (
        <Text variant="small" color="primary" accessibilityLiveRegion="polite">
          {tx('jobDetail.contacts.checking', { source: tx(`jobDetail.contacts.source.${checking}`) })}
        </Text>
      ) : null}
      {steps.length ? (
        <Text variant="small" color="textDim">
          {tx('jobDetail.contacts.lastSearch', {
            steps: steps
              .map(s =>
                tx('jobDetail.contacts.stepStatus', {
                  source: tx(`jobDetail.contacts.source.${s.step}`),
                  status: `${tx(`jobDetail.contacts.stepState.${s.status}`)}${s.found ? ` (${s.found})` : ''}`,
                }),
              )
              .join(' · '),
          })}
        </Text>
      ) : null}
      <ErrorNote error={discover.error} />
      {/* a sheet, not inline: on Android the page's pull-to-refresh breaks keyboard scrolling for inline fields */}
      <ContactSheet visible={adding} title={tx('jobDetail.contacts.addTitle')} onClose={() => setAdding(false)}>
        {adding ? <AddContact company={company} onDone={() => setAdding(false)} /> : null}
      </ContactSheet>
      <View style={styles.buttons}>
        <Button
          label={
            discover.isPending
              ? tx('jobDetail.contacts.looking')
              : contacts?.length
                ? tx('jobDetail.contacts.findAgain')
                : tx('jobDetail.contacts.find')
          }
          icon={Search}
          variant="outline"
          size="sm"
          busy={discover.isPending}
          onPress={() => {
            watch();
            discover.mutate({ jobId });
          }}
        />
        <Button
          label={tx('jobDetail.contacts.add')}
          icon={UserPlus}
          variant="outline"
          size="sm"
          onPress={() => setAdding(true)}
        />
      </View>
    </FoldSection>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xxs },
  inboxes: { gap: spacing.xxs, paddingTop: spacing.xs },
  contact: { paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  shrink: { flexShrink: 1 },
  badge: { borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  addRow: { alignItems: 'flex-start' },
  form: { gap: spacing.sm },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
});
