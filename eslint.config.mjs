// ESLint 10 flat config for the whole monorepo.
// Import rules (PLAN.md §2.1 rule 9):
//   - no relative imports (`./x`, `../x`): use the package's own alias
//   - inside a package: only its own alias (`@core/*` in core, …)
//   - across packages: only the public entry `@jobbuddy/<pkg>`, never `@jobbuddy/<pkg>/src/…`
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** Own alias per workspace; every other internal alias is off-limits there. */
const WORKSPACES = {
  'packages/shared': ['@shared'],
  'packages/db': ['@db'],
  'packages/core': ['@core'],
  'apps/api': ['@api', '@api-test'],
};
const ALL_ALIASES = Object.values(WORKSPACES).flat();

const importRules = ownAliases => [
  'error',
  {
    patterns: [
      { regex: '^\\.{1,2}(/|$)', message: 'Use the package alias (e.g. @core/…) instead of a relative import.' },
      {
        regex: '^@jobbuddy/[^/]+/',
        message: 'Import other packages only through their public entry: @jobbuddy/<pkg>.',
      },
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
      '.yarn/**',
      'packages/db/migrations/**',
      'spikes/**', // throwaway Phase 0 app, not maintained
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
    files: [`${dir}/**/*.ts`],
    rules: { 'no-restricted-imports': importRules(own) },
  })),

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
