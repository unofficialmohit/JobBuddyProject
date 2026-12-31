import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, RefreshControl, StyleSheet, View } from 'react-native';
import { Trash2, Upload } from '@mobile/components/ui/icons';
import { toast } from '@mobile/lib/toast';
import type { ContactView } from '@jobbuddy/shared';
import {
  Button,
  EmptyState,
  ErrorNote,
  IconButton,
  List,
  ListSkeleton,
  Row,
  RowGap,
  Screen,
  Text,
  TextField,
} from '@mobile/components/ui';
import { AddContact } from '@mobile/features/contacts/AddContact';
import { ImportContacts } from '@mobile/features/contacts/ImportContacts';
import { useContacts, useDeleteContact } from '@mobile/features/contacts/api';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { tx } from '@mobile/i18n';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing, useTheme } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';

/** Memoised: typing in the search field redraws the screen for every letter, and the rows have not changed. */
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
            {c.name ?? tx('contacts.noName')}
          </Text>
          {c.role ? (
            <Text variant="small" color="textDim" numberOfLines={1}>
              {c.role}
            </Text>
          ) : null}
          <Text variant="small" numberOfLines={1}>
            {c.email}
          </Text>
          <Text variant="caption" color="textDim" numberOfLines={1}>
            {c.company}
          </Text>
          <Text variant="caption" color="textDim" numberOfLines={1}>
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
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [sheet, setSheet] = useState<'add' | 'import' | null>(null);
  const contacts = useContacts(q);
  const pull = usePullRefresh(contacts.refetch);
  const { mutate: remove, error: removeError } = useDeleteContact();
  const list = useMemo(() => contacts.data?.pages.flatMap(p => p.contacts) ?? [], [contacts.data]);

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);

  const confirmDelete = useCallback(
    (c: ContactView) => {
      const name = c.name ?? c.email;
      Alert.alert(tx('contacts.deleteTitle', { name }), tx('contacts.deleteBody'), [
        { text: tx('common.cancel'), style: 'cancel' },
        {
          text: tx('template.delete'),
          style: 'destructive',
          onPress: () => remove(c.id, { onSuccess: () => toast.success(tx('contacts.deleted', { name })) }),
        },
      ]);
    },
    [remove],
  );

  const header = (
    <View style={styles.head}>
      <Text variant="small" color="textDim">
        {tx('contacts.subtitle')}
      </Text>
      <TextField
        label={tx('contacts.searchLabel')}
        value={search}
        onChangeText={setSearch}
        placeholder={tx('contacts.searchPlaceholder')}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Button label={tx('contacts.add')} onPress={() => setSheet('add')} block />
        </View>
        <View style={styles.flex}>
          <Button
            variant="outline"
            icon={Upload}
            label={tx('contacts.importCsv')}
            onPress={() => setSheet('import')}
            block
          />
        </View>
      </View>
      {contacts.data ? (
        <Text variant="caption" color="textDim">
          {tx(contacts.hasNextPage ? 'contacts.countMore' : 'contacts.count', { count: list.length })}
        </Text>
      ) : null}
      <ErrorNote error={removeError} />
    </View>
  );

  return (
    <Screen
      preset="fixed"
      edges={['top', 'bottom']}
      padded={false}
      header={<BackBar title={tx('contacts.title')} onBack={navigation.goBack} />}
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
            <View style={styles.head}>
              <ErrorNote error={contacts.error} />
              <Button variant="outline" label={tx('common.retry')} onPress={() => void contacts.refetch()} />
            </View>
          ) : (
            <EmptyState
              title={q ? tx('contacts.emptySearch', { q }) : tx('contacts.emptyTitle')}
              body={q ? undefined : tx('contacts.emptyBody')}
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
            />
          ) : undefined
        }
        ItemSeparatorComponent={RowGap}
        renderItem={({ item }) => <ContactRow contact={item} onDelete={confirmDelete} />}
      />
      <AddContact visible={sheet === 'add'} onClose={() => setSheet(null)} />
      <ImportContacts visible={sheet === 'import'} onClose={() => setSheet(null)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  head: { gap: spacing.sm, marginBottom: spacing.md },
  buttons: { flexDirection: 'row', gap: spacing.xs },
  flex: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
