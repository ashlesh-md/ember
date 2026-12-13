// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

/**
 * Architecture rules, enforced by the linter.
 *
 * 1. Feature modules (src/features/<name>) are vertical slices. Other code may
 *    use a feature only through its public entry points, `@/features/<name>`
 *    (UI and types) and `@/features/<name>/module` (wiring), never its internals, and feature dependencies point one way (no cycles):
 *        home -> chat -> characters,   home -> preferences,   chat -> preferences,
 *        memory -> characters
 *    Only presentation code crosses features; domain and application never do.
 *
 * 2. Inside every module, Clean Architecture layers point inwards:
 *        presentation -> application -> domain;   data -> domain
 *    The domain and application layers stay free of React, Expo and libraries.
 *
 * 3. shared/ is the kernel every feature builds on; it imports no feature.
 *    core/ is the app shell that composes features; only routes import it.
 */

const FEATURE_INTERNALS = {
  // Two public entry points per feature: `index` (screens, hooks, types) and
  // `module` (UI-free dependency wiring for the app shell). Everything else is private.
  group: ['@/features/*/**', '!@/features/*/module'],
  message: 'Use another feature only through `@/features/<name>` or `@/features/<name>/module`.',
};
const CORE = { group: ['@/core', '@/core/**'], message: 'Only routes may import the app shell (core).' };
const feature = (from, to) => ({
  group: [`@/features/${to}`, `@/features/${to}/**`],
  message: `The ${from} feature must not depend on the ${to} feature.`,
});
const ANY_FEATURE = {
  group: ['@/features', '@/features/**'],
  message: 'Domain and application layers must not reach into other features.',
};
const layer = (name) => ({
  group: [`**/${name}/**`, `**/${name}`],
  message: `Layer boundary: do not import from a ${name} layer here.`,
});
const FRAMEWORKS = {
  group: [
    'react', 'react-native', 'react-native-*', 'expo', 'expo-*', '@expo/*',
    'zustand', 'zustand/*', '@tanstack/*', '@react-native-async-storage/*',
  ],
  message: 'Keep this layer framework-free (no React, Expo, state or storage libraries).',
};

// ESLint merges config blocks per rule by replacing it, so each file glob gets
// the full list of patterns that applies to it.
const restrict = (files, patterns) => ({ files, rules: { 'no-restricted-imports': ['error', { patterns }] } });

const featureRules = {
  characters: [
    feature('characters', 'chat'), feature('characters', 'home'), feature('characters', 'preferences'),
    feature('characters', 'memory'),
  ],
  chat: [feature('chat', 'home')],
  home: [],
  memory: [feature('memory', 'chat'), feature('memory', 'home'), feature('memory', 'preferences')],
  preferences: [
    feature('preferences', 'chat'), feature('preferences', 'home'), feature('preferences', 'characters'),
    feature('preferences', 'memory'),
  ],
};

const layerRules = {
  domain: [ANY_FEATURE, layer('application'), layer('data'), layer('presentation'), layer('ui'), FRAMEWORKS],
  application: [ANY_FEATURE, layer('data'), layer('presentation'), layer('ui'), FRAMEWORKS],
  data: [layer('application'), layer('presentation'), layer('ui')],
  presentation: [layer('data')],
};

const featureBlocks = Object.entries(featureRules).flatMap(([name, deps]) => [
  restrict([`src/features/${name}/**`], [FEATURE_INTERNALS, CORE, ...deps]),
  ...Object.entries(layerRules).map(([l, rules]) =>
    restrict([`src/features/${name}/${l}/**`], [FEATURE_INTERNALS, CORE, ...deps, ...rules]),
  ),
]);

const SHARED_KERNEL = {
  group: ['@/features', '@/features/**', '@/core', '@/core/**'],
  message: 'shared/ is the kernel: it must not import features or core.',
};

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.expo/*', 'jest.setup.js'] },

  ...featureBlocks,

  restrict(['src/shared/**'], [SHARED_KERNEL]),
  restrict(['src/shared/domain/**'], [SHARED_KERNEL, ...layerRules.domain]),
  restrict(['src/shared/data/**'], [SHARED_KERNEL, ...layerRules.data]),
  restrict(['src/shared/ui/**'], [SHARED_KERNEL, ...layerRules.presentation]),

  restrict(['src/core/**', 'src/app/**'], [FEATURE_INTERNALS]),

  // TRD TR-33: every word the user reads comes from the translations in shared/i18n.
  // The brand name, symbols and punctuation read the same in every language.
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/**/__tests__/**'],
    rules: {
      'react/jsx-no-literals': [
        'error',
        { noStrings: false, ignoreProps: true, allowedStrings: ['Ember', '·', '!', '✓', '✕', '✦', '☰', '⋯', '↑', '▍', '⌕', '⚙︎', '/', '…', '‹', '›', '+', '−', '×', '.', ' '], },
      ],
    },
  },
]);
