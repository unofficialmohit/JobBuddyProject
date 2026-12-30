import { Platform, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { qk } from '@mobile/api/keys';
import { apiMode, apiUrl } from '@mobile/backend/mode';
import { Screen, Section, Text } from '@mobile/components/ui';
import { appInfo, type AppInfo } from '@mobile/features/settings/about/native';
import { UpdateSection } from '@mobile/features/settings/about/UpdateSection';
import { BackBar } from '@mobile/features/settings/parts/BackBar';
import { useSystemStatus } from '@mobile/features/settings/system/api';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';
import { radius, spacing, useTheme } from '@mobile/theme';

type Detail = [label: string, value: string | null | undefined];

const when = (ms: number | undefined) => (ms ? dayTime(new Date(ms).toISOString()) : null);

const commit = ({ commit: hash }: AppInfo) =>
  hash.endsWith('-dirty') ? tx('about.localChanges', { commit: hash.replace('-dirty', '') }) : hash;

const reactNative = () => {
  const { major, minor, patch } = Platform.constants.reactNativeVersion;
  return `${major}.${minor}.${patch}`;
};

/** The JavaScript engine that runs the app's screens. */
const hermes = (globalThis as { HermesInternal?: { getRuntimeProperties?(): Record<string, string> } }).HermesInternal;

const system = () =>
  Platform.OS === 'android'
    ? `Android ${Platform.constants.Release} (API ${Platform.Version})`
    : `${Platform.OS === 'ios' ? 'iOS' : Platform.OS} ${Platform.Version}`;

/** Label and value lines in one card; a line without a value reads "Unknown". */
function Details({ rows }: { rows: Detail[] }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {rows.map(([label, value], i) => (
        <View
          key={label}
          accessible
          style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}
        >
          <Text variant="small" color="textDim" style={styles.label}>
            {label}
          </Text>
          <Text variant="small" style={styles.value}>
            {value || tx('about.unknown')}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Settings → About app: this build, what it runs on, and updates from GitHub. */
export function AboutScreen({ navigation }: AppScreen<'About'>) {
  const { data: info } = useQuery({ queryKey: qk.appInfo, queryFn: appInfo, staleTime: Infinity });
  const { data: status, isPending } = useSystemStatus(useIsFocused());

  const { node, python } = status ?? {};
  const waiting = isPending ? tx('system.checking') : tx('system.notReachable');
  // off: this build or server has no Python; down: it has one that does not answer
  const noPython = !python || python.status === 'down' ? waiting : tx('about.notIncluded');
  const pythonUp = python?.status === 'up';

  const runtimes: Detail[] = [
    ['React Native', reactNative()],
    ['Hermes', hermes?.getRuntimeProperties?.()['OSS Release Version']],
    ['Node.js', node?.version ?? waiting],
    ['Python', pythonUp ? python.version : noPython],
    ['Scrapy', pythonUp ? (python.scrapyVersion ?? tx('about.notIncluded')) : noPython],
    [tx('about.worker'), pythonUp ? python.workerVersion : noPython],
    [tx('about.server'), apiMode === 'local' ? tx('about.serverInside') : apiUrl.replace(/^https?:\/\//, '')],
  ];

  return (
    <Screen header={<BackBar title={tx('about.title')} onBack={() => leave(navigation)} />}>
      {info ? <UpdateSection /> : null}
      {info ? (
        <Section title={tx('about.thisBuild')}>
          <Details
            rows={[
              [tx('about.version'), info.version],
              [tx('about.buildNumber'), info.build],
              [tx('about.builtOn'), when(info.builtAt)],
              ...(info.installedAt ? [[tx('about.installedOn'), when(info.installedAt)] satisfies Detail] : []),
              [tx('about.type'), tx(info.debug ? 'about.debug' : 'about.release')],
              [tx('about.commit'), commit(info)],
            ]}
          />
        </Section>
      ) : null}
      <Section title={tx('about.runsOn')}>
        <Details rows={runtimes} />
      </Section>
      <Section title={tx('about.phone')}>
        <Details
          rows={[
            ...(info ? [[tx('about.model'), info.model] satisfies Detail] : []),
            [tx('about.system'), system()],
            ...(info?.abi ? [[tx('about.processor'), info.abi] satisfies Detail] : []),
          ]}
        />
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    borderCurve: 'continuous',
    paddingHorizontal: spacing.md,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.sm },
  label: { flexShrink: 0, maxWidth: '50%' },
  value: { flex: 1, textAlign: 'right' },
});
