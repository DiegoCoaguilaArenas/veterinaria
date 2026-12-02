'use strict';

// Driver `memoria`: un Map en el proceso. Solo para Jest y para el servidor fake de Postman (nada persiste).

const { claveParaGuardar, exigirClaveValida } = require('./claves');

function crearAlmacenMemoria() {
  const archivos = new Map();

  return {
    nombre: 'memoria',

    async guardar({ contenido, mime, carpeta, clave: pedida }) {
      const clave = claveParaGuardar({ clave: pedida, carpeta, mime });
      archivos.set(clave, { contenido: Buffer.from(contenido), mime });
      return clave;
    },

    async leer(clave) {
      exigirClaveValida(clave);
      const archivo = archivos.get(clave);
      return archivo ? { contenido: Buffer.from(archivo.contenido), mime: archivo.mime } : null;
    },

    async eliminar(clave) {
      exigirClaveValida(clave);
      archivos.delete(clave);
    },

    // Solo para pruebas: cuántos archivos hay y vaciado.
    tamano: () => archivos.size,
    claves: () => [...archivos.keys()],
    vaciar: () => archivos.clear(),
  };
}

module.exports = { crearAlmacenMemoria };
