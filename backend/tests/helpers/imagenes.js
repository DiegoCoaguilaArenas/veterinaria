'use strict';

/**
 * Archivos binarios de prueba para la subida del logo. Solo importan los PRIMEROS BYTES (el tipo se detecta por
 * magic bytes), pero el PNG es una imagen real de 1x1 píxel para poder abrirlo en un visor.
 */

const PNG_VALIDO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

// JPEG: SOI (FF D8) + marcador APP0 (FF E0) + "JFIF"...
const JPEG_VALIDO = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0'), Buffer.alloc(16)]);

// WebP: "RIFF" + tamaño (4 bytes LE) + "WEBP" + chunk "VP8 "
const WEBP_VALIDO = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x1a, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 '),
  Buffer.alloc(14),
]);

const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
const GIF = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(16)]);
const TEXTO = Buffer.from('esto no es una imagen, aunque se llame logo.png');
// RIFF de otro tipo (WAV): empieza igual que un WebP pero no dice "WEBP" en los bytes 8-11.
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x24, 0, 0, 0]), Buffer.from('WAVEfmt '), Buffer.alloc(8)]);

/** PNG válido relleno con ceros hasta `bytes` de tamaño total (para probar el límite de 1 MiB). */
function pngDeTamano(bytes) {
  return Buffer.concat([PNG_VALIDO, Buffer.alloc(Math.max(0, bytes - PNG_VALIDO.length))]);
}

module.exports = { PNG_VALIDO, JPEG_VALIDO, WEBP_VALIDO, SVG, GIF, TEXTO, WAV, pngDeTamano };
