import { describe, expect, it } from 'vitest';
import { compareBuild, githubReleasesSchema, newestBuild } from '@jobbuddy/shared';

const hash = (c: string) => c.repeat(64);
const asset = (name: string, updated_at: string, c?: string) => ({
  name,
  size: 100,
  updated_at,
  digest: c ? `sha256:${hash(c)}` : null,
  browser_download_url: `https://github.com/x/${name}`,
});
const release = (tag: string, assets: ReturnType<typeof asset>[], more = {}) => ({
  tag_name: tag,
  html_url: `https://github.com/x/releases/${tag}`,
  draft: false,
  prerelease: false,
  assets,
  ...more,
});
const ARM = ['-arm64-v8a.apk', 'JobBuddy.apk'];

describe('newestBuild', () => {
  it('takes the file uploaded last, so a build replaced under an existing version wins', () => {
    const releases = githubReleasesSchema.parse([
      release('v1.0.5', [asset('JobBuddy-v1.0.5-arm64-v8a.apk', '2026-12-21T10:00:00Z', 'a')]),
      release('v1.0.4', [asset('JobBuddy-v1.0.4-arm64-v8a.apk', '2026-12-22T10:00:00Z', 'b')]),
    ]);
    expect(newestBuild(releases, ARM)).toMatchObject({ version: '1.0.4', sha256: hash('b') });
  });

  it('prefers the phone’s own APK, falls back to the universal one, and skips drafts and pre-releases', () => {
    const at = '2026-12-21T10:00:00Z';
    const both = release('v1.0.5', [asset('JobBuddy.apk', at, 'a'), asset('JobBuddy-v1.0.5-arm64-v8a.apk', at, 'b')]);
    expect(newestBuild([both], ARM)?.url).toContain('arm64-v8a');
    expect(newestBuild([both], ['-x86.apk', 'JobBuddy.apk'])?.url).toMatch(/JobBuddy\.apk$/);
    expect(newestBuild([{ ...both, draft: true }], ARM)).toBeNull();
    expect(newestBuild([{ ...both, prerelease: true }], ARM)).toBeNull();
  });

  it('skips a release whose file for this phone is not uploaded yet', () => {
    const releases = [
      release('v1.0.5', [asset('JobBuddy-v1.0.5-unsigned.ipa', '2026-12-22T10:00:00Z', 'c')]),
      release('v1.0.4', [asset('JobBuddy-v1.0.4-arm64-v8a.apk', '2026-12-21T10:00:00Z', 'b')]),
    ];
    expect(newestBuild(releases, ARM)?.version).toBe('1.0.4');
    expect(newestBuild(releases, ['-unsigned.ipa'])?.version).toBe('1.0.5');
    expect(newestBuild([], ARM)).toBeNull();
  });
});

describe('compareBuild', () => {
  const latest = newestBuild(
    [
      release('v1.0.4', [
        asset('JobBuddy.apk', '2026-12-20T08:25:26Z', 'a'),
        asset('JobBuddy-v1.0.4-arm64-v8a.apk', '2026-12-20T08:25:22Z', 'b'),
      ]),
    ],
    ARM,
  )!;
  const built = '2026-12-20T08:15:00Z';

  it('knows the installed build by its hash, also when it is the universal APK', () => {
    for (const c of ['a', 'b'])
      expect(compareBuild(latest, { version: '1.0.4', builtAt: built, sha256: hash(c) })).toBe('installed');
  });

  it('offers another file uploaded after this build was made, even with the same version', () => {
    expect(compareBuild(latest, { version: '1.0.4', builtAt: built, sha256: hash('c') })).toBe('available');
    expect(compareBuild(latest, { version: '1.0.3', builtAt: '2026-12-20T05:00:00Z', sha256: hash('c') })).toBe(
      'available',
    );
  });

  it('never offers an older release to a later local build', () => {
    expect(compareBuild(latest, { version: '1.0.4', builtAt: '2026-12-27T20:00:00Z', sha256: hash('c') })).toBe(
      'newer',
    );
  });

  it('goes by the time where files cannot be compared (iPhone)', () => {
    const at = (builtAt: string | null, version = '1.0.4') => compareBuild(latest, { version, builtAt, sha256: null });
    expect(at(built)).toBe('installed');
    expect(at('2026-12-20T06:00:00Z')).toBe('available'); // the build was replaced two hours later
    expect(at(built, '1.0.3')).toBe('available');
    expect(at(null)).toBe('installed');
    expect(at(null, '1.0.3')).toBe('available');
  });
});
