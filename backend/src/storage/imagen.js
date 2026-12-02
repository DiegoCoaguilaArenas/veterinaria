'use strict';

// Detección del tipo REAL de una imagen por sus primeros bytes (magic bytes). Lo comparten el logo de la clínica, la
// imagen de un producto y las fotos de las mascotas en adopción: ninguna se fía del nombre ni del tipo declarado.

const { EXTENSION_POR_MIME } = require('./claves');

const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const FIRMA_JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const FIRMA_RIFF = Buffer.from('RIFF');
const FIRMA_WEBP = Buffer.from('WEBP');

const empiezaPor = (buffer, firma, desde = 0) =>
  buffer.length >= desde + firma.length && buffer.subarray(desde, desde + firma.length).equals(firma);

/**
 * Tipo REAL de una imagen por sus primeros bytes: ignora por completo el nombre y el tipo que declara el cliente.
 * PNG (89 50 4E 47 0D 0A 1A 0A), JPEG (FF D8 FF) y WebP ("RIFF" + 4 bytes de tamaño + "WEBP").
 * Devuelve { mime, ext } o null (SVG, GIF, texto, vacío, truncado...). Nunca lanza.
 */
function detectarTipoImagen(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (empiezaPor(buffer, FIRMA_PNG)) return { mime: 'image/png', ext: 'png' };
  if (empiezaPor(buffer, FIRMA_JPEG)) return { mime: 'image/jpeg', ext: 'jpg' };
  if (empiezaPor(buffer, FIRMA_RIFF) && empiezaPor(buffer, FIRMA_WEBP, 8)) return { mime: 'image/webp', ext: 'webp' };
  return null;
}

/** Extensión del archivo (`png`, `jpg`, `webp`) para un mime de la lista blanca de imágenes. */
const extensionDeMime = (mime) => EXTENSION_POR_MIME[mime];

/**
 * Versión de caché de una imagen guardada: los 8 primeros caracteres del uuid de su clave (`<carpeta>/<uuid>.<ext>`).
 * Cambia en cada subida y permite cachear la imagen un año sin servir una vieja. null si no hay clave.
 */
function versionDeClave(clave) {
  if (!clave) return null;
  return clave.split('/')[1].slice(0, 8);
}

module.exports = { detectarTipoImagen, extensionDeMime, versionDeClave };
