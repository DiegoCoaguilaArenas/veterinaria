'use strict';

/**
 * Copia a la base de datos TODAS las imágenes que están en disco (driver `local`) y que la base referencia: logos de clínicas,
 * imágenes de productos y fotos de mascotas en adopción.
 *
 * Hace falta cuando el seed (o la app) se ejecutó desde un ordenador contra una base remota sin `STORAGE_DRIVER=bd`: la base
 * guarda las claves, pero los archivos se quedaron en el disco del ordenador y el servidor responde 404.
 *
 * Es seguro de repetir: lo que ya está en la tabla `archivos` no se toca, un archivo que falte en disco se avisa y se sigue,
 * y no borra nada.
 *
 * Uso:  npm run prisma:migrar-imagenes   (UPLOADS_DIR y DATABASE_URL salen de backend/.env; una DATABASE_URL ya definida
 *       en la terminal tiene prioridad, que es como se apunta a la base remota).
 *
 * Exporta `migrarImagenesABd` (con los almacenes inyectados) para probarla sin base de datos ni disco reales.
 */

/** Claves de archivo que la base referencia, sin repetidas. */
async function clavesReferenciadas(prisma) {
  const [clinicas, productos, fotos] = await Promise.all([
    prisma.clinica.findMany({ select: { logoClave: true } }),
    prisma.producto.findMany({ select: { imagenClave: true } }),
    prisma.fotoAdopcion.findMany({ select: { clave: true } }),
  ]);
  return [...new Set([...clinicas.map((c) => c.logoClave), ...productos.map((p) => p.imagenClave), ...fotos.map((f) => f.clave)])].filter(Boolean);
}

/**
 * @param {object} opciones
 * @param {object} opciones.prisma   Cliente de Prisma (o doble).
 * @param {object} opciones.origen   Almacén del que se lee (driver `local`).
 * @param {object} opciones.destino  Almacén en el que se escribe (driver `bd`).
 * @param {(texto: string) => void} [opciones.log]
 * @returns {Promise<{ total: number, copiadas: number, yaEstaban: number, sinArchivo: string[] }>}
 */
async function migrarImagenesABd({ prisma, origen, destino, log = () => {} }) {
  const claves = await clavesReferenciadas(prisma);
  const resultado = { total: claves.length, copiadas: 0, yaEstaban: 0, sinArchivo: [] };
  for (const clave of claves) {
    if (await destino.leer(clave)) {
      resultado.yaEstaban += 1;
      continue;
    }
    const archivo = await origen.leer(clave);
    if (!archivo) {
      resultado.sinArchivo.push(clave);
      log(`AVISO: la base referencia ${clave}, pero ese archivo no está en disco.`);
      continue;
    }
    await destino.guardar({ contenido: archivo.contenido, mime: archivo.mime, carpeta: clave.split('/')[0], clave });
    resultado.copiadas += 1;
  }
  return resultado;
}

module.exports = { migrarImagenesABd };

// Ejecución directa: node prisma/migrar-imagenes-a-bd.js
if (require.main === module) {
  const env = require('../src/config/env');
  const prisma = require('../src/config/prisma');
  const { crearAlmacenLocal } = require('../src/storage/local');
  const { crearAlmacenBd } = require('../src/storage/bd');

  // Solo el servidor y la base: la cadena de conexión lleva la contraseña y nunca se imprime.
  const destinoBd = new URL(process.env.DATABASE_URL);
  console.log(`Carpeta de origen: ${env.UPLOADS_DIR}`);
  console.log(`Base de destino: ${destinoBd.host}${destinoBd.pathname}`);
  migrarImagenesABd({ prisma, origen: crearAlmacenLocal(env.UPLOADS_DIR), destino: crearAlmacenBd(prisma), log: console.log })
    .then(({ total, copiadas, yaEstaban, sinArchivo }) => {
      console.log(`Imágenes referenciadas: ${total}. Copiadas: ${copiadas}. Ya estaban: ${yaEstaban}. Sin archivo en disco: ${sinArchivo.length}.`);
      if (sinArchivo.length > 0) process.exitCode = 1;
    })
    .catch((err) => {
      console.error(`No se pudieron copiar las imágenes: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
