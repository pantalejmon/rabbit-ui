import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { fileNameRule } from './eslint/file-name.rule.js';

/** Core has no package root: import the file that defines the thing. */
/** Packages already following the code-quality rules of CLAUDE.md; the list grows until it is everything. */
const QUALITY_RULES_FILES = ['apps/server/**/*.ts'];
/** Function files that become classes in the next step and keep their names until then. */
const AWAITING_CLASSES = [
  'apps/server/src/modules/connections/management-client-factory.ts',
  'apps/server/src/modules/connections/topology-resources.ts',
  'apps/server/src/modules/messages/stream-reader.ts',
  'apps/server/src/modules/shovels/shovel-check.ts',
  'apps/server/src/modules/topology/amqp-queue-mover.ts',
  'apps/server/src/modules/topology/client-source.ts',
  'apps/server/src/modules/topology/topology-source.ts',
];

const CORE_ROOT_IMPORT = {
  regex: '^@rabbit-ui/core$',
  message: 'Import from the defining file, e.g. @rabbit-ui/core/topology/build.',
};

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**', 'apps/desktop/release/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      curly: ['error', 'all'],
      'no-restricted-imports': ['error', { patterns: [CORE_ROOT_IMPORT] }],
    },
  },
  {
    // CLAUDE.md#code-style--design-rules: names, boundary types, file names
    files: QUALITY_RULES_FILES,
    plugins: { local: { rules: { 'file-name': fileNameRule } } },
    rules: {
      'id-length': ['error', { min: 2, exceptions: ['_'], properties: 'never' }],
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/no-extraneous-class': 'error',
      'local/file-name': 'error',
    },
  },
  {
    files: AWAITING_CLASSES,
    rules: { 'local/file-name': 'off' },
  },
  {
    // platform/ is what every module uses; it must never depend on a module
    files: ['apps/server/src/platform/**/*.ts', 'packages/ui/src/platform/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            CORE_ROOT_IMPORT,
            {
              group: ['@modules/*', '**/modules/*', '**/modules/**'],
              message: 'platform/ must not import a module.',
            },
          ],
        },
      ],
    },
  },
  {
    files: [
      'packages/core/**/*.ts',
      'apps/server/**/*.ts',
      'apps/desktop/**/*.{ts,mjs}',
      'packages/ui/scripts/**/*.mjs',
      'dev/**/*.{js,mjs}',
      'eslint/**/*.js',
      '*.js',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['packages/ui/**/*.{ts,tsx}', 'packages/ui/public/**/*.js'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Hooks and constants live next to their components on purpose; HMR falls back to a reload.
      'react-refresh/only-export-components': 'off',
    },
  },
);
