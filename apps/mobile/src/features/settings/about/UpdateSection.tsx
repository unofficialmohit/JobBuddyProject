import { Linking, Platform, StyleSheet, View } from 'react-native';
import { toast } from '@mobile/lib/toast';
import type { AppBuild } from '@jobbuddy/shared';
import { Button, ProgressBar, Section, Text } from '@mobile/components/ui';
import {
  cancelDownload,
  checkForUpdate,
  downloadUpdate,
  installUpdate,
  useAppUpdate,
  type Update,
} from '@mobile/features/settings/about/update';
import { tx } from '@mobile/i18n';
import { dayTime, num } from '@mobile/lib/format';
import { spacing } from '@mobile/theme';

const mb = (bytes: number) => num(Math.round(bytes / 1_000_000));

function title(update: Update): string | null {
  if (update.phase === 'idle') return null;
  if (update.phase === 'failed')
    return tx(update.build ? 'about.downloadFailed' : 'about.checkFailed', { reason: update.reason });
  return tx(`about.${update.phase}`, 'build' in update ? { version: update.build.version } : {});
}

const install = (build: AppBuild, file: string) =>
  installUpdate(build, file).catch((err: unknown) =>
    toast.error(tx('about.installFailed', { reason: err instanceof Error ? err.message : String(err) })),
  );

/** Check for a newer build, download it with its progress, and hand it to Android's installer. */
export function UpdateSection() {
  const update = useAppUpdate();
  const { phase } = update;
  const build = 'build' in update ? update.build : undefined;
  const heading = title(update);
  const android = Platform.OS === 'android';
  const received = phase === 'downloading' ? update.received : 0;
  const share = build ? Math.min(1, received / build.size) : 0;
  const progress = build
    ? tx('about.progress', { done: mb(received), total: mb(build.size), percent: Math.floor(share * 100) })
    : '';

  return (
    <Section quiet title={tx('about.updates')} style={styles.first}>
      <View style={styles.body}>
        {heading ? (
          <View style={styles.text} accessibilityLiveRegion="polite">
            <Text
              variant="bodyMedium"
              color={phase === 'failed' ? 'danger' : phase === 'installed' ? 'stateReplied' : 'text'}
            >
              {heading}
            </Text>
            {build && phase !== 'downloading' ? (
              <Text variant="small" color="textDim">
                {tx('about.build', { version: build.version, when: dayTime(build.uploadedAt), mb: mb(build.size) })}
              </Text>
            ) : null}
          </View>
        ) : (
          <Text variant="small" color="textDim">
            {tx('about.intro')}
          </Text>
        )}

        {phase === 'downloading' ? (
          <>
            <ProgressBar value={share} label={heading ?? ''} />
            <Text variant="small" color="textDim">
              {progress}
            </Text>
            <Button
              variant="outline"
              label={tx('common.cancel')}
              onPress={() => cancelDownload(update.build)}
              style={styles.start}
            />
          </>
        ) : phase === 'ready' ? (
          <>
            <Text variant="small" color="textDim">
              {tx('about.installHint')}
            </Text>
            <Button
              label={tx('about.install')}
              onPress={() => void install(update.build, update.file)}
              style={styles.start}
            />
          </>
        ) : build && !android && phase === 'available' ? (
          <>
            <Text variant="small" color="textDim">
              {tx('about.openPageHint')}
            </Text>
            <Button
              label={tx('about.openPage')}
              onPress={() => void Linking.openURL(build.page)}
              style={styles.start}
            />
          </>
        ) : build && (phase === 'available' || phase === 'failed') ? (
          <Button
            label={tx(phase === 'failed' ? 'common.retry' : 'about.download')}
            onPress={() => void downloadUpdate(build)}
            style={styles.start}
          />
        ) : (
          <Button
            variant="outline"
            label={tx(phase === 'idle' || phase === 'checking' ? 'about.check' : 'about.checkAgain')}
            busy={phase === 'checking' || phase === 'verifying'}
            onPress={() => void checkForUpdate()}
            style={styles.start}
          />
        )}
      </View>
    </Section>
  );
}

const styles = StyleSheet.create({
  first: { marginTop: spacing.sm },
  body: { gap: spacing.sm, paddingTop: spacing.xs },
  text: { gap: 2 },
  start: { alignSelf: 'flex-start' },
});
