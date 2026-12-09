// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

/**
 * Clean Architecture dependency rule, enforced by the linter:
 * dependencies only point inwards (presentation -> application -> domain;
 * data -> domain). Only src/di (the composition root) sees concrete classes.
 */
const layer = (name) => ({ group: [`@/${name}/*`, `**/${name}/**`], message: `Layer boundary: do not import ${name} here.` });

const FRAMEWORKS = [
  { group: ['react', 'react-native', 'react-native-*', 'expo', 'expo-*', '@expo/*'], message: 'Keep this layer framework-free.' },
  { group: ['zustand', 'zustand/*', '@tanstack/*', '@react-native-async-storage/*'], message: 'Keep this layer free of state/storage libraries.' },
];

const restrict = (files, patterns) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns }] },
});

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.expo/*', 'jest.setup.js'] },

  // Innermost: entities, rules, ports. Pure TypeScript.
  restrict(['src/domain/**'], [
    layer('application'), layer('data'), layer('presentation'), layer('di'), layer('config'), ...FRAMEWORKS,
  ]),
  // Use cases: orchestrate the domain through ports only.
  restrict(['src/application/**'], [
    layer('data'), layer('presentation'), layer('di'), layer('config'), ...FRAMEWORKS,
  ]),
  // Adapters implement domain ports; they never know about use cases or UI.
  restrict(['src/data/**'], [layer('application'), layer('presentation'), layer('di')]),
  // UI talks to use cases via the container, never to adapters directly.
  restrict(['src/presentation/**'], [layer('data'), layer('config')]),
  // Routes only compose screens.
  restrict(['src/app/**'], [layer('data'), layer('application'), layer('domain'), layer('di')]),
]);
