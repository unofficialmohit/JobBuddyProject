// Bundles apps/api's embedded entry for nodejs-mobile (Node 18, no ICU) into nodejs-assets/nodejs-project.
//   --pg      Postgres (Supabase): PGlite is replaced by a stub, so the APK does not carry it
//   --pglite  PGlite on the phone: the package is copied next to main.js (it loads .wasm/.data from disk)
import { transformAsync } from '@babel/core';
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = path.resolve(here, '..');
const repo = path.resolve(app, '../..');
const out = path.join(app, 'nodejs-assets/nodejs-project');
const tmp = path.join(app, 'node_modules/.cache/jobbuddy-backend/main.js');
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

/**
 * pdfjs builds two \\p{…} regexes from strings (new RegExp("…", "u")), one at module load. The phone's Node has no
 * ICU, so they would throw; written as literals instead, Babel below rewrites them like every other.
 */
const pdfjsRegexLiterals = {
  name: 'pdfjs-regex-literals',
  setup(b) {
    b.onLoad({ filter: /pdfjs-legacy[\\/]legacy[\\/]build[\\/]pdf(\.worker)?\.js$/ }, args => {
      let n = 0;
      const contents = fs
        .readFileSync(args.path, 'utf8')
        .replace(/new RegExp\("((?:[^"\\]|\\.)*\\\\p\{(?:[^"\\]|\\.)*)", "u"\)/g, (_, src) => {
          n++;
          return `/${JSON.parse(`"${src}"`).replaceAll('/', '\\/')}/u`;
        });
      if (args.path.endsWith('worker.js') && n < 2) throw new Error(`pdfjs: expected 2 \\p{} regexes, rewrote ${n}`);
      return { contents, loader: 'js' };
    });
  },
};

await build({
  entryPoints: [path.join(repo, 'apps/api/src/embedded/main.ts')],
  outfile: tmp,
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  tsconfig: path.join(repo, 'packages/config/tsconfig.tools.json'),
  // keep \p{…} as regex literals so Babel can rewrite them (no ICU on the phone)
  supported: { 'regexp-unicode-property-escapes': true },
  // canvas: pdfjs tries it for drawing, and text reading never needs it
  external: ['rn-bridge', 'pg-native', 'canvas', ...(pglite ? ['@electric-sql/pglite', '@electric-sql/pglite/*'] : [])],
  plugins: [pdfjsRegexLiterals, ...(pglite ? [] : [pgliteStub])],
  // ESM code reads import.meta.url; in this CommonJS bundle it is the bundle file itself
  banner: {
    js: [
      "const __importMetaUrl = require('url').pathToFileURL(__filename).href;",
      // Node 18 (nodejs-mobile) has no global crypto; the mail libraries call globalThis.crypto.getRandomValues
      "if (!globalThis.crypto) globalThis.crypto = require('crypto').webcrypto;",
    ].join('\n'),
  },
  define: { 'import.meta.url': '__importMetaUrl' },
  logLevel: 'warning',
});

const { code } = await transformAsync(fs.readFileSync(tmp, 'utf8'), {
  babelrc: false,
  configFile: false,
  compact: false,
  sourceType: 'script',
  plugins: ['@babel/plugin-transform-unicode-property-regex', '@babel/plugin-transform-unicode-sets-regex'],
});
// Only regex literals matter; zod's emoji pattern is a string that is compiled only if z.emoji() runs (unused).
const literals = (code.match(/\/[^/\n]*\\p\{[^/\n]*\/[gimsuy]*/g) ?? []).length;
if (literals) throw new Error(`${literals} \\p{…} regex literals left; the phone's Node has no ICU for them`);

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'main.js'), code);
fs.writeFileSync(
  path.join(out, 'package.json'),
  JSON.stringify({ name: 'jobbuddy-embedded', private: true, main: 'main.js' }, null, 2),
);
fs.cpSync(path.join(repo, 'packages/db/migrations'), path.join(out, 'migrations'), { recursive: true });
if (pglite) {
  // the package hides package.json from "exports"; find its folder from its main entry instead
  let src = path.dirname(fileURLToPath(import.meta.resolve('@electric-sql/pglite', `file://${repo}/packages/db/`)));
  while (!fs.existsSync(path.join(src, 'package.json'))) src = path.dirname(src);
  fs.cpSync(src, path.join(out, 'node_modules/@electric-sql/pglite'), { recursive: true });
}
console.log(
  `backend bundle: ${(code.length / 1024).toFixed(0)} KB${pglite ? ' + PGlite' : ' (Postgres, no PGlite)'} → nodejs-assets/nodejs-project`,
);
