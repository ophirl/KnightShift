// Lint rules: only things that are almost always real bugs (typos, unused or undefined names,
// unreachable code, duplicate keys). Style is not enforced.
// Run: npx eslint@9 --config eslint.config.mjs  (CI does this on every PR; see .github/workflows/tests.yml)
import js from '@eslint/js';
import globals from 'globals';

export default [
    { ignores: ['src/engines/stockfish/**', 'libs/**', 'coach-memory/**', 'tests/fixtures/**', 'assets/**', 'node_modules/**'] },
    js.configs.recommended,
    {
        languageOptions: {
            ecmaVersion: 2023,
            sourceType: 'module',
            globals: { ...globals.browser, ...globals.node, $: 'readonly', jQuery: 'readonly', Chess: 'readonly' },
        },
        rules: {
            'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
            'no-empty': ['error', { allowEmptyCatch: true }],
        },
    },
    { files: ['**/*.cjs'], languageOptions: { sourceType: 'commonjs' } },
];
