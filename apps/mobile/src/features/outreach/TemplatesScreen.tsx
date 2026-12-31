import { RefreshControl, StyleSheet } from 'react-native';
import { NotebookText, Plus } from '@mobile/components/ui/icons';
import type { TemplateView } from '@jobbuddy/shared';
import {
  BackBar,
  Button,
  EmptyState,
  IconButton,
  List,
  ListNote,
  ListSkeleton,
  LoadError,
  Row,
  Screen,
  Text,
} from '@mobile/components/ui';
import { useTemplates } from '@mobile/features/outreach/api';
import { tx } from '@mobile/i18n';
import type { AppScreen } from '@mobile/navigation/types';
import { spacing, useTheme } from '@mobile/theme';
import { usePullRefresh } from '@mobile/hooks/usePullRefresh';

type Item = { type: 'head'; key: string; title: string } | { type: 'tpl'; key: string; t: TemplateView };

export function TemplatesScreen({ navigation }: AppScreen<'Templates'>) {
  const { colors } = useTheme();
  const { data, isPending, error, refetch } = useTemplates();
  const pull = usePullRefresh(refetch);
  const items: Item[] = [];
  for (const [kind, title] of [
    ['initial', tx('templates.initialHead')],
    ['follow_up', tx('templates.followUpHead')],
  ] as const) {
    const list = data?.filter(t => t.kind === kind) ?? [];
    if (!list.length) continue;
    items.push({ type: 'head', key: `h-${kind}`, title });
    for (const t of list) items.push({ type: 'tpl', key: t.id, t });
  }
  const create = () => navigation.navigate('Template', {});

  return (
    <Screen
      preset="fixed"
      edges={['top', 'bottom']}
      padded={false}
      header={
        <BackBar
          title={tx('templates.title')}
          onBack={navigation.goBack}
          right={<IconButton icon={Plus} label={tx('templates.newTemplate')} onPress={create} />}
        />
      }
    >
      <List
        data={items}
        keyExtractor={i => i.key}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={pull.isRefreshing}
            onRefresh={pull.onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListFooterComponent={items.length ? <ListNote>{tx('templates.subtitle')}</ListNote> : undefined}
        ListEmptyComponent={
          isPending ? (
            <ListSkeleton />
          ) : error ? (
            <LoadError error={error} onRetry={() => void refetch()} />
          ) : (
            <EmptyState
              icon={NotebookText}
              title={tx('templates.emptyTitle')}
              body={tx('templates.emptyBody')}
              action={<Button label={tx('templates.newTemplate')} onPress={create} />}
            />
          )
        }
        renderItem={({ item }) =>
          item.type === 'head' ? (
            <Text variant="smallMedium" color="textDim" accessibilityRole="header" style={styles.section}>
              {item.title}
            </Text>
          ) : (
            <Row
              onPress={() => navigation.navigate('Template', { id: item.t.id })}
              accessibilityLabel={tx('templates.open', { name: item.t.name })}
            >
              <Text variant="bodyMedium" numberOfLines={1}>
                {item.t.name}
              </Text>
              <Text variant="small" color="textDim" numberOfLines={1}>
                {item.t.kind === 'initial'
                  ? item.t.subject || tx('templates.noSubject')
                  : item.t.body.replace(/\s+/g, ' ')}
              </Text>
            </Row>
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md, paddingBottom: spacing.xxl },
  section: { marginTop: spacing.lg },
});
