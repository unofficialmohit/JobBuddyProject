import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Text } from '@mobile/components/ui';
import { keepRunningInBackground } from '@mobile/backend/background';
import { HiddenBrowser } from '@mobile/backend/HiddenBrowser';
import { startEmbedded } from '@mobile/backend/embedded';
import { startScraper } from '@mobile/backend/scraper';
import { apiMode } from '@mobile/backend/mode';
import { Splash, splashColors } from '@mobile/app/Splash';
import { tx } from '@mobile/i18n';

type BootState = 'starting' | 'ready' | Error;

/**
 * Shows the animated splash until the app can work. In local builds the API runs inside the app, so the
 * screens wait for it to answer, with a retry if it fails. The app mounts underneath while the splash leaves.
 */
export function BackendGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BootState>(apiMode === 'local' ? 'starting' : 'ready');
  const [splash, setSplash] = useState(true);

  const run = useCallback(() => {
    // the optional Python scraper gets a few seconds; the API starts without it if it fails
    startScraper()
      .then(scraperEnv => startEmbedded(undefined, scraperEnv))
      .then(
        () => {
          setState('ready');
          void keepRunningInBackground(tx('backend.serviceTitle'), tx('backend.serviceText'));
        },
        (e: unknown) => setState(e instanceof Error ? e : new Error(String(e))),
      );
  }, []);

  // state already starts as 'starting' in local builds, so the first run sets nothing synchronously
  useEffect(() => {
    if (apiMode === 'local') run();
  }, [run]);

  const retry = () => {
    setState('starting');
    run();
  };
  const gone = useCallback(() => setSplash(false), []);

  const ready = state === 'ready';
  return (
    <View style={styles.root}>
      {ready ? children : null}
      {ready && apiMode === 'local' ? <HiddenBrowser /> : null}
      {splash ? (
        <Splash
          done={ready}
          onGone={gone}
          urgent={state instanceof Error}
          footer={
            state instanceof Error ? (
              <>
                <Text variant="heading" center style={{ color: splashColors.paper }}>
                  {tx('backend.failed')}
                </Text>
                <Text center selectable style={[styles.dim, { color: splashColors.paper }]}>
                  {state.message}
                </Text>
                <Button label={tx('common.retry')} variant="outline" onPress={retry} />
              </>
            ) : state === 'starting' ? (
              <Text center style={[styles.dim, { color: splashColors.paper }]}>
                {tx('backend.starting')}
              </Text>
            ) : null
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  dim: { opacity: 0.72 },
});
