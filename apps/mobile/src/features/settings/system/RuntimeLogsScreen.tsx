import { useCallback, useRef } from 'react';
import {
  FlatList,
  Platform,
  Share,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { toast } from 'sonner-native';
import { Copy } from 'lucide-react-native';
import { logsAsText, type LogLevel, type LogLine } from '@jobbuddy/shared';
import { Button, EmptyState, Screen, Text } from '@mobile/components/ui';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { useRuntimeLogs } from '@mobile/features/settings/system/api';
import { tx } from '@mobile/i18n';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, type Colors, useTheme } from '@mobile/theme';

const LEVEL_COLOR: Record<LogLevel, keyof Colors> = { info: 'text', warn: 'stateQueued', error: 'stateBounced' };
const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });
/** within this many points of the bottom counts as "reading the newest line" */
const FOLLOW_SLACK = 48;

/** Everything one runtime logged since it started, newest at the bottom, following new lines live. */
export function RuntimeLogsScreen({ navigation, route }: AppScreen<'RuntimeLogs'>) {
  const { runtime } = route.params;
  const { colors } = useTheme();
  const { lines, phase } = useRuntimeLogs(runtime);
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

  // The system share sheet has "Copy" on both platforms; there is no clipboard module in this build.
  const copy = async () => {
    try {
      await Share.share({ message: logsAsText(lines) });
    } catch {
      toast.error(tx('system.copyFailed'));
    }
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
    <Screen preset="fixed">
      <BackBar
        title={tx('system.logsTitle', { name })}
        subtitle={tx('system.logsHint')}
        onBack={() => leave(navigation)}
      />
      <View style={styles.bar}>
        <Text variant="caption" color="textDim" accessibilityLiveRegion="polite">
          {phase === 'live' ? `${tx('system.live')} · ` : ''}
          {tx('system.lines', { count: lines.length })}
        </Text>
        <Button
          variant="outline"
          icon={Copy}
          label={tx('system.copy')}
          onPress={() => void copy()}
          disabled={!lines.length}
        />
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
          renderItem={({ item }) => (
            <Text selectable style={[styles.line, { color: colors[LEVEL_COLOR[item.level]] }]}>
              <Text style={[styles.line, { color: colors.textDim }]}>{item.at.slice(11, 19)} </Text>
              {item.message}
            </Text>
          )}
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
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  box: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md },
  boxContent: { padding: spacing.xs, gap: 2 },
  line: { fontFamily: MONO, fontSize: 12, lineHeight: 17 },
});
