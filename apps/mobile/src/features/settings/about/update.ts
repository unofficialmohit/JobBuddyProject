import { Platform } from 'react-native';
import {
  CachesDirectoryPath,
  downloadFile,
  exists,
  mkdir,
  moveFile,
  stat,
  stopDownload,
  unlink,
} from '@dr.pogodin/react-native-fs';
import { compareBuild, githubReleasesSchema, newestBuild, RELEASES_URL, type AppBuild } from '@jobbuddy/shared';
import axios, { isAxiosError } from 'axios';
import { create } from 'zustand';
import { appInfo, fileSha256, installApk, type AppInfo } from '@mobile/features/settings/about/native';
import { tx } from '@mobile/i18n';

export type Update =
  | { phase: 'idle' | 'checking' | 'none' }
  /** installed: this phone has it; newer: this phone has a later (local) build */
  | { phase: 'installed' | 'newer' | 'available' | 'verifying'; build: AppBuild }
  | { phase: 'downloading'; build: AppBuild; received: number }
  | { phase: 'ready'; build: AppBuild; file: string }
  /** with a build: its download failed; without: the check did */
  | { phase: 'failed'; reason: string; build?: AppBuild };

/** Outside the screen, so a download goes on while the user is elsewhere in the app. */
export const useAppUpdate = create<Update>()(() => ({ phase: 'idle' }));
const set = (next: Update) => useAppUpdate.setState(next, true);

// UpdateFiles.kt empties this folder once a newer build is installed
const FOLDER = `${CachesDirectoryPath}/updates`;
/** A finished file has its hash in its name, so a replaced build is never taken for the one downloaded before. */
const fileOf = (build: AppBuild) =>
  `${FOLDER}/JobBuddy-${build.sha256?.slice(0, 16) ?? Date.parse(build.uploadedAt)}.apk`;

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

function checkError(err: unknown): string {
  if (!isAxiosError(err)) return messageOf(err);
  if (!err.response) return tx('about.offline');
  const { status } = err.response;
  return status === 403 || status === 429 ? tx('about.busy') : `HTTP ${status}`;
}

/** File name endings that fit this phone, best first. */
const endings = (info: AppInfo) =>
  Platform.OS === 'android' ? [`-${info.abi}.apk`, 'JobBuddy.apk'] : ['-unsigned.ipa'];

export async function checkForUpdate(): Promise<void> {
  set({ phase: 'checking' });
  try {
    const info = await appInfo();
    if (!info) throw new Error(tx('about.unknown'));
    const { data } = await axios.get<unknown>(RELEASES_URL, {
      timeout: 20_000,
      headers: { accept: 'application/vnd.github+json' },
    });
    const build = newestBuild(githubReleasesSchema.parse(data), endings(info));
    if (!build) return set({ phase: 'none' });
    const result = compareBuild(build, {
      version: info.version,
      builtAt: info.builtAt ? new Date(info.builtAt).toISOString() : null,
      // the installed APK is the very file that was downloaded: the same hash means the same build
      sha256: info.apkPath ? await fileSha256(info.apkPath).catch(() => null) : null,
    });
    if (result !== 'available') return set({ phase: result, build });
    const file = fileOf(build);
    const downloaded = (await exists(file)) && (await stat(file)).size === build.size;
    set(downloaded ? { phase: 'ready', build, file } : { phase: 'available', build });
  } catch (err) {
    set({ phase: 'failed', reason: checkError(err) });
  }
}

/** The download in progress. Cancelling clears it, and what the cancelled one still reports is then ignored. */
let current: { jobId: number } | null = null;

export async function downloadUpdate(build: AppBuild): Promise<void> {
  const file = fileOf(build);
  const part = `${file}.part`;
  const run = (current = { jobId: -1 });
  const cancelled = () => current !== run;
  set({ phase: 'downloading', build, received: 0 });
  try {
    // an older download is of no use any more, and each is over 100 MB
    if (await exists(FOLDER)) await unlink(FOLDER);
    await mkdir(FOLDER);
    if (cancelled()) return;
    const { jobId, promise } = downloadFile({
      fromUrl: build.url,
      toFile: part,
      connectionTimeout: 20_000,
      readTimeout: 30_000,
      progressInterval: 200,
      progress: e => {
        if (!cancelled()) set({ phase: 'downloading', build, received: e.bytesWritten });
      },
    });
    run.jobId = jobId;
    const { statusCode, bytesWritten } = await promise;
    if (cancelled()) return;
    if (statusCode !== 200) throw new Error(`HTTP ${statusCode}`);
    set({ phase: 'verifying', build });
    const intact = build.sha256 ? (await fileSha256(part)) === build.sha256 : bytesWritten === build.size;
    if (!intact) throw new Error(tx('about.badFile'));
    await moveFile(part, file);
    set({ phase: 'ready', build, file });
  } catch (err) {
    if (!cancelled()) set({ phase: 'failed', reason: messageOf(err), build });
  }
}

export function cancelDownload(build: AppBuild): void {
  if (current && current.jobId >= 0) stopDownload(current.jobId);
  current = null;
  set({ phase: 'available', build });
}

/** Throws when Android's installer cannot be opened. */
export async function installUpdate(build: AppBuild, file: string): Promise<void> {
  // Android may clear an app's cache when the phone runs low on space
  if (!(await exists(file))) return set({ phase: 'available', build });
  await installApk(file);
}
