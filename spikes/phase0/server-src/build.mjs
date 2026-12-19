// Bundle the embedded backend for nodejs-mobile (Node 18, no ICU).
// 1) esbuild: one CJS file targeting node18
// 2) Babel: rewrite \p{...} regexes into plain character classes (no ICU on device)
// 3) copy PGlite as a real package (it loads its .wasm/.data files from disk)
import { build } from 'esbuild';
import { transformAsync } from '@babel/core';
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('../nodejs-assets/nodejs-project');
const tmp = path.resolve('.build/main.bundle.js');

await build({
  entryPoints: ['main.js'],
  outfile: tmp,
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  // keep \p{...} as regex literals so Babel can rewrite them (esbuild would turn them into new RegExp("..."))
  supported: { 'regexp-unicode-property-escapes': true },
  external: ['rn-bridge', '@electric-sql/pglite', '@electric-sql/pglite/*', 'pg-native'],
  // Phase 1 Supabase check: bake the DB URL in from the build environment (never committed).
  define: { 'process.env.SPIKE_DATABASE_URL': JSON.stringify(process.env.SPIKE_DATABASE_URL || '') },
  logLevel: 'warning',
});

const src = fs.readFileSync(tmp, 'utf8');
const { code } = await transformAsync(src, {
  babelrc: false,
  configFile: false,
  compact: false,
  sourceType: 'script',
  plugins: ['@babel/plugin-transform-unicode-property-regex', '@babel/plugin-transform-unicode-sets-regex'],
});

const leftovers = (code.match(/\\p\{/g) || []).length;
console.log(`bundle: ${(code.length / 1024).toFixed(0)} KB, remaining \\p{ occurrences: ${leftovers}`);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'node_modules/@electric-sql'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'main.js'), code);
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify({ name: 'jobbuddy-embedded', private: true, main: 'main.js' }, null, 2));
fs.cpSync('node_modules/@electric-sql/pglite', path.join(OUT, 'node_modules/@electric-sql/pglite'), { recursive: true });
console.log('written to', OUT);
