'use strict';

/**
 * Mueve a la base de datos los logos que ya estaban guardados en disco (driver `local`), para pasar a
 * STORAGE_DRIVER=bd sin perder los logos de las clínicas.
 *
 * Recorre las clínicas con `logoClave`, lee cada archivo de la carpeta UPLOADS_DIR y lo escribe en la tabla `archivos`
 * CON LA MISMA CLAVE (la clínica ya la referencia, así que no hay que tocar nada más). Es seguro de repetir:
 *  - si la clave ya está en la base de datos, no hace nada con ella;
 *  - si el archivo falta en disco, avisa y sigue con los demás (esa clínica se queda sin logo servible: 404 LOGO_NO_ENCONTRADO);
 *  - NO borra los archivos de disco (se pueden retirar a mano cuando todo funcione).
 *
 * Uso (local):  npm run prisma:migrar-logos          (UPLOADS_DIR y DATABASE_URL salen de backend/.env)
 * Uso (Docker): docker compose exec api npm run prisma:migrar-logos
 *               (si venías de STORAGE_DRIVER=local, el volumen `uploads` sigue montado en /app/uploads)
 *
 * Exporta `migrarLogosABd` (con los almacenes inyectados) para probarla sin base de datos ni disco reales.
 */

/**
 * @param {object} opciones
 * @param {object} opciones.prisma   Cliente de Prisma (o doble con `clinica.findMany`).
 * @param {object} opciones.origen   Almacén del que se lee (driver `local`).
 * @param {object} opciones.destino  Almacén en el que se escribe (driver `bd`).
 * @param {(texto: string) => void} [opciones.log]
 * @returns {Promise<{ total: number, migrados: number, yaExistian: number, sinArchivo: string[] }>}
 */
async function migrarLogosABd({ prisma, origen, destino, log = () => {} }) {
  const clinicas = await prisma.clinica.findMany({
    where: { logoClave: { not: null } },
    select: { id: true, logoClave: true },
  });

  const resultado = { total: clinicas.length, migrados: 0, yaExistian: 0, sinArchivo: [] };
  for (const { id, logoClave: clave } of clinicas) {
    if (await destino.leer(clave)) {
      resultado.yaExistian += 1;
      continue;
    }
    const archivo = await origen.leer(clave);
    if (!archivo) {
      resultado.sinArchivo.push(clave);
      log(`AVISO: la clínica ${id} referencia ${clave}, pero ese archivo no está en disco.`);
      continue;
    }
    await destino.guardar({ contenido: archivo.contenido, mime: archivo.mime, carpeta: 'logos', clave });
    resultado.migrados += 1;
    log(`Migrado ${clave} (clínica ${id}).`);
  }
  return resultado;
}

module.exports = { migrarLogosABd };

// Ejecución directa: node prisma/migrar-logos-a-bd.js
if (require.main === module) {
  const env = require('../src/config/env');
  const prisma = require('../src/config/prisma');
  const { crearAlmacenLocal } = require('../src/storage/local');
  const { crearAlmacenBd } = require('../src/storage/bd');

  console.log(`Carpeta de origen: ${env.UPLOADS_DIR}`);
  migrarLogosABd({
    prisma,
    origen: crearAlmacenLocal(env.UPLOADS_DIR),
    destino: crearAlmacenBd(prisma),
    log: console.log,
  })
    .then(({ total, migrados, yaExistian, sinArchivo }) => {
      console.log(
        `Clínicas con logo subido: ${total}. Migrados: ${migrados}. Ya estaban en la base de datos: ${yaExistian}. ` +
          `Sin archivo en disco: ${sinArchivo.length}.`
      );
      if (sinArchivo.length > 0) process.exitCode = 1;
    })
    .catch((err) => {
      console.error(`No se pudieron migrar los logos: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
