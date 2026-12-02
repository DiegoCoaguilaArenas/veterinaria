'use strict';

// Abstracción de almacenamiento de archivos (logos). Contrato de TODOS los drivers:
//
//   guardar({ contenido: Buffer, mime, carpeta }) -> clave   ('logos/<uuid>.<ext>')
//        (`clave` opcional: solo para restaurar un archivo con la clave que ya existe; lo usa el script de migración de logos a la BD)
//   leer(clave)    -> { contenido: Buffer, mime } | null     (null si no existe)
//   eliminar(clave)                                          (no falla si no existe)
//
// El driver lo elige env.STORAGE_DRIVER (`local` | `bd` | `memoria`). Los servicios solo guardan y usan la
// CLAVE: cambiar de driver no toca controladores ni servicios.

const path = require('path');
const env = require('../config/env');

const instancias = new Map();

// require diferido: cada driver solo se carga si se usa (p. ej. `bd` arrastra el cliente de Prisma).
const FABRICAS = {
  local: () => require('./local').crearAlmacenLocal(path.resolve(env.UPLOADS_DIR)),
  bd: () => require('./bd').crearAlmacenBd(),
  memoria: () => require('./memoria').crearAlmacenMemoria(),
};

/** Almacén del driver configurado (una instancia por driver durante la vida del proceso). */
function obtenerAlmacen() {
  const driver = env.STORAGE_DRIVER;
  if (!instancias.has(driver)) instancias.set(driver, FABRICAS[driver]());
  return instancias.get(driver);
}

module.exports = { obtenerAlmacen };
