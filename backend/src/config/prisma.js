'use strict';

const { PrismaClient } = require('@prisma/client');
const env = require('./env'); // garantiza que .env esté cargado antes de crear el cliente

// Única instancia de PrismaClient para toda la aplicación (el caché de módulos de Node
// garantiza que todos los require() reciben la misma).
const prisma = new PrismaClient({
  log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

module.exports = prisma;
