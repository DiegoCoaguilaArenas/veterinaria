'use strict';

// ESLint (flat config) del backend: Node + CommonJS. Sin Prettier a propósito (no se reformatea el código existente).
// Mismas versiones mayores de eslint / @eslint/js / globals que el frontend. `npm run lint` falla con cualquier aviso.

const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  {
    // Archivos generados o ajenos: colección Postman, informes de cobertura, subidas y migraciones SQL.
    ignores: ['node_modules/**', 'coverage/**', 'uploads/**', 'prisma/migrations/**', 'postman/*.json'],
  },
  js.configs.recommended,
  {
    files: ['**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'commonjs',
      globals: { ...globals.node },
    },
    rules: {
      // Se permiten variables/argumentos "_" y las claves sin usar de una desestructuración de descarte
      // (el mismo criterio que el frontend); los catch sin variable usan `catch {}`.
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true },
      ],
      // Una API en Node usa console solo en los scripts (seed, migraciones, Postman); el código de src/ usa el logger.
      'no-console': 'off',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-var': 'error',
      'prefer-const': 'error',
    },
  },
  {
    // Código de la API: nada de console (los registros van por config/logger.js). env.js es la excepción: el logger depende de él.
    files: ['src/**/*.js'],
    ignores: ['src/config/env.js', 'src/docs/**'],
    rules: { 'no-console': 'error' },
  },
  {
    // Pruebas (Jest): globals de Jest.
    files: ['tests/**/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.jest } },
  },
];
