import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const sharedConfig = [
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  {
    ignores: [
      '**/dist/**/*',
      'coverage/**/*',
      'node_modules/**/*',
      'samples/**/*.html',
      'packages/parsers/test/fixtures/**/*',
    ],
  },
];

export const parserConfig = [
  tseslint.configs.base,
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'],
  },
  ...sharedConfig,
  {
    // Base JS/TS rules run in eslint.config.js, so their disable directives appear unused in plugin-only passes.
    linterOptions: {
      reportUnusedDisableDirectives: 'off',
    },
  },
];

export default [js.configs.recommended, ...tseslint.configs.recommended, ...sharedConfig];
