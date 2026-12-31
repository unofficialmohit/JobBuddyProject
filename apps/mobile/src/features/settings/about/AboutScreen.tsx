import { Platform } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { apiMode, apiUrl } from '@mobile/backend/mode';
import { BackBar, Facts, Screen, Section } from '@mobile/components/ui';
import type { AppInfo } from '@mobile/features/settings/about/native';
import { useAppInfo } from '@mobile/features/settings/about/useAppInfo';
import { UpdateSection } from '@mobile/features/settings/about/UpdateSection';
import { useSystemStatus } from '@mobile/features/settings/system/api';
import { tx } from '@mobile/i18n';
import { dayTime } from '@mobile/lib/format';
import { leave } from '@mobile/navigation/actions';
import type { AppScreen } from '@mobile/navigation/types';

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

/** A line without a value reads "Unknown". */
const Details = ({ rows }: { rows: Detail[] }) => (
  <Facts facts={rows.map(([label, value]) => [label, value || tx('about.unknown')])} />
);

/** Settings → About app: this build, what it runs on, and updates from GitHub. */
export function AboutScreen({ navigation }: AppScreen<'About'>) {
  const { data: info } = useAppInfo();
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
        <Section quiet title={tx('about.thisBuild')}>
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
      <Section quiet title={tx('about.runsOn')}>
        <Details rows={runtimes} />
      </Section>
      <Section quiet title={tx('about.phone')}>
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
