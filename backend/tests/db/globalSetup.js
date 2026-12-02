'use strict';

// globalSetup de la suite con PostgreSQL real (jest.db.config.js). Se ejecuta UNA vez, en el
// proceso principal de Jest, antes de cargar ningún test.
//
//   1. Sin DATABASE_URL_TEST  -> avisa y termina SIN error (los tests se auto-omiten: describe.skip).
//   2. Con DATABASE_URL_TEST  -> exige que sea una URL de PostgreSQL cuya base de datos tenga
//      "test" en el nombre (protege la BD de desarrollo) y aborta si no es así.
//   3. Si pasa la protección  -> `prisma db push --force-reset` deja la base con el schema vacío.
//      OJO: --force-reset BORRA todo el contenido de esa base (por eso la protección del paso 2).
//
// Se usa `db push` (y no `migrate deploy`) porque la base de pruebas se recrea desde cero en cada ejecución.
// Se usa --skip-generate: el cliente Prisma debe estar generado (`npm run prisma:generate`).

const path = require('path');
const { execSync } = require('child_process');

const RAIZ_BACKEND = path.resolve(__dirname, '../..');

/** URL de PostgreSQL -> { protocolo, host, nombreBd } (o null si no es una URL válida). */
function leerUrl(texto) {
  try {
    const url = new URL(texto);
    return {
      protocolo: url.protocol,
      host: url.host,
      nombreBd: decodeURIComponent(url.pathname.replace(/^\//, '')),
    };
  } catch {
    return null;
  }
}

// Aborta toda la ejecución (Jest termina con código 1 y muestra este mensaje) antes de tocar la BD.
function abortar(motivo) {
  throw new Error(`[tests/db] ABORTADO: ${motivo} No se ha tocado ninguna base de datos.`);
}

module.exports = async function globalSetup() {
  const urlTest = process.env.DATABASE_URL_TEST;

  if (!urlTest) {
    console.warn(
      [
        '',
        '[tests/db] AVISO: DATABASE_URL_TEST no está definida -> se OMITEN las pruebas contra PostgreSQL real.',
        '[tests/db] Para ejecutarlas, crea la base `vetsaas_test` y exporta DATABASE_URL_TEST (ver tests/README.md).',
        '',
      ].join('\n')
    );
    return;
  }

  const datos = leerUrl(urlTest);
  if (!datos || !['postgresql:', 'postgres:'].includes(datos.protocolo)) {
    abortar('DATABASE_URL_TEST no es una URL de PostgreSQL válida (postgresql://usuario:clave@host:puerto/vetsaas_test).');
  }
  if (!datos.nombreBd) {
    abortar('DATABASE_URL_TEST no indica el nombre de la base de datos.');
  }
  if (!datos.nombreBd.toLowerCase().includes('test')) {
    abortar(
      `el nombre de la base de datos ("${datos.nombreBd}") no contiene "test". ` +
        'Esta suite ejecuta `prisma db push --force-reset` y TRUNCATE, que borran todos los datos; ' +
        'usa una base dedicada, por ejemplo vetsaas_test.'
    );
  }

  console.log(`\n[tests/db] Preparando la base "${datos.nombreBd}" en ${datos.host} (prisma db push --force-reset)...`);
  try {
    execSync('npx prisma db push --force-reset --skip-generate', {
      cwd: RAIZ_BACKEND,
      env: { ...process.env, DATABASE_URL: urlTest },
      stdio: 'inherit',
    });
  } catch (err) {
    throw new Error(
      '[tests/db] No se pudo preparar la base de pruebas con `prisma db push`. ' +
        'Comprueba que PostgreSQL esté en marcha, que la base exista y que DATABASE_URL_TEST sea correcta. ' +
        `(${err.message})`
    );
  }
};
