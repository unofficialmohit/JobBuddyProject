import { memo, useCallback, useRef, useState } from 'react';
import { FlatList, Platform, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { toast } from '@mobile/lib/toast';
import { Copy, Share2, Trash2 } from '@mobile/components/ui/icons';
import { logsAsText, type LogLevel, type LogLine } from '@jobbuddy/shared';
import { errorMessage } from '@mobile/api/client';
import { Button, EmptyState, Screen, Text } from '@mobile/components/ui';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { useRuntimeLogs } from '@mobile/features/settings/system/api';
import { shareLogsPdf } from '@mobile/features/settings/system/logsPdf';
import { tx } from '@mobile/i18n';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, type Colors, useTheme } from '@mobile/theme';

const LEVEL_COLOR: Record<LogLevel, keyof Colors> = { info: 'text', warn: 'stateQueued', error: 'stateBounced' };
const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
/** within this many points of the bottom counts as "reading the newest line" */
const FOLLOW_SLACK = 48;
/** Android's clipboard refuses more than about 1 MB; the newest lines matter most */
const COPY_CHARS = 200_000;

/** Memoised: new lines come every 2 s, and the hundreds already shown never change. */
const LogRow = memo(function LogRow({ line }: { line: LogLine }) {
  const { colors } = useTheme();
  return (
    <Text selectable style={[styles.line, { color: colors[LEVEL_COLOR[line.level]] }]}>
      <Text style={[styles.line, { color: colors.textDim }]}>{line.at.slice(11, 19)} </Text>
      {line.message}
    </Text>
  );
});

/** Everything one runtime logged since it started, newest at the bottom, following new lines live. */
export function RuntimeLogsScreen({ navigation, route }: AppScreen<'RuntimeLogs'>) {
  const { runtime } = route.params;
  const { colors } = useTheme();
  const { lines, phase, clear } = useRuntimeLogs(runtime);
  const [busy, setBusy] = useState<'clear' | 'pdf' | null>(null);
  const list = useRef<FlatList<LogLine>>(null);
  const following = useRef(true);
  const name = tx(runtime === 'node' ? 'system.node' : 'system.python');

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    following.current = contentSize.height - contentOffset.y - layoutMeasurement.height < FOLLOW_SLACK;
  };
  const follow = useCallback(() => {
    if (following.current) list.current?.scrollToEnd({ animated: false });
  }, []);

  const copy = () => {
    Clipboard.setString(logsAsText(lines).slice(-COPY_CHARS));
    toast.success(tx('system.copied'));
  };
  const run = async (what: 'clear' | 'pdf', action: () => Promise<void>) => {
    setBusy(what);
    try {
      await action();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  const clearLogs = async () => {
    await clear();
    following.current = true;
    toast.success(tx('system.cleared'));
  };

  const note =
    phase === 'off'
      ? tx('system.off')
      : phase === 'unavailable'
        ? tx('system.unavailable', { name })
        : phase === 'failed'
          ? tx('system.failed')
          : null;

  return (
    <Screen
      preset="fixed"
      header={<BackBar title={tx('system.logsTitle', { name })} onBack={() => leave(navigation)} />}
    >
      <View style={styles.bar}>
        <Text variant="small" color="textDim">
          {tx('system.logsHint')}
        </Text>
        <Text variant="caption" color="textDim" accessibilityLiveRegion="polite">
          {phase === 'live' ? `${tx('system.live')} · ` : ''}
          {tx('system.lines', { count: lines.length })}
        </Text>
        <View style={styles.actions}>
          <Button
            variant="outline"
            size="sm"
            icon={Trash2}
            label={tx('system.clear')}
            onPress={() => void run('clear', clearLogs)}
            busy={busy === 'clear'}
            disabled={!lines.length || busy !== null}
          />
          <Button
            variant="outline"
            size="sm"
            icon={Copy}
            label={tx('system.copy')}
            onPress={copy}
            disabled={!lines.length}
          />
          <Button
            variant="outline"
            size="sm"
            icon={Share2}
            label={tx('system.sharePdf')}
            onPress={() => void run('pdf', () => shareLogsPdf(runtime))}
            busy={busy === 'pdf'}
            disabled={!lines.length || busy !== null}
          />
        </View>
      </View>
      {note ? (
        <Text variant="small" color="textDim" accessibilityLiveRegion="polite">
          {note}
        </Text>
      ) : null}
      {lines.length ? (
        <FlatList
          ref={list}
          style={[styles.box, { backgroundColor: colors.muted, borderColor: colors.border }]}
          contentContainerStyle={styles.boxContent}
          data={lines}
          keyExtractor={l => String(l.seq)}
          onScroll={onScroll}
          scrollEventThrottle={64}
          onContentSizeChange={follow}
          initialNumToRender={40}
          renderItem={({ item }) => <LogRow line={item} />}
        />
      ) : phase === 'loading' ? (
        <Text variant="small" color="textDim">
          {tx('system.loading')}
        </Text>
      ) : phase === 'live' ? (
        <EmptyState title={tx('system.empty')} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.xs, marginBottom: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  box: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md },
  boxContent: { padding: spacing.xs, gap: 2 },
  line: { fontFamily: MONO, fontSize: 12, lineHeight: 17 },
});
