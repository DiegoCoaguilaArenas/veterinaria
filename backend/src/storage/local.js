'use strict';

// Driver `local`: archivos en una carpeta del servidor (UPLOADS_DIR). En Docker/Render el disco es efímero
// salvo que se monte un volumen; por eso allí se usa el driver `bd`.

const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { claveParaGuardar, exigirClaveValida, mimeDeClave } = require('./claves');

/**
 * @param {string} raiz Carpeta de subidas (absoluta). Se crea si falta.
 */
function crearAlmacenLocal(raiz) {
  const base = path.resolve(raiz);

  /**
   * Ruta absoluta de una clave. Doble barrera anti path-traversal: la clave debe tener la forma exacta
   * `logos/<uuid>.<ext>` Y la ruta resuelta debe quedar dentro de la raíz.
   */
  function rutaDe(clave) {
    exigirClaveValida(clave);
    const destino = path.resolve(base, clave);
    if (!destino.startsWith(base + path.sep)) throw new Error('Clave de archivo fuera de la carpeta de subidas');
    return destino;
  }

  return {
    nombre: 'local',

    async guardar({ contenido, mime, carpeta, clave: pedida }) {
      const clave = claveParaGuardar({ clave: pedida, carpeta, mime });
      const destino = rutaDe(clave);
      await fs.mkdir(path.dirname(destino), { recursive: true });
      // Escritura atómica: temporal en la misma carpeta + rename (nunca queda un archivo a medias con la clave real).
      const temporal = `${destino}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      try {
        await fs.writeFile(temporal, contenido);
        await fs.rename(temporal, destino);
      } catch (error) {
        await fs.rm(temporal, { force: true });
        throw error;
      }
      return clave;
    },

    async leer(clave) {
      const destino = rutaDe(clave);
      try {
        return { contenido: await fs.readFile(destino), mime: mimeDeClave(clave) };
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    },

    async eliminar(clave) {
      await fs.rm(rutaDe(clave), { force: true }); // force: no falla si no existe
    },
  };
}

module.exports = { crearAlmacenLocal };
