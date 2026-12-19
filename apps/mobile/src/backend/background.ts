import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

type BackgroundModule = {
  start(title: string, text: string): Promise<boolean>;
  update(title: string, text: string): Promise<boolean>;
  stop(): Promise<boolean>;
  isIgnoringBatteryOptimizations(): Promise<boolean>;
  requestIgnoreBatteryOptimizations(): Promise<boolean>;
};

const native = (NativeModules as { JobBuddyBackground?: BackgroundModule }).JobBuddyBackground;

/**
 * Keeps the app (and the API inside it) running in the background so scheduled emails go out with the screen off.
 * Android shows an ongoing notification while it runs; on Android 13+ that needs the notification permission.
 */
export async function keepRunningInBackground(title: string, text: string): Promise<void> {
  if (Platform.OS !== 'android' || !native) return;
  if (Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => undefined);
  }
  await native.start(title, text).catch(() => undefined);
}

/** New text for the running service's notification; ignored when the service isn't running. */
export async function updateBackgroundNotice(title: string, text: string): Promise<void> {
  if (Platform.OS !== 'android' || !native) return;
  await native.update(title, text).catch(() => undefined);
}

export const batteryOptimization = {
  available: Platform.OS === 'android' && !!native,
  isExempt: () => native?.isIgnoringBatteryOptimizations() ?? Promise.resolve(true),
  askExemption: () => native?.requestIgnoreBatteryOptimizations() ?? Promise.resolve(false),
};
