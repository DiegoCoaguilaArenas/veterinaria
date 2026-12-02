'use strict';

/**
 * Archivos de prueba para la carpeta 17 de la colección (subida del logo con multipart/form-data).
 *
 * Newman (y el Runner de Postman) leen los archivos de un formdata desde el DISCO: la colección referencia
 * `postman/fixtures/<nombre>` relativo al "working directory" (la carpeta `backend`). Esta librería los GENERA de forma
 * determinista, así que no hay binarios "misteriosos" en el repositorio y el mayor (1 MiB + 1 byte) no se versiona.
 *
 *   asegurarFixtures()   crea/actualiza los archivos que falten o estén desactualizados (lo llaman
 *                        `npm run postman:build` y `npm run postman:test`)
 *
 * Solo importan los primeros bytes (el servidor detecta el tipo por magic bytes): el PNG es una imagen real de 1x1 píxel.
 */

const fs = require('fs');
const path = require('path');

const DIRECTORIO_FIXTURES = path.join(__dirname, '..', 'fixtures');
const MAX_BYTES_LOGO = 1024 * 1024; // el límite de la API (src/middlewares/subirArchivo.js)

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0'), Buffer.alloc(16)]);
const SVG = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>\n',
  'utf8'
);
const TEXTO = Buffer.from('Esto no es una imagen: es texto que alguien renombro a .png\n', 'utf8');
const PNG_GRANDE = Buffer.concat([PNG, Buffer.alloc(MAX_BYTES_LOGO + 1 - PNG.length)]); // 1 MiB + 1 byte

/** Nombre del archivo -> contenido. Las rutas que usa la colección son `postman/fixtures/<nombre>`. */
const FIXTURES = Object.freeze({
  'logo.png': PNG,
  'logo-2.jpg': JPEG,
  'logo.svg': SVG,
  'no-es-imagen.png': TEXTO,
  'logo-grande.png': PNG_GRANDE,
});

/** Ruta (relativa a `backend`) con la que la colección referencia un fixture. */
const rutaFixture = (nombre) => `postman/fixtures/${nombre}`;

/** Escribe los fixtures que falten o difieran. Devuelve los nombres escritos. */
function asegurarFixtures(directorio = DIRECTORIO_FIXTURES) {
  fs.mkdirSync(directorio, { recursive: true });
  const escritos = [];
  for (const [nombre, contenido] of Object.entries(FIXTURES)) {
    const destino = path.join(directorio, nombre);
    const vigente = fs.existsSync(destino) && fs.statSync(destino).size === contenido.length && fs.readFileSync(destino).equals(contenido);
    if (!vigente) {
      fs.writeFileSync(destino, contenido);
      escritos.push(nombre);
    }
  }
  return escritos;
}

module.exports = { FIXTURES, DIRECTORIO_FIXTURES, MAX_BYTES_LOGO, rutaFixture, asegurarFixtures };
