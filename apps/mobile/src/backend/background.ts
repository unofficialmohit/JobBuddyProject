import { NativeModules, PermissionsAndroid, Platform } from 'react-native';

/** Methods are optional: an older native build (JS updated over Metro) may not have the newer ones. */
type BackgroundModule = {
  start?(title: string, text: string): Promise<boolean>;
  update?(title: string, text: string): Promise<boolean>;
  stop?(): Promise<boolean>;
  isRunning?(): Promise<boolean>;
  wasClosed?(): Promise<boolean>;
  setCloseLabel?(label: string): Promise<boolean>;
  isIgnoringBatteryOptimizations?(): Promise<boolean>;
  requestIgnoreBatteryOptimizations?(): Promise<boolean>;
};

const native = (NativeModules as { JobBuddyBackground?: BackgroundModule }).JobBuddyBackground;

/** Calls a native method when this build has it; never throws (a missing method or a rejection gives `fallback`). */
async function call<T>(run: (() => Promise<T>) | undefined, fallback: T): Promise<T> {
  if (Platform.OS !== 'android' || !run) return fallback;
  try {
    return await run();
  } catch {
    return fallback;
  }
}

/**
 * Keeps the app (and the API inside it) running in the background so scheduled emails go out with the screen off.
 * Android shows an ongoing notification while it runs; on Android 13+ that needs the notification permission.
 */
export async function keepRunningInBackground(title: string, text: string, closeLabel: string): Promise<void> {
  if (Platform.OS !== 'android' || !native) return;
  await call(native.setCloseLabel && (() => native.setCloseLabel!(closeLabel)), false);
  if (Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS).catch(() => undefined);
  }
  await call(native.start && (() => native.start!(title, text)), false);
}

/** New text for the running service's notification; ignored when the service isn't running. */
export async function updateBackgroundNotice(title: string, text: string): Promise<void> {
  if (Platform.OS !== 'android' || !native) return;
  await call(native.update && (() => native.update!(title, text)), false);
}

/** Stops the service and removes its notification (nothing left to send). */
export async function stopBackground(): Promise<void> {
  if (Platform.OS !== 'android' || !native) return;
  await call(native.stop && (() => native.stop!()), false);
}

/** Whether the service runs now, and whether the user closed it from the notification. */
export async function backgroundState(): Promise<{ running: boolean; closed: boolean }> {
  if (Platform.OS !== 'android' || !native) return { running: false, closed: false };
  const [running, closed] = await Promise.all([
    call(native.isRunning && (() => native.isRunning!()), false),
    call(native.wasClosed && (() => native.wasClosed!()), false),
  ]);
  return { running, closed };
}

export const batteryOptimization = {
  available: Platform.OS === 'android' && !!native,
  isExempt: () =>
    call(native?.isIgnoringBatteryOptimizations && (() => native.isIgnoringBatteryOptimizations!()), true),
  askExemption: () =>
    call(native?.requestIgnoreBatteryOptimizations && (() => native.requestIgnoreBatteryOptimizations!()), false),
};
