'use strict';

// Driver `bd`: el archivo vive en la tabla `archivos` (columna Bytes). Sobrevive a reinicios y a despliegues,
// que es lo que necesitan Docker y Render (disco efímero). Es el único archivo de `storage/` que usa Prisma.

const { claveParaGuardar, exigirClaveValida } = require('./claves');

/**
 * @param {object} [prisma] Cliente de Prisma (por defecto el de la app; las pruebas pasan el fake).
 */
function crearAlmacenBd(prisma = require('../config/prisma')) {
  return {
    nombre: 'bd',

    async guardar({ contenido, mime, carpeta, clave: pedida }) {
      const clave = claveParaGuardar({ clave: pedida, carpeta, mime });
      await prisma.archivo.create({ data: { clave, mime, tamano: contenido.length, contenido } });
      return clave;
    },

    async leer(clave) {
      exigirClaveValida(clave);
      const fila = await prisma.archivo.findUnique({ where: { clave } });
      // Prisma devuelve Bytes como Uint8Array: el contrato del almacén es siempre Buffer.
      return fila ? { contenido: Buffer.from(fila.contenido), mime: fila.mime } : null;
    },

    async eliminar(clave) {
      exigirClaveValida(clave);
      await prisma.archivo.deleteMany({ where: { clave } }); // idempotente: 0 filas no es un error
    },
  };
}

module.exports = { crearAlmacenBd };
