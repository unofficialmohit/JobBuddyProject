// ESLint 10 flat config for the whole monorepo.
// Import rules:
//   - no relative imports (`./x`, `../x`): use the package's own alias
//   - inside a package: only its own alias (`@core/*` in core, …)
//   - across packages: only a public entry (`@jobbuddy/<pkg>`; shared also has `/look` and `/motion`), never
//     `@jobbuddy/<pkg>/src/…`
import js from '@eslint/js';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Own alias per workspace; every other internal alias is off-limits there. */
const WORKSPACES = {
  'packages/shared': ['@shared'],
  'packages/db': ['@db'],
  'packages/core': ['@core', '@core-test'],
  'apps/api': ['@api', '@api-test'],
  'apps/web': ['@web'],
  'apps/mobile': ['@mobile'],
};
const ALL_ALIASES = Object.values(WORKSPACES).flat();

/** The mobile app loads whole modules, so one icon from the package's entry brings in all 2,000. */
const ONE_ICON_AT_A_TIME = {
  regex: '^lucide-react-native$',
  message: 'Import icons from @mobile/components/ui/icons, and add new ones there.',
};
const OUR_OWN_CONFIRMATION = {
  regex: '^react-native$',
  importNames: ['Alert'],
  message: 'Ask with askFirst from @mobile/components/ui, so every confirmation looks like the app.',
};

const importRules = (ownAliases, extra = []) => [
  'error',
  {
    patterns: [
      { regex: '^\\.{1,2}(/|$)', message: 'Use the package alias (e.g. @core/…) instead of a relative import.' },
      {
        regex: '^@jobbuddy/(?!shared/(look|motion)$)[^/]+/',
        message:
          'Import other packages only through a public entry: @jobbuddy/<pkg>, @jobbuddy/shared/look or @jobbuddy/shared/motion.',
      },
      ...extra,
      ...ALL_ALIASES.filter(a => !ownAliases.includes(a)).map(alias => ({
        group: [`${alias}/*`],
        message: `${alias}/* belongs to another package. Use its public entry @jobbuddy/<pkg> instead.`,
      })),
    ],
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.turbo/**',
      '**/.data/**',
      // Local tool folders at the root (git-ignored, not project code)
      '.*/**',
      '**/.next/**',
      '**/next-env.d.ts',
      'packages/db/migrations/**',
      'apps/mobile/{android,ios}/**', // native projects and their build output
      'apps/mobile/nodejs-assets/**', // generated server bundle (scripts/build-backend.mjs)
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-console': 'off', // server logs go to stdout / logcat
    },
  },

  // Per-workspace import boundaries.
  ...Object.entries(WORKSPACES).map(([dir, own]) => ({
    files: [`${dir}/**/*.{ts,tsx}`],
    rules: {
      'no-restricted-imports': importRules(
        own,
        dir === 'apps/mobile' ? [ONE_ICON_AT_A_TIME, OUR_OWN_CONFIRMATION] : [],
      ),
    },
  })),

  // Web app: browser globals, React hooks rules and Next.js rules.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks, '@next/next': nextPlugin },
    settings: { next: { rootDir: 'apps/web' } },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
    },
  },
  // Mobile app: React Native globals and React hooks rules.
  {
    files: ['apps/mobile/**/*.{ts,tsx}'],
    languageOptions: { globals: { __DEV__: 'readonly' } },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  // Mobile's Babel, Metro and entry files are CommonJS/RN conventions, not app code.
  {
    files: ['apps/mobile/*.js', 'apps/mobile/scripts/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.node, __DEV__: 'readonly' } },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  // shadcn primitives are generated; keep them as the generator wrote them.
  {
    files: ['apps/web/src/components/ui/**/*.tsx'],
    rules: { '@typescript-eslint/consistent-type-imports': 'off' },
  },

  // Tests read supertest's untyped `res.body`; asserting on it is the point, so allow `any` access there.
  {
    files: ['**/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
    },
  },

  // Plain JS config files are not part of any tsconfig.
  { files: ['**/*.{js,mjs,cjs}'], ...tseslint.configs.disableTypeChecked },

  // Last: turn off rules that conflict with Prettier.
  prettier,
);
