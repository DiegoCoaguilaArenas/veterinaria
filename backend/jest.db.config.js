'use strict';

// Configuración de Jest de la suite OPCIONAL contra PostgreSQL real (npm run test:integration).
//
// - NO forma parte de `npm test` (jest.config.js solo recoge tests/unit y tests/integration).
// - Usa la app real y el cliente Prisma real (sin fake) contra la base indicada en DATABASE_URL_TEST.
// - Sin DATABASE_URL_TEST el globalSetup avisa y los tests se omiten (skipped): termina con código 0.
// - Un solo worker: todos los archivos comparten la misma base y se limpian con TRUNCATE.
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  testMatch: ['<rootDir>/tests/db/**/*.test.js'],
  // env.js fija el entorno de pruebas; env.db.js apunta DATABASE_URL a DATABASE_URL_TEST (si existe).
  setupFiles: ['<rootDir>/tests/setup/env.js', '<rootDir>/tests/setup/env.db.js'],
  // Valida el nombre de la base (debe contener "test") y la prepara con `prisma db push --force-reset`.
  globalSetup: '<rootDir>/tests/db/globalSetup.js',
  maxWorkers: 1,
  testTimeout: 30000,
};
