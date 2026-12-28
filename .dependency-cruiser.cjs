// dependency-cruiser: architecture rules for the monorepo.
// Layers, lowest first: shared ← db ← core ← api (← web, mobile).
// A package may import only from layers below it, and never in a cycle.

/** Which workspaces each workspace may NOT import from. */
const FORBIDDEN_LAYERS = [
  {
    from: '^packages/shared/',
    to: '^(packages/(db|core)|apps)/',
    why: 'shared is the bottom layer: types and zod only',
  },
  { from: '^packages/db/', to: '^(packages/core|apps)/', why: 'db may use shared only' },
  { from: '^packages/core/', to: '^apps/', why: 'core is app-agnostic; apps depend on it, not the other way' },
  { from: '^apps/api/', to: '^apps/(?!api/)', why: 'apps never import each other' },
  { from: '^apps/web/', to: '^apps/(?!web/)', why: 'apps never import each other' },
  { from: '^apps/mobile/', to: '^apps/(?!mobile/)', why: 'apps never import each other' },
  {
    from: '^apps/mobile/',
    to: '^packages/(db|core)/',
    why: 'the phone app talks to the API over HTTP; it may use shared types and schemas only',
  },
  {
    from: '^apps/web/',
    to: '^packages/(db|core)/',
    why: 'the web app talks to the API over HTTP; it may use shared types and schemas only',
  },
];

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Cycles make modules impossible to understand or test in isolation.',
      from: {},
      to: { circular: true },
    },
    ...FORBIDDEN_LAYERS.map((l, i) => ({
      name: `layer-${i + 1}`,
      severity: 'error',
      comment: l.why,
      from: { path: l.from },
      to: { path: l.to },
    })),
    {
      name: 'not-to-unresolvable',
      severity: 'error',
      comment: 'Import points at something that does not exist (or an alias depcruise cannot resolve).',
      from: {},
      to: { couldNotResolve: true, pathNot: '^@env$' }, // @env: mobile Babel dotenv plugin
    },
    {
      name: 'no-non-package-json',
      severity: 'error',
      comment: 'Every npm package a workspace imports must be in that workspace’s own package.json.',
      from: {},
      to: { dependencyTypes: ['npm-no-pkg', 'npm-unknown'] },
    },
    {
      name: 'not-to-dev-dep',
      severity: 'error',
      comment: 'Runtime code must not import devDependencies (they are missing in production / the phone bundle).',
      from: { path: '^(packages|apps)/[^/]+/src/', pathNot: '\\.test\\.ts$' },
      // the phone library supplies its rn-bridge module itself when the app is built
      to: {
        dependencyTypes: ['npm-dev'],
        dependencyTypesNot: ['type-only'],
        pathNot: 'nodejs-mobile-react-native-reborn/rn-bridge/',
      },
    },
    {
      name: 'no-orphans',
      severity: 'warn',
      comment: 'A source file nothing imports is probably dead.',
      from: {
        orphan: true,
        pathNot: [
          '(^|/)\\.[^/]+\\.(c|m)?js$', // dotfile configs
          '\\.d\\.ts$',
          '(^|/)(vitest|drizzle|next)\\.config\\.ts$',
          '(^|/)postcss\\.config\\.mjs$',
          '^apps/mobile/(index|babel\\.config|metro\\.config|react-native\\.config)\\.js$', // loaded by RN tooling
          '^apps/web/src/(app|proxy)', // Next.js loads these by file convention
          '/src/main\\.ts$',
          '/src/scripts/',
          '/test/',
        ],
      },
      to: {},
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: '(^|/)(node_modules|dist|\\.turbo|\\.next|migrations)/|^apps/mobile/(android|ios|nodejs-assets)/',
    },
    tsPreCompilationDeps: true, // count `import type` too, so type-only cycles are caught
    tsConfig: { fileName: 'packages/config/tsconfig.tools.json' },
    combinedDependencies: false,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
