import { NativeModules } from 'react-native';

export type AppInfo = {
  version: string;
  build: string;
  /** milliseconds since 1970; 0 when unknown (a local iPhone build) */
  builtAt: number;
  /** short git hash, with "-dirty" when built from uncommitted changes; '' when unknown */
  commit: string;
  debug: boolean;
  model: string;
  /** Android only */
  installedAt?: number;
  abi?: string;
  apkPath?: string;
};

type AppInfoModule = {
  info(): Promise<AppInfo>;
  sha256?(path: string): Promise<string>;
  install?(path: string): Promise<boolean>;
  shareFile?(path: string, mimeType: string): Promise<boolean>;
};

const native = (NativeModules as { JobBuddyAppInfo?: AppInfoModule }).JobBuddyAppInfo;

/** null in an older native build (JS updated over Metro). */
export const appInfo = async (): Promise<AppInfo | null> => (native ? native.info() : null);

/** Android: SHA-256 of a file, read off the main threads. */
export const fileSha256 = (path: string): Promise<string> => native!.sha256!(path);

/** Android: opens the system installer on a downloaded APK. */
export const installApk = (path: string): Promise<boolean> => native!.install!(path);

/** Android: the share sheet for a file in the app's cache (React Native's own Share only sends text there). */
export const shareFile = (path: string, mimeType: string): Promise<boolean> => native!.shareFile!(path, mimeType);
