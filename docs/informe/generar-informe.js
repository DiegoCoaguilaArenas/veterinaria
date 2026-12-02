'use strict';

/**
 * generar-informe.js — genera docs/informe/Informe_Tecnico_Clinipet.docx con docx-js.
 *
 * Uso (desde docs/informe/):   npm install   y luego   node generar-informe.js
 *
 * ESTRUCTURA DEL DOCUMENTO
 *   1. Portada (sección propia, sin encabezado ni pie, sin número de página visible).
 *   2. Sección principal: índice (tabla de contenido) + secciones numeradas 1…14.
 *      Encabezado «Clinipet — Informe técnico»; pie «Página X de Y».
 *
 * CONTRATO PARA AÑADIR LAS SECCIONES 8–14 (agente 4)
 *   - Cree docs/informe/secciones/s08.js … s14.js. Este script los carga solo si existen
 *     (fs.existsSync), en orden, justo después de s07. No hay que tocar este archivo.
 *   - Cada módulo exporta un ARRAY de elementos docx:  module.exports = [ h1('…'), parrafo('…'), ...tabla({…}) ];
 *     (tabla(), figura(), lista(), caja(), codigo()… devuelven arrays: se expanden con `...`).
 *   - Importe lo necesario con  const { h1, h2, parrafo, tabla, lista, figura, capturaRecuadro, marcador, caja,
 *     codigo, nota, refTabla, refFigura } = require('../util');   y las cifras con  const d = require('../datos');
 *   - Cada módulo empieza con h1('Título') (numeración automática: la sección N es la N-ésima h1; s08 debe
 *     ser la octava). El módulo s14 puede usar h1sn('Anexo A …') para anexos sin número.
 *   - Los módulos se evalúan en orden (s01 … s14): la numeración de TABLAS es secuencial por orden de
 *     creación; refTabla('clave') también acepta referencias hacia adelante (el script carga las secciones
 *     dos veces: la primera solo para conocer los números). Las figuras tienen número fijo:
 *     arquitectura = 1, er = 2, despliegue = 3 (use figura({ clave: 'despliegue', archivo: rutaPng('despliegue'), … })).
 *   - Marcadores: SOLO con marcador() o escribiendo [[COMPLETAR: …]] / [[CAPTURA n: …]] dentro de un texto.
 *   - Capturas: capturaRecuadro(n, 'descripción'). Las capturas 1–4 van en la sección 10, 5–10 en la 11,
 *     11–12 en la 12; la 13 ya está en la sección 7.
 *   - Las cifras se toman de datos.js (editar allí tras recalcular las pruebas, nunca en las secciones).
 */

const fs = require('fs');
const path = require('path');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Header,
  Footer,
  PageNumber,
  AlignmentType,
  BorderStyle,
  TableOfContents,
  SectionType,
} = require('docx');

const E = require('./estilos');
const U = require('./util');
const { generarFiguras } = require('./figuras');
const d = require('./datos');

const SALIDA = path.join(__dirname, 'Informe_Tecnico_Clinipet.docx');
const { FUENTE, COLORES } = E;

// --- Portada ----------------------------------------------------------------------------------------

function portada() {
  const centro = (children, despues = 120, antes = 0) =>
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: antes, after: despues }, children });
  const t = (text, opts = {}) => new TextRun({ text, font: FUENTE, ...opts });

  return [
    centro([t('PLATAFORMAS PARA EL DESARROLLO DE APLICACIONES', { size: 24, bold: true, color: COLORES.gris })], 60, 1200),
    centro([t('Proyecto integrador — Unidad III', { size: 24, color: COLORES.gris })], 1400),

    centro([t('INFORME TÉCNICO', { size: 44, bold: true, color: COLORES.oscuro })], 160),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 160 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: COLORES.primario, space: 10 } },
      children: [t('Clinipet', { size: 96, bold: true, color: COLORES.primario })],
    }),
    centro([t('Plataforma SaaS multi-clínica veterinaria', { size: 32, color: COLORES.texto })], 80, 160),
    centro(
      [t('API REST con Node.js, Express y Prisma e interfaz web en React', { size: 24, italics: true, color: COLORES.gris })],
      1800
    ),

    centro([t('Desarrollo e integración de plataformas mediante APIs REST', { size: 24, color: COLORES.texto })], 700),

    centro([U.marcador('nombre de la universidad y de la facultad', 'COMPLETAR', { size: 24 })], 100),
    centro([U.marcador('nombre del equipo e integrantes', 'COMPLETAR', { size: 24 })], 100),
    centro([U.marcador('nombre del docente', 'COMPLETAR', { size: 24 })], 100),
    centro([U.marcador('fecha de entrega', 'COMPLETAR', { size: 24 })], 100),
  ];
}

// --- Índice -----------------------------------------------------------------------------------------

function indice() {
  return [
    U.titulo('Contenido'),
    new TableOfContents('Contenido', { hyperlink: true, headingStyleRange: '1-3' }),
  ];
}

// --- Carga de secciones -----------------------------------------------------------------------------

function cargarUnaVez() {
  const elementos = [];
  const cargadas = [];
  for (let i = 1; i <= 14; i += 1) {
    const nombre = `s${String(i).padStart(2, '0')}.js`;
    const ruta = path.join(__dirname, 'secciones', nombre);
    if (!fs.existsSync(ruta)) continue;
    const contenido = require(ruta);
    if (!Array.isArray(contenido)) throw new Error(`secciones/${nombre} debe exportar un array de elementos docx`);
    elementos.push(...contenido);
    cargadas.push(nombre);
  }
  return { elementos, cargadas };
}

/** Carga las secciones en dos pasadas para que refTabla() pueda apuntar a tablas posteriores. */
function cargarSecciones() {
  const limpiarCache = () =>
    Object.keys(require.cache)
      .filter((k) => k.includes(path.join('informe', 'secciones')))
      .forEach((k) => delete require.cache[k]);

  U.reiniciar({ ensayo: true });
  cargarUnaVez(); // pasada de ensayo: solo para conocer la numeración definitiva de las tablas
  const numeracion = U.numeracionTablas();
  limpiarCache();
  U.reiniciar({ ensayo: false, previa: numeracion });
  return cargarUnaVez();
}

// --- Encabezado y pie -------------------------------------------------------------------------------

const encabezado = new Header({
  children: [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 0 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: COLORES.borde, space: 4 } },
      children: [new TextRun({ text: 'Clinipet — Informe técnico', font: FUENTE, size: 18, color: COLORES.gris })],
    }),
  ],
});

const pie = new Footer({
  children: [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 0 },
      children: [
        new TextRun({
          font: FUENTE,
          size: 18,
          color: COLORES.gris,
          children: ['Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES],
        }),
      ],
    }),
  ],
});

// --- Ensamblado -------------------------------------------------------------------------------------

async function main() {
  generarFiguras(); // los .png deben existir antes de cargar las secciones
  const { elementos, cargadas } = cargarSecciones();

  const documento = new Document({
    creator: 'Equipo Clinipet',
    title: 'Clinipet — Informe técnico',
    description: `Informe técnico del proyecto integrador de la Unidad III (mediciones del ${d.FECHA_MEDICION})`,
    styles: E.estilos,
    numbering: E.numbering,
    features: { updateFields: true },
    sections: [
      {
        // Portada: sin encabezado ni pie
        properties: { ...E.propiedadesPagina },
        children: portada(),
      },
      {
        properties: { ...E.propiedadesPagina, type: SectionType.NEXT_PAGE },
        headers: { default: encabezado },
        footers: { default: pie },
        children: [...indice(), ...elementos],
      },
    ],
  });

  const buffer = await Packer.toBuffer(documento);
  fs.writeFileSync(SALIDA, buffer);
  console.log(`Informe generado: ${SALIDA} (${(buffer.length / 1024).toFixed(0)} kB)`);
  console.log(`Secciones incluidas: ${cargadas.join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
