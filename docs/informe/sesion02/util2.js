'use strict';

/**
 * util2.js — extensión de ../util.js para la Sesión 2 (no modifica util.js).
 *
 * Reexporta todo lo de util.js y añade:
 *   figura2(opts)         igual que figura(), pero con numeración propia 1…N (util.js fija arquitectura = 1,
 *                         er = 2 y despliegue = 3 para el informe técnico).
 *   refFig(clave)         "Figura N" (admite referencias hacia adelante: el orden está declarado en ORDEN_FIGURAS).
 *   estado(valor)         marca de estado en negrita: Existente | Propuesto | Modificado | Nuevo.
 */

const fs = require('fs');
const { Paragraph, TextRun, ImageRun, AlignmentType } = require('docx');
const U = require('../util');
const E = require('../estilos');

const { COLORES, FUENTE } = E;

// Orden de aparición de las figuras en el documento (define su número).
const ORDEN_FIGURAS = ['er-antes', 'er-despues', 'arquitectura', 'estados', 'secuencia', 'wireframes'];

const numeroFig = (clave) => {
  const i = ORDEN_FIGURAS.indexOf(clave);
  if (i < 0) throw new Error(`Figura "${clave}" no declarada en ORDEN_FIGURAS`);
  return i + 1;
};
const refFig = (clave) => `Figura ${numeroFig(clave)}`;

function dimensionesPng(buffer) {
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') throw new Error('Archivo PNG inválido');
  return { ancho: buffer.readUInt32BE(16), alto: buffer.readUInt32BE(20) };
}

/** Figura PNG centrada con pie «Figura N. título». opts: { clave, archivo, titulo, anchoCm (15,5), origen, alt } */
function figura2(opts) {
  const n = numeroFig(opts.clave);
  const datos = fs.readFileSync(opts.archivo);
  const { ancho, alto } = dimensionesPng(datos);
  const anchoPx = Math.round(((opts.anchoCm || 15.5) / 2.54) * 96);
  const altoPx = Math.round((anchoPx * alto) / ancho);
  const imagen = new Paragraph({
    alignment: AlignmentType.CENTER,
    keepNext: true,
    spacing: { before: 120, after: 0 },
    children: [
      new ImageRun({
        type: 'png',
        data: datos,
        transformation: { width: anchoPx, height: altoPx },
        altText: { title: `Figura ${n}`, description: opts.alt || opts.titulo, name: `figura-${opts.clave}` },
      }),
    ],
  });
  const pie = new Paragraph({
    style: 'PieDeFigura',
    children: [
      new TextRun({ text: `Figura ${n}. `, bold: true, font: FUENTE, size: 20, color: COLORES.oscuro }),
      ...U.runs(opts.titulo + (opts.origen ? ` Fuente: ${opts.origen}` : ''), { size: 20, color: COLORES.gris }),
    ],
  });
  return [imagen, pie];
}

/** Etiqueta de estado en negrita para las celdas de las tablas. */
const estado = (valor) => `**${valor}**`;

module.exports = { ...U, figura2, refFig, numeroFig, estado, ORDEN_FIGURAS };
