'use strict';

// setupFiles de la suite con PostgreSQL real (jest.db.config.js): se ejecuta tras env.js.
// Si existe DATABASE_URL_TEST, la app y Prisma usan esa base en lugar de la URL falsa de env.js.
require('./env');

if (process.env.DATABASE_URL_TEST) {
  process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
}
