'use strict';

/**
 * recoger-evidencias-s5.js — Sesión 5. Reúne evidencia REAL en sesion05/evidencias.json:
 *   1. La colección de la sesión ejecutada con Newman contra una API en marcha (argumento: URL base).
 *   2. La base de datos PostgreSQL local (consultas de SOLO LECTURA al catálogo: tablas, claves foráneas, migraciones).
 * Uso desde la raíz:  node docs/informe/sesion05/recoger-evidencias-s5.js http://localhost:3100/api
 * No lee ni imprime el .env: Prisma lo carga él mismo. Los tokens se sustituyen por «…».
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const RAIZ = path.resolve(__dirname, '../../..');
const BACKEND = path.join(RAIZ, 'backend');
const newman = require(path.join(BACKEND, 'node_modules/newman'));
const BASE = process.argv[2] || 'http://localhost:3100/api';
const DIR = path.join(__dirname, 'postman');

const sinTokens = (t) => t.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '…');

function coleccion() {
  return new Promise((resolve, reject) => {
    newman.run(
      {
        collection: path.join(DIR, 'Clinipet-Sesion5.postman_collection.json'),
        environment: path.join(DIR, 'Clinipet-Sesion5.postman_environment.json'),
        envVar: [{ key: 'baseUrl', value: BASE }],
        reporters: [],
      },
      (error, resumen) => (error ? reject(error) : resolve(resumen))
    );
  });
}

async function baseDeDatos() {
  process.chdir(BACKEND);
  const { PrismaClient } = require(path.join(BACKEND, 'node_modules/@prisma/client'));
  const prisma = new PrismaClient();
  try {
    const [version] = await prisma.$queryRaw`SELECT version() AS v`;
    const tablas = await prisma.$queryRaw`
      SELECT c.table_name AS tabla, count(*)::int AS columnas
      FROM information_schema.columns c JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema
      WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      GROUP BY c.table_name ORDER BY c.table_name`;
    const foraneas = await prisma.$queryRaw`
      SELECT tc.table_name AS tabla, kcu.column_name AS columna, ccu.table_name AS referencia, rc.delete_rule AS borrado
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name
      JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name
      JOIN information_schema.referential_constraints rc ON rc.constraint_name = tc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
      ORDER BY tc.table_name, kcu.column_name`;
    const columnasProductos = await prisma.$queryRaw`
      SELECT column_name AS columna, udt_name AS tipo, is_nullable AS nulo
      FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'productos' ORDER BY ordinal_position`;
    const migraciones = await prisma.$queryRaw`SELECT migration_name AS nombre, finished_at AS aplicada FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name`;
    return { motor: String(version.v).split(',')[0], tablas, foraneas, columnasProductos, migraciones };
  } finally {
    await prisma.$disconnect();
  }
}

(async () => {
  const resumen = await coleccion();
  const peticiones = resumen.run.executions.map((e) => {
    let cuerpo = e.response && e.response.stream ? e.response.stream.toString('utf8') : '';
    try {
      cuerpo = JSON.stringify(JSON.parse(cuerpo), null, 2);
    } catch {
      /* sin cuerpo */
    }
    return {
      nombre: e.item.name,
      metodo: e.request.method,
      ruta: e.request.url.toString().replace(BASE, ''),
      envio: e.request.body && e.request.body.raw ? sinTokens(e.request.body.raw) : null,
      estado: e.response ? e.response.code : null,
      textoEstado: e.response ? e.response.status : null,
      cuerpo: sinTokens(cuerpo),
      aserciones: (e.assertions || []).map((a) => ({ nombre: a.assertion, ok: !a.error })),
    };
  });
  const s = resumen.run.stats;

  const bd = await baseDeDatos();
  const estadoMigraciones = execSync('npx prisma migrate status', { cwd: BACKEND, encoding: 'utf8' })
    .split('\n')
    .map((l) => l.replace(/\r/g, ''))
    .filter((l) => l.trim());
  const sh = (c) => execSync(c, { encoding: 'utf8', cwd: RAIZ }).trim();

  const evidencias = {
    fecha: new Date().toISOString(),
    base: BASE,
    node: process.version,
    totales: { peticiones: s.requests.total, aserciones: s.assertions.total, fallidas: s.assertions.failed },
    peticiones,
    bd,
    estadoMigraciones,
    git: { commits: sh('git log --oneline -5').split('\n') },
  };
  fs.writeFileSync(path.join(__dirname, 'evidencias.json'), JSON.stringify(evidencias, null, 2));
  console.log('totales:', evidencias.totales);
  for (const p of peticiones) console.log(`${p.aserciones.every((a) => a.ok) ? 'ok  ' : 'FALLA'} ${p.estado} ${p.metodo.padEnd(6)} ${p.nombre}`);
  console.log(`BD: ${bd.motor} · ${bd.tablas.length} tablas · ${bd.foraneas.length} claves foráneas · ${bd.migraciones.length} migraciones`);
  console.log(estadoMigraciones.join('\n'));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
