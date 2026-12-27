import { z } from 'zod';

/** Finding a newer build of the phone app among the GitHub releases (Settings → About app). */

export const RELEASES_URL = 'https://api.github.com/repos/unofficialmohit/JobBuddyProject/releases?per_page=10';

export const githubReleasesSchema = z.array(
  z.object({
    tag_name: z.string(),
    html_url: z.string(),
    draft: z.boolean(),
    prerelease: z.boolean(),
    assets: z.array(
      z.object({
        name: z.string(),
        size: z.number(),
        updated_at: z.string(),
        /** "sha256:<hex>" */
        digest: z.string().nullish(),
        browser_download_url: z.string(),
      }),
    ),
  }),
);
export type GithubReleases = z.infer<typeof githubReleasesSchema>;

export type AppBuild = {
  version: string;
  /** the file to download, and the release's web page */
  url: string;
  page: string;
  size: number;
  uploadedAt: string;
  sha256: string | null;
  /** SHA-256 of every file in the release: the installed app may come from another one (the universal APK) */
  releaseSha256: string[];
};

export type InstalledBuild = { version: string; builtAt: string | null; sha256: string | null };

const sha = (digest: string | null | undefined) => /^sha256:([0-9a-f]{64})$/i.exec(digest ?? '')?.[1]?.toLowerCase();

/**
 * The build uploaded last, whatever its version: replacing the file of an existing release counts as a new build.
 * `endings` are the file name endings that fit this phone, best first.
 */
export function newestBuild(releases: GithubReleases, endings: readonly string[]): AppBuild | null {
  const builds = releases
    .filter(r => !r.draft && !r.prerelease)
    .flatMap((r): AppBuild[] => {
      const file = endings.map(e => r.assets.find(a => a.name.endsWith(e))).find(Boolean);
      if (!file) return []; // the other platform's job made the release, this one is still building
      return [
        {
          version: r.tag_name.replace(/^v/, ''),
          url: file.browser_download_url,
          page: r.html_url,
          size: file.size,
          uploadedAt: file.updated_at,
          sha256: sha(file.digest) ?? null,
          releaseSha256: r.assets.flatMap(a => sha(a.digest) ?? []),
        },
      ];
    });
  return builds.sort((a, b) => Date.parse(b.uploadedAt) - Date.parse(a.uploadedAt))[0] ?? null;
}

/** A release's own file is uploaded this soon after it was built. */
const UPLOAD_LAG_MS = 30 * 60_000;

/** Is the newest released build the one on this phone, older than it (a local build), or an update? */
export function compareBuild(latest: AppBuild, installed: InstalledBuild): 'installed' | 'newer' | 'available' {
  const sameFile =
    installed.sha256 && latest.releaseSha256.length ? latest.releaseSha256.includes(installed.sha256) : null;
  if (sameFile) return 'installed';
  const sameVersion = latest.version === installed.version;
  if (!installed.builtAt) return sameVersion ? 'installed' : 'available';
  const lag = Date.parse(latest.uploadedAt) - Date.parse(installed.builtAt);
  // the files cannot be compared on iPhone (the app is signed again when it is installed): go by the time
  if (sameFile === null && sameVersion && lag > 0 && lag <= UPLOAD_LAG_MS) return 'installed';
  return lag > 0 ? 'available' : 'newer';
}
