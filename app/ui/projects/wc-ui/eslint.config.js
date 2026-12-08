// @ts-check
// @wc/ui lint: the root rules with the library's `wc` selector prefix.
// Run: npx eslint -c projects/wc-ui/eslint.config.js "projects/wc-ui/src/**/*.{ts,html}"
const { defineConfig } = require('eslint/config');
const rootConfig = require('../../eslint.config.js');

module.exports = defineConfig([
  ...rootConfig,
  {
    files: ['**/*.ts'],
    rules: {
      '@angular-eslint/directive-selector': ['error', { type: 'attribute', prefix: 'wc', style: 'camelCase' }],
      '@angular-eslint/component-selector': ['error', { type: ['element', 'attribute'], prefix: 'wc', style: 'kebab-case' }],
    },
  },
  {
    files: ['**/*.html'],
    rules: {
      // wcIconButton takes its accessible name from the required 'label' input (rendered as aria-label).
      '@angular-eslint/template/elements-content': ['error', { allowList: ['label', 'aria-label'] }],
    },
  },
]);
