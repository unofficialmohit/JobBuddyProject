// Bundles apps/api's embedded entry for the app's Node.js (24, with ICU) into nodejs-assets/nodejs-project.
//   --pg      Postgres (Supabase): PGlite is replaced by a stub, so the APK does not carry it
//   --pglite  PGlite on the phone: the package is copied next to main.js (it loads .wasm/.data from disk)
import { build } from 'esbuild';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '..');
const repo = path.resolve(app, '../..');
const out = path.join(app, 'nodejs-assets/nodejs-project');
const outfile = path.join(out, 'main.js');
const pglite = process.argv.includes('--pglite');

const pgliteStub = {
  name: 'pglite-stub',
  setup(b) {
    b.onResolve({ filter: /^(@electric-sql\/pglite(\/.*)?|drizzle-orm\/pglite(\/.*)?)$/ }, a => ({
      path: a.path,
      namespace: 'stub',
    }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      contents:
        "const no = () => { throw new Error('This build uses Postgres; set DATABASE_URL to a postgres:// URL.'); };" +
        'module.exports = { PGlite: no, drizzle: no, migrate: no };',
      loader: 'js',
    }));
  },
};

/** The PDF writer's letter data: the default version reads a file next to its own code, the browser one has it inside. */
const letterData = {
  name: 'letter-data',
  setup(b) {
    b.onResolve({ filter: /^#binary-trie$/ }, a => ({ path: path.join(a.resolveDir, 'binaryTrie.browser.js') }));
  },
};

fs.rmSync(out, { recursive: true, force: true });

await build({
  entryPoints: [path.join(repo, 'apps/api/src/embedded/main.ts')],
  outfile,
  bundle: true,
  // half the size; the names stay readable in Settings → System
  minify: true,
  keepNames: true,
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  tsconfig: path.join(repo, 'packages/config/tsconfig.tools.json'),
  // the library puts its bridge into the app as `rn-bridge`; its own copy must be the only one running
  alias: { 'nodejs-mobile-react-native-reborn/rn-bridge': 'rn-bridge' },
  external: ['rn-bridge', 'pg-native', ...(pglite ? ['@electric-sql/pglite', '@electric-sql/pglite/*'] : [])],
  plugins: [letterData, ...(pglite ? [] : [pgliteStub])],
  // ESM code reads import.meta.url; in this CommonJS bundle it is the bundle file itself
  banner: { js: "const __importMetaUrl = require('url').pathToFileURL(__filename).href;" },
  define: { 'import.meta.url': '__importMetaUrl' },
  logLevel: 'warning',
});

fs.writeFileSync(
  path.join(out, 'package.json'),
  JSON.stringify({ name: 'jobbuddy-embedded', private: true, main: 'main.js' }, null, 2),
);
// the snapshots only help to write the next migration
fs.cpSync(path.join(repo, 'packages/db/migrations'), path.join(out, 'migrations'), {
  recursive: true,
  filter: file => !file.endsWith('_snapshot.json'),
});
// the fonts of a resume PDF: the bundle has no node_modules to read them from
const fonts = path.dirname(
  createRequire(path.join(repo, 'packages/core/package.json')).resolve('@expo-google-fonts/noto-sans/package.json'),
);
for (const file of ['400Regular/NotoSans_400Regular.ttf', '700Bold/NotoSans_700Bold.ttf', 'LICENSE_FONT'])
  fs.cpSync(path.join(fonts, file), path.join(out, 'fonts', path.basename(file)));
if (pglite) {
  // the package hides package.json from "exports"; find its folder from its main entry instead
  let src = path.dirname(fileURLToPath(import.meta.resolve('@electric-sql/pglite', `file://${repo}/packages/db/`)));
  while (!fs.existsSync(path.join(src, 'package.json'))) src = path.dirname(src);
  fs.cpSync(src, path.join(out, 'node_modules/@electric-sql/pglite'), { recursive: true });
}
console.log(
  `backend bundle: ${(fs.statSync(outfile).size / 1024).toFixed(0)} KB${pglite ? ' + PGlite' : ' (Postgres, no PGlite)'} → nodejs-assets/nodejs-project`,
);
