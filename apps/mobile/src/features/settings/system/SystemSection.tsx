import { StyleSheet, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { uptimeParts, type Runtime, type SystemStatus } from '@jobbuddy/shared';
import { ChevronRight } from 'lucide-react-native';
import { Row, Section, Text } from '@mobile/components/ui';
import { useSystemStatus } from '@mobile/features/settings/system/api';
import { tx } from '@mobile/i18n';
import type { AppStackParams } from '@mobile/navigation/types';
import { radius, spacing, type Colors, useTheme } from '@mobile/theme';

type Tone = 'up' | 'down' | 'idle';

type Line = { tone: Tone; text: string; state: string };

const DOT: Record<Tone, keyof Colors> = { up: 'stateReplied', down: 'stateBounced', idle: 'stateCancelled' };

const uptime = (ms: number) => {
  const { unit, ...parts } = uptimeParts(ms);
  return tx(`system.uptime${unit}`, parts);
};

const simple = (text: string, tone: Tone): Line => ({ tone, text, state: text });

function nodeLine(status: SystemStatus | undefined, pending: boolean): Line {
  if (!status) return pending ? simple(tx('system.checking'), 'idle') : simple(tx('system.notReachable'), 'down');
  const { node } = status;
  return {
    tone: 'up',
    state: tx('system.running'),
    text: [
      tx('system.running'),
      tx('system.up', { time: uptime(node.uptimeSec * 1000) }),
      tx('system.nodeVersion', { version: node.version }),
      tx('system.memory', { mb: node.memoryMb }),
    ].join(' · '),
  };
}

function pythonLine(status: SystemStatus | undefined, pending: boolean): Line {
  if (!status) return simple(pending ? tx('system.checking') : tx('system.unknown'), 'idle');
  const { python } = status;
  if (python.status === 'off') return simple(tx('system.notConfigured'), 'idle');
  if (python.status === 'down') return simple(tx('system.notReachable'), 'down');
  return {
    tone: 'up',
    state: tx('system.running'),
    text: [
      tx('system.running'),
      python.startedAt ? tx('system.up', { time: uptime(Date.now() - Date.parse(python.startedAt)) }) : null,
      python.version ? tx('system.pythonVersion', { version: python.version }) : null,
      python.workerVersion ? tx('system.worker', { version: python.workerVersion }) : null,
    ]
      .filter(Boolean)
      .join(' · '),
  };
}

/** The bottom of Settings: live status of the Node server and the Python runtime. Tap a row for its logs. */
export function SystemSection() {
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParams>>();
  const { colors } = useTheme();
  const focused = useIsFocused();
  const { data, isPending } = useSystemStatus(focused);

  const rows: { runtime: Runtime; name: string; line: Line }[] = [
    { runtime: 'node', name: tx('system.node'), line: nodeLine(data, isPending) },
    { runtime: 'python', name: tx('system.python'), line: pythonLine(data, isPending) },
  ];

  return (
    <Section title={tx('system.title')}>
      <Text variant="small" color="textDim">
        {tx('system.intro')}
      </Text>
      <View style={styles.list}>
        {rows.map(({ runtime, name, line }) => (
          <Row
            key={runtime}
            onPress={() => navigation.navigate('RuntimeLogs', { runtime })}
            accessibilityLabel={`${name}. ${line.state}.${tx('system.rowHint')}`}
          >
            <View style={styles.row}>
              <View style={[styles.dot, { backgroundColor: colors[DOT[line.tone]] }]} />
              <View style={styles.flex}>
                <Text variant="bodyMedium">{name}</Text>
                <Text variant="caption" color="textDim" accessibilityLiveRegion="polite">
                  {line.text}
                </Text>
              </View>
              <ChevronRight size={20} color={colors.textDim} />
            </View>
          </Row>
        ))}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  dot: { width: 10, height: 10, borderRadius: radius.pill },
});
