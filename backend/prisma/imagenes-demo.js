'use strict';

/**
 * Imágenes de DEMOSTRACIÓN generadas por código (sin descargar nada ni usar fotos protegidas): ilustraciones planas
 * de un animal o de un producto sobre un degradado, codificadas como PNG con `zlib` (sin dependencias nuevas).
 * Son deterministas (mismo nombre -> misma imagen) y pesan unos pocos KB. Al ser creaciones propias del proyecto, no
 * tienen restricciones de derechos de autor.
 *
 * Las usa el seed (prisma/seed.js) y el servidor de prueba sin base de datos (postman/servidor-prueba.js).
 */

const zlib = require('zlib');

const ANCHO = 400;
const ALTO = 300;

// --- PNG ----------------------------------------------------------------------------------------

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = TABLA_CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloque(tipo, datos) {
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const largo = Buffer.alloc(4);
  largo.writeUInt32BE(datos.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([largo, cuerpo, crc]);
}

/** Codifica píxeles RGB (3 bytes por píxel, fila a fila) como PNG de 8 bits sin canal alfa. */
function codificarPng(ancho, alto, rgb) {
  const bytesFila = ancho * 3;
  const crudo = Buffer.alloc((bytesFila + 1) * alto); // cada fila empieza con su tipo de filtro (0 = ninguno)
  for (let y = 0; y < alto; y += 1) rgb.copy(crudo, y * (bytesFila + 1) + 1, y * bytesFila, (y + 1) * bytesFila);
  const cabecera = Buffer.alloc(13);
  cabecera.writeUInt32BE(ancho, 0);
  cabecera.writeUInt32BE(alto, 4);
  cabecera[8] = 8; // profundidad de bits
  cabecera[9] = 2; // color verdadero (RGB)
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloque('IHDR', cabecera),
    bloque('IDAT', zlib.deflateSync(crudo, { level: 9 })),
    bloque('IEND', Buffer.alloc(0)),
  ]);
}

// --- Color y dibujo -----------------------------------------------------------------------------

/** Hash estable de un texto (0 .. 2^32-1). */
function hash(texto) {
  let h = 2166136261;
  for (const c of String(texto)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return h;
}

/** HSL (h 0-360, s y l 0-1) -> [r, g, b] 0-255. */
function hsl(h, s, l) {
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

class Lienzo {
  constructor(ancho, alto) {
    this.ancho = ancho;
    this.alto = alto;
    this.rgb = Buffer.alloc(ancho * alto * 3);
  }

  degradado(arriba, abajo) {
    for (let y = 0; y < this.alto; y += 1) {
      const t = y / (this.alto - 1);
      const color = arriba.map((c, i) => Math.round(c + (abajo[i] - c) * t));
      for (let x = 0; x < this.ancho; x += 1) this.punto(x, y, color);
    }
  }

  punto(x, y, [r, g, b]) {
    if (x < 0 || y < 0 || x >= this.ancho || y >= this.alto) return;
    const i = (y * this.ancho + x) * 3;
    this.rgb[i] = r;
    this.rgb[i + 1] = g;
    this.rgb[i + 2] = b;
  }

  /** Rellena todos los píxeles cuyo centro cumple `dentro(x, y)`. */
  rellenar(x0, y0, x1, y1, dentro, color) {
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(this.alto - 1, Math.ceil(y1)); y += 1) {
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(this.ancho - 1, Math.ceil(x1)); x += 1) {
        if (dentro(x + 0.5, y + 0.5)) this.punto(x, y, color);
      }
    }
  }

  elipse(cx, cy, rx, ry, color) {
    this.rellenar(cx - rx, cy - ry, cx + rx, cy + ry, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, color);
  }

  rectangulo(x, y, ancho, alto, color, radio = 0) {
    this.rellenar(
      x,
      y,
      x + ancho,
      y + alto,
      (px, py) => {
        if (radio === 0) return true;
        const dx = Math.max(x + radio - px, 0, px - (x + ancho - radio));
        const dy = Math.max(y + radio - py, 0, py - (y + alto - radio));
        return dx * dx + dy * dy <= radio * radio;
      },
      color
    );
  }

  triangulo([ax, ay], [bx, by], [cx, cy], color) {
    const signo = (px, py, x1, y1, x2, y2) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2);
    this.rellenar(
      Math.min(ax, bx, cx),
      Math.min(ay, by, cy),
      Math.max(ax, bx, cx),
      Math.max(ay, by, cy),
      (x, y) => {
        const d1 = signo(x, y, ax, ay, bx, by);
        const d2 = signo(x, y, bx, by, cx, cy);
        const d3 = signo(x, y, cx, cy, ax, ay);
        return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
      },
      color
    );
  }

  png() {
    return codificarPng(this.ancho, this.alto, this.rgb);
  }
}

const OSCURO = [45, 45, 55];
const BLANCO = [255, 255, 255];

// --- Ilustraciones ------------------------------------------------------------------------------

/**
 * PNG de una mascota (400x300) con la silueta de su especie. `semilla` (p. ej. el nombre) fija los colores y
 * `variante` (0, 1, 2...) cambia el encuadre para que varias fotos de la misma mascota no sean idénticas.
 * @param {string} especie PERRO | GATO | CONEJO | AVE | OTRO
 */
function imagenDeMascota(semilla, especie, variante = 0) {
  const h = (hash(semilla) % 360) + variante * 24;
  const lienzo = new Lienzo(ANCHO, ALTO);
  lienzo.degradado(hsl(h, 0.55, 0.88), hsl(h + 30, 0.5, 0.74));
  const pelaje = hsl((hash(semilla) >>> 5) % 50 + 15, 0.45, 0.5 - variante * 0.03); // tonos tierra
  const claro = hsl((hash(semilla) >>> 5) % 50 + 15, 0.4, 0.78);
  const dx = (variante % 3) * 22 - 22; // desplazamiento horizontal
  const cx = 200 + dx;

  lienzo.elipse(cx, 270, 105, 70, pelaje); // cuerpo
  switch (especie) {
    case 'GATO':
      lienzo.triangulo([cx - 78, 120], [cx - 40, 55], [cx - 8, 112], pelaje);
      lienzo.triangulo([cx + 78, 120], [cx + 40, 55], [cx + 8, 112], pelaje);
      break;
    case 'CONEJO':
      lienzo.elipse(cx - 40, 70, 20, 62, pelaje);
      lienzo.elipse(cx + 40, 70, 20, 62, pelaje);
      lienzo.elipse(cx - 40, 76, 9, 44, claro);
      lienzo.elipse(cx + 40, 76, 9, 44, claro);
      break;
    case 'AVE':
      lienzo.triangulo([cx + 66, 150], [cx + 108, 166], [cx + 66, 180], hsl(38, 0.9, 0.55)); // pico
      lienzo.triangulo([cx - 60, 100], [cx - 14, 62], [cx + 4, 108], hsl(h + 120, 0.6, 0.5)); // cresta
      break;
    case 'PERRO':
      lienzo.elipse(cx - 84, 160, 28, 58, hsl(20, 0.45, 0.32)); // orejas caídas
      lienzo.elipse(cx + 84, 160, 28, 58, hsl(20, 0.45, 0.32));
      break;
    default:
      break;
  }
  lienzo.elipse(cx, 165, 78, 74, pelaje); // cabeza
  lienzo.elipse(cx, 190, 44, 34, claro); // hocico
  lienzo.elipse(cx - 28, 150, 11, 13, BLANCO); // ojos
  lienzo.elipse(cx + 28, 150, 11, 13, BLANCO);
  lienzo.elipse(cx - 28, 152, 6, 8, OSCURO);
  lienzo.elipse(cx + 28, 152, 6, 8, OSCURO);
  lienzo.elipse(cx, 178, 11, 8, OSCURO); // nariz
  return lienzo.png();
}

/**
 * PNG de un producto (400x300): un envase (bolsa, frasco o caja según la categoría) con etiqueta de color.
 * @param {string} semilla  Nombre del producto (fija los colores).
 * @param {string} categoria ALIMENTO | ACCESORIO | HIGIENE | MEDICAMENTO_VENTA_LIBRE | OTRO
 */
function imagenDeProducto(semilla, categoria) {
  const h = hash(semilla) % 360;
  const lienzo = new Lienzo(ANCHO, ALTO);
  lienzo.degradado(hsl(h, 0.35, 0.93), hsl(h + 20, 0.35, 0.82));
  lienzo.elipse(200, 268, 120, 14, hsl(h, 0.25, 0.7)); // sombra
  const envase = hsl(h, 0.6, 0.45);
  const etiqueta = hsl(h + 180, 0.5, 0.92);
  const acento = hsl(h + 30, 0.8, 0.55);

  if (categoria === 'HIGIENE') {
    lienzo.rectangulo(175, 40, 50, 40, OSCURO, 8); // tapa
    lienzo.rectangulo(150, 76, 100, 188, envase, 22); // frasco
  } else if (categoria === 'MEDICAMENTO_VENTA_LIBRE') {
    lienzo.rectangulo(110, 100, 180, 160, BLANCO, 14); // caja
    lienzo.rectangulo(110, 100, 180, 44, envase, 14);
    lienzo.elipse(255, 205, 26, 26, acento);
  } else if (categoria === 'ALIMENTO') {
    lienzo.triangulo([128, 74], [272, 74], [272, 60], envase); // borde de la bolsa
    lienzo.rectangulo(128, 70, 144, 194, envase, 10); // bolsa
    lienzo.rectangulo(128, 70, 144, 18, OSCURO, 4);
  } else {
    lienzo.elipse(200, 160, 86, 86, envase); // aro (collar, juguete, correa)
    lienzo.elipse(200, 160, 52, 52, hsl(h, 0.35, 0.9));
    lienzo.rectangulo(188, 60, 24, 36, acento, 6);
  }
  if (categoria !== 'ACCESORIO' && categoria !== 'OTRO') {
    lienzo.rectangulo(
      categoria === 'MEDICAMENTO_VENTA_LIBRE' ? 130 : 160,
      categoria === 'HIGIENE' ? 130 : 150,
      categoria === 'MEDICAMENTO_VENTA_LIBRE' ? 100 : 80,
      70,
      etiqueta,
      8
    );
    lienzo.elipse(categoria === 'MEDICAMENTO_VENTA_LIBRE' ? 180 : 200, 185, 14, 14, acento);
  }
  return lienzo.png();
}

/**
 * Almacén de archivos para el seed (el seed usa su propio PrismaClient, no el de la app): respeta STORAGE_DRIVER
 * (`local` por defecto, `bd` en Docker, `memoria` en pruebas) y UPLOADS_DIR, como la API.
 * @param {object} prisma Cliente de Prisma del seed (solo lo usa el driver `bd`).
 */
function crearAlmacenParaSeed(prisma, entorno = process.env) {
  const driver = entorno.STORAGE_DRIVER || 'local';
  if (driver === 'bd') return require('../src/storage/bd').crearAlmacenBd(prisma);
  if (driver === 'memoria') return require('../src/storage/memoria').crearAlmacenMemoria();
  if (driver !== 'local') throw new Error(`STORAGE_DRIVER inválido: ${driver}`);
  const path = require('path');
  return require('../src/storage/local').crearAlmacenLocal(path.resolve(entorno.UPLOADS_DIR || path.join(__dirname, '../uploads')));
}

module.exports = { imagenDeMascota, imagenDeProducto, crearAlmacenParaSeed, codificarPng, crc32, ANCHO, ALTO };
