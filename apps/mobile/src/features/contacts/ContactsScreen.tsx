import { memo, useCallback, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { Plus, Trash2, Users } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import type { ContactView } from '@jobbuddy/shared';
import {
  askFirst,
  BackBar,
  Button,
  EmptyState,
  ErrorNote,
  IconButton,
  List,
  ListSkeleton,
  LoadError,
  Row,
  Screen,
  SearchField,
  Text,
} from '@mobile/components/ui';
import { AddContact } from '@mobile/features/contacts/AddContact';
import { ImportContacts } from '@mobile/features/contacts/ImportContacts';
import { useContacts, useDeleteContact } from '@mobile/features/contacts/api';
import { tx } from '@mobile/i18n';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing, useTheme } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';

/** Memoised: a page of more contacts draws the list again, and the rows above it have not changed. */
const ContactRow = memo(function ContactRow({
  contact: c,
  onDelete,
}: {
  contact: ContactView;
  onDelete: (contact: ContactView) => void;
}) {
  return (
    <Row>
      <View style={styles.item}>
        <View style={styles.flex}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {c.name ?? c.email}
          </Text>
          <Text variant="small" color="textDim" numberOfLines={1}>
            {[c.role, c.company].filter(Boolean).join(' · ')}
          </Text>
          <Text variant="caption" color="textDim" numberOfLines={1}>
            {c.name ? `${c.email} · ` : ''}
            {tx(`contacts.confidence.${c.confidence}`)} · {tx(`contacts.source.${c.source}`)}
            {c.verified ? tx('contacts.verified') : ''}
          </Text>
        </View>
        <IconButton
          icon={Trash2}
          label={tx('contacts.deleteLabel', { name: c.name ?? c.email })}
          onPress={() => onDelete(c)}
        />
      </View>
    </Row>
  );
});

export function ContactsScreen({ navigation }: AppScreen<'Contacts'>) {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<'add' | 'import' | null>(null);
  const contacts = useContacts(q);
  const pull = usePullRefresh(contacts.refetch);
  const { mutate: remove, error: removeError } = useDeleteContact();
  const list = useMemo(() => contacts.data?.pages.flatMap(p => p.contacts) ?? [], [contacts.data]);

  const confirmDelete = useCallback(
    (c: ContactView) => {
      const name = c.name ?? c.email;
      askFirst({
        title: tx('contacts.deleteTitle', { name }),
        body: tx('contacts.deleteBody'),
        answers: [
          {
            label: tx('template.delete'),
            danger: true,
            onPress: () => remove(c.id, { onSuccess: () => toast.success(tx('contacts.deleted', { name })) }),
          },
        ],
      });
    },
    [remove],
  );

  const header = (
    <View style={styles.head}>
      <SearchField
        label={tx('contacts.searchLabel')}
        placeholder={tx('contacts.searchPlaceholder')}
        delay={350}
        onSearch={setQ}
      />
      <View style={styles.line}>
        <Text variant="caption" color="textDim" style={styles.flex}>
          {contacts.data
            ? tx(contacts.hasNextPage ? 'contacts.countMore' : 'contacts.count', { count: list.length })
            : ''}
        </Text>
        <Button
          variant="ghost"
          size="sm"
          edge="right"
          label={tx('contacts.importCsv')}
          onPress={() => setSheet('import')}
        />
      </View>
      <ErrorNote error={removeError} />
    </View>
  );

  return (
    <Screen
      preset="fixed"
      edges={['top', 'bottom']}
      padded={false}
      header={
        <BackBar
          title={tx('contacts.title')}
          onBack={navigation.goBack}
          right={<IconButton icon={Plus} label={tx('contacts.add')} onPress={() => setSheet('add')} />}
        />
      }
    >
      <List
        rows={q ? 'still' : 'fade'} // search results swap at once
        data={list}
        keyExtractor={c => c.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={pull.isRefreshing}
            onRefresh={pull.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        onEndReached={() => {
          if (contacts.hasNextPage && !contacts.isFetchingNextPage) void contacts.fetchNextPage();
        }}
        ListHeaderComponent={header}
        ListEmptyComponent={
          contacts.isPending ? (
            <ListSkeleton />
          ) : contacts.error ? (
            <LoadError error={contacts.error} onRetry={() => void contacts.refetch()} />
          ) : (
            <EmptyState
              icon={q ? undefined : Users}
              title={q ? tx('contacts.emptySearch', { q }) : tx('contacts.emptyTitle')}
              body={q ? undefined : tx('contacts.emptyBody')}
              action={
                q ? undefined : <Button variant="outline" label={tx('contacts.add')} onPress={() => setSheet('add')} />
              }
            />
          )
        }
        ListFooterComponent={
          contacts.hasNextPage ? (
            <Button
              variant="outline"
              label={contacts.isFetchingNextPage ? tx('contacts.loadingMore') : tx('contacts.showMore')}
              onPress={() => void contacts.fetchNextPage()}
              busy={contacts.isFetchingNextPage}
              style={styles.more}
            />
          ) : undefined
        }
        renderItem={({ item }) => <ContactRow contact={item} onDelete={confirmDelete} />}
      />
      <AddContact visible={sheet === 'add'} onClose={() => setSheet(null)} />
      <ImportContacts visible={sheet === 'import'} onClose={() => setSheet(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  head: { gap: spacing.xxs },
  line: { flexDirection: 'row', alignItems: 'center' },
  more: { marginTop: spacing.md },
  flex: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
