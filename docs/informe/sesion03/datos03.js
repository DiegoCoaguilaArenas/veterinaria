'use strict';

// Datos del documento de la Sesión 3: evidencias reales recogidas con el backend en marcha y fragmentos de los archivos reales.

const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..', '..');
const ev = require('./evidencias.json');
const d = require('../datos');

const leer = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8').replace(/\r\n/g, '\n');

/** Líneas [desde, hasta] (1-based, ambas incluidas) de un archivo real. */
function extracto(rel, desde, hasta) {
  const lineas = leer(rel).split('\n');
  return lineas.slice(desde - 1, hasta);
}

/** Primera línea que contiene `texto` (1-based); falla si no existe, para que el documento no cite líneas que ya no existen. */
function linea(rel, texto) {
  const i = leer(rel).split('\n').findIndex((l) => l.includes(texto));
  if (i < 0) throw new Error(`datos03: «${texto}» no está en ${rel}`);
  return i + 1;
}

const lista = (dir) => fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true });

/** Árbol de backend/ con los nombres reales de carpetas y archivos (sin node_modules, coverage ni uploads). */
function arbol() {
  const sub = (dir) => lista(dir).map((e) => e.name);
  const modulos = sub('backend/src/modules');
  const out = [];
  out.push('backend/');
  out.push('├── prisma/                       esquema, migraciones y datos de ejemplo');
  out.push('├── src/');
  out.push(`│   ├── config/                   ${sub('backend/src/config').join(', ')}`);
  out.push(`│   ├── middlewares/              ${sub('backend/src/middlewares').length} archivos (authenticate.js, errorHandler.js, ...)`);
  out.push(`│   ├── modules/                  ${modulos.length} módulos, uno por funcionalidad:`);
  modulos.forEach((m, i) => {
    const ultimo = i === modulos.length - 1;
    out.push(`│   │   ${ultimo ? '└' : '├'}── ${m}/`);
  });
  out.push(`│   ├── routes/index.js           registra los módulos bajo /api`);
  out.push('│   ├── app.js                    configura Express');
  out.push('│   └── server.js                 inicia el servidor HTTP');
  out.push('├── tests/                        pruebas automáticas (Jest)');
  out.push('├── .env                          variables locales (NO se versiona)');
  out.push('├── .env.example                  plantilla de variables (sí se versiona)');
  out.push('├── .gitignore');
  out.push('├── package.json');
  out.push('└── README.md');
  return out;
}

/** Archivos de un módulo real, para mostrar el patrón rutas → controlador → servicio. */
const archivosModulo = (nombre) => lista(`backend/src/modules/${nombre}`).map((e) => e.name);

const sinColor = (t) => t.replace(/\x1b\[[0-9;]*m/g, '');

// Orden fijo de las figuras del documento (la librería de figuras no admite referencias hacia adelante). Al final de
// secciones/s04.js se comprueba que el orden real en el que se insertan coincide con este.
const ORDEN_FIGURAS = ['bienvenida', 'salud', 'etiquetas', 'protegida', 'noexiste', 'swagger', 'github'];
const fig = (clave) => {
  const i = ORDEN_FIGURAS.indexOf(clave);
  if (i < 0) throw new Error(`datos03: figura desconocida «${clave}»`);
  return `Figura ${i + 1}`;
};

// Figura propia (imagen PNG centrada y pie «Figura N. título»): la de util.js numera desde 5 porque reserva 1 a 4 para
// el informe técnico. Mismo estilo de pie; el número sale de ORDEN_FIGURAS.
const { Paragraph, ImageRun, AlignmentType, TextRun } = require('docx');
const U = require('../util');
const E = require('../estilos');
const figurasUsadas = [];

function figura03({ clave, archivo, titulo, anchoCm = 13 }) {
  const n = ORDEN_FIGURAS.indexOf(clave) + 1;
  if (!n) throw new Error(`datos03: figura desconocida «${clave}»`);
  figurasUsadas.push(clave);
  const datos = fs.readFileSync(archivo);
  const ancho = datos.readUInt32BE(16); // cabecera IHDR de un PNG: ancho y alto
  const alto = datos.readUInt32BE(20);
  const anchoPx = Math.round((anchoCm / 2.54) * 96);
  const altoPx = Math.round((anchoPx * alto) / ancho);
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 120, after: 0 },
      children: [
        new ImageRun({
          type: 'png',
          data: datos,
          transformation: { width: anchoPx, height: altoPx },
          altText: { title: `Figura ${n}`, description: titulo, name: `figura-${clave}` },
        }),
      ],
    }),
    new Paragraph({
      style: 'PieDeFigura',
      children: [
        new TextRun({ text: `Figura ${n}. `, bold: true, font: E.FUENTE, size: 20, color: E.COLORES.oscuro }),
        ...U.runs(titulo, { size: 20, color: E.COLORES.gris }),
      ],
    }),
  ];
}

module.exports = { RAIZ, ev, d, leer, extracto, linea, arbol, archivosModulo, sinColor, ORDEN_FIGURAS, fig, figura03, figurasUsadas };
