'use strict';

const { extensionDeMime } = require('../storage/imagen');

/**
 * Responde con una imagen guardada (logo, producto o foto de adopción) con las cabeceras defensivas:
 *  - X-Content-Type-Options: nosniff        el navegador no la reinterpreta como otro tipo;
 *  - Content-Security-Policy: sandbox       si fuera un archivo políglota, no ejecuta nada;
 *  - Content-Disposition: inline            se muestra, no se descarga;
 *  - Cache-Control: immutable (un año)      la URL lleva ?v= y cambia en cada subida;
 *  - Cross-Origin-Resource-Policy: cross-origin  la SPA (otro origen en Render) puede mostrarla.
 *
 * @param {import('express').Response} res
 * @param {{ contenido: Buffer, mime: string }} archivo
 * @param {string} nombre Nombre base del archivo en Content-Disposition (sin extensión): 'logo', 'producto'...
 */
function enviarImagen(res, { contenido, mime }, nombre) {
  res.set({
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Content-Disposition': `inline; filename="${nombre}.${extensionDeMime(mime)}"`,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  });
  return res.status(200).send(contenido);
}

module.exports = { enviarImagen };
