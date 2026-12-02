'use strict';

// Claves de archivo (comunes a los tres drivers). El servicio solo conoce la CLAVE (`logos/<uuid>.<ext>`):
// nunca sabe si el archivo vive en disco, en la base de datos o en memoria.

const crypto = require('crypto');

// Tipos que acepta el almacenamiento (la lista blanca de los logos) y su extensión en la clave.
const EXTENSION_POR_MIME = Object.freeze({
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
});
const MIME_POR_EXTENSION = Object.freeze({ png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' });

// Forma EXACTA de una clave válida. Sin barras extra ni puntos: imposible escapar de la carpeta raíz.
// Carpetas: logos (marca de la clínica), productos (imagen de un producto de la tienda) y adopciones (fotos de
// mascotas en adopción).
const CARPETAS = Object.freeze(['logos', 'productos', 'adopciones']);
const CLAVE_RE = /^(logos|productos|adopciones)\/[0-9a-f-]{36}\.(png|jpg|webp)$/;

/** `<carpeta>/<uuid>.<ext>` para un mime de la lista blanca; lanza si la carpeta o el mime no son válidos. */
function nuevaClave(carpeta, mime) {
  if (!CARPETAS.includes(carpeta)) throw new Error(`Carpeta de almacenamiento no permitida: ${carpeta}`);
  const extension = EXTENSION_POR_MIME[mime];
  if (!extension) throw new Error(`Tipo de archivo no permitido en el almacenamiento: ${mime}`);
  return `${carpeta}/${crypto.randomUUID()}.${extension}`;
}

/**
 * Clave con la que se guarda un archivo: la que se pide EXPRESAMENTE (solo la usa la migración de logos, que debe
 * conservar la clave que ya referencia la clínica; se valida igual que cualquier otra) o una nueva.
 */
function claveParaGuardar({ clave, carpeta, mime }) {
  if (clave === undefined) return nuevaClave(carpeta, mime);
  exigirClaveValida(clave);
  if (mimeDeClave(clave) !== mime) throw new Error('El tipo del archivo no coincide con la extensión de la clave');
  return clave;
}

/** Lanza si `clave` no tiene la forma exacta de una clave generada por `nuevaClave`. */
function exigirClaveValida(clave) {
  if (typeof clave !== 'string' || !CLAVE_RE.test(clave)) throw new Error('Clave de archivo inválida');
  return clave;
}

/** Mime deducido de la extensión de una clave válida (lo usa el driver local, que no guarda metadatos). */
const mimeDeClave = (clave) => MIME_POR_EXTENSION[clave.slice(clave.lastIndexOf('.') + 1)];

module.exports = { CARPETAS, CLAVE_RE, EXTENSION_POR_MIME, nuevaClave, claveParaGuardar, exigirClaveValida, mimeDeClave };
