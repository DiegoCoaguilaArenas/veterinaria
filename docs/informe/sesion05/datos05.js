'use strict';

// Datos del documento de la Sesión 5: evidencias reales (Newman y base de datos), fragmentos del código y figuras.

const fs = require('fs');
const path = require('path');
const { Paragraph, ImageRun, AlignmentType, TextRun } = require('docx');
const U = require('../util');
const E = require('../estilos');
const CAPTURAS_POSTMAN = require('./capturas-postman');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const ev = require('./evidencias.json');
const d = require('../datos');

const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8').replace(/\r\n/g, '\n');

/** Líneas de un archivo real desde la primera que contiene `texto`; `n` líneas. Falla si el texto ya no existe. */
function desde(rel, texto, n) {
  const lineas = leer(rel).split('\n');
  const i = lineas.findIndex((l) => l.includes(texto));
  if (i < 0) throw new Error(`datos05: «${texto}» no está en ${rel}`);
  return lineas.slice(i, i + n);
}

const peticion = (prefijo) => {
  const p = ev.peticiones.find((x) => x.nombre.startsWith(`${prefijo} `));
  if (!p) throw new Error(`datos05: no hay resultado de la petición ${prefijo}`);
  return p;
};

/** Cuerpo JSON recortado a `max` líneas (para los bloques de código). */
const recorte = (texto, max) => {
  const l = String(texto || '').split('\n').map((x) => (x.length > 88 ? `${x.slice(0, 85)}...` : x));
  return l.length > max ? [...l.slice(0, max), '  ...'] : l;
};

// --- Figuras (numeración propia del documento) ------------------------------------------------------
let nFigura = 0;
const reiniciarFiguras = () => {
  nFigura = 0;
};

const pie = (n, titulo) =>
  new Paragraph({
    style: 'PieDeFigura',
    children: [new TextRun({ text: `Figura ${n}. `, bold: true, font: E.FUENTE, size: 20, color: E.COLORES.oscuro }), ...U.runs(titulo, { size: 20, color: E.COLORES.gris })],
  });

function imagen(archivo, titulo, anchoCm = 14) {
  const n = ++nFigura;
  const datos = fs.readFileSync(archivo);
  const ancho = datos.readUInt32BE(16); // cabecera IHDR de un PNG
  const alto = datos.readUInt32BE(20);
  const anchoPx = Math.round((anchoCm / 2.54) * 96);
  const altoMax = Math.round((18 / 2.54) * 96);
  let w = anchoPx;
  let h = Math.round((anchoPx * alto) / ancho);
  if (h > altoMax) {
    w = Math.round((w * altoMax) / h);
    h = altoMax;
  }
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 120, after: 0 },
      children: [new ImageRun({ type: 'png', data: datos, transformation: { width: w, height: h }, altText: { title: `Figura ${n}`, description: titulo, name: `figura-${n}` } })],
    }),
    pie(n, titulo),
  ];
}

/** Captura de la app de Postman: la imagen si ya existe (capturas/<id>.png), o un recuadro numerado si falta. */
function capturaPostman(id) {
  const c = CAPTURAS_POSTMAN.find((x) => x.id === id);
  if (!c) throw new Error(`datos05: captura desconocida ${id}`);
  const archivo = path.join(__dirname, 'capturas', `${id}.png`);
  // Dos capturas por página, aún legibles; el resumen del Collection Runner, a todo el ancho porque es la evidencia principal.
  if (fs.existsSync(archivo)) return imagen(archivo, c.titulo, id === 'p13' ? 16 : 11.8);
  const n = ++nFigura;
  const recuadro = U.capturaRecuadro(n, `Postman (${id}.png): ${c.peticion}`, { altoCm: 3.2 });
  return [...(Array.isArray(recuadro) ? recuadro : [recuadro]), pie(n, c.titulo)];
}

const capturasPendientes = () => CAPTURAS_POSTMAN.filter((c) => !fs.existsSync(path.join(__dirname, 'capturas', `${c.id}.png`))).map((c) => c.id);

module.exports = { RAIZ, ev, d, leer, desde, peticion, recorte, imagen, capturaPostman, capturasPendientes, reiniciarFiguras, CAPTURAS_POSTMAN };
