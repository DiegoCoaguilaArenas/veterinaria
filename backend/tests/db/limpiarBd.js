'use strict';

// Limpieza entre tests de la suite con PostgreSQL real. Uso típico en cada archivo de tests/db:
//
//   beforeAll(async () => { prisma = require('../../src/config/prisma'); await prisma.$connect(); });
//   beforeEach(() => limpiarBd(prisma));
//   afterAll(() => prisma.$disconnect());

// Todas las tablas del schema (nombres de @@map). CASCADE cubre el orden de las FK.
const TABLAS = [
  'resenas',
  'invitaciones',
  'clinicas_destacadas',
  'banners',
  'fichas_informativas',
  'recomendaciones',
  'horarios_veterinario',
  'favoritos_clinicas',
  'solicitudes_adopcion',
  'fotos_adopcion',
  'mascotas_adopcion',
  'pedido_items',
  'pedidos',
  'productos',
  'historias_clinicas',
  'citas',
  'mascotas',
  'servicios',
  'usuarios',
  'clinica_especialidades',
  'archivos',
  'clinicas',
];

// Segunda barrera (la primera es tests/db/globalSetup.js): se comprueba la base REAL a la que está
// conectado el cliente antes de ejecutar un TRUNCATE. Se cachea por cliente para no repetir la consulta.
const verificadas = new WeakSet();

async function exigirBaseDePruebas(prisma) {
  if (verificadas.has(prisma)) return;
  const filas = await prisma.$queryRaw`SELECT current_database() AS bd`;
  const bd = String(filas[0].bd);
  if (!bd.toLowerCase().includes('test')) {
    throw new Error(
      `limpiarBd: la base conectada ("${bd}") no contiene "test"; se cancela el TRUNCATE para no borrar datos reales.`
    );
  }
  verificadas.add(prisma);
}

/** Vacía todas las tablas (TRUNCATE ... RESTART IDENTITY CASCADE). Solo sobre una base con "test" en el nombre. */
async function limpiarBd(prisma) {
  await exigirBaseDePruebas(prisma);
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLAS.join(', ')} RESTART IDENTITY CASCADE`);
}

module.exports = { limpiarBd, TABLAS };
