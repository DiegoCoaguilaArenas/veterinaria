'use strict';

/**
 * generar-sesion03.js — genera docs/informe/Sesion03_Configuracion_Backend_Clinipet.docx con docx-js.
 *
 * Uso (desde docs/informe/):   node sesion03/generar-sesion03.js
 *
 * Antes hay que tener las evidencias (sesion03/evidencias.json, con recoger-evidencias.js) y las capturas
 * (sesion03/capturas/*.png, con capturar.js); ambas requieren `npm run dev` en backend/.
 * Reutiliza estilos.js, util.js y la carátula oficial de la Sesión 02 (solo cambia el título del tema).
 */

const fs = require('fs');
const path = require('path');
const { Document, Packer, Paragraph, TextRun, Header, Footer, PageNumber, AlignmentType, BorderStyle, TableOfContents, SectionType } = require('docx');

const E = require('../estilos');
const U = require('../util');
const { aplicarCaratula } = require('../sesion02/aplicar-caratula');

const SALIDA = path.join(__dirname, '..', 'Sesion03_Configuracion_Backend_Clinipet.docx');
const CARATULA = path.join(__dirname, '..', 'sesion02', 'caratula', 'CARATULA.docx');
const TITULO_TEMA = 'Sesión 3: Configuración del backend: Node.js, Express y estructura modular';
const CARPETA_SECCIONES = path.join(__dirname, 'secciones');
const MODULOS = ['s01', 's02', 's03', 's04'];
const { FUENTE, COLORES } = E;

for (const f of ['evidencias.json', 'capturas/01-bienvenida.png']) {
  if (!fs.existsSync(path.join(__dirname, f))) throw new Error(`Falta sesion03/${f}: ejecuta recoger-evidencias.js y capturar.js con el backend en marcha.`);
}

// Mismo formato compacto que el documento de la Sesión 2.
E.INTERLINEADO = 264;
const espaciar = (estilo) => {
  if (estilo.id === 'Heading1') return { ...estilo, paragraph: { ...estilo.paragraph, spacing: { ...estilo.paragraph.spacing, before: 340, after: 150 } } };
  if (estilo.id === 'Heading2') return { ...estilo, paragraph: { ...estilo.paragraph, spacing: { ...estilo.paragraph.spacing, before: 200, after: 90 } } };
  return estilo;
};
const ESTILOS = {
  ...E.estilos,
  paragraphStyles: E.estilos.paragraphStyles.map(espaciar),
  default: { document: { run: { ...E.estilos.default.document.run, size: 21 }, paragraph: { spacing: { line: 264, after: 110 } } } },
};

function portada() {
  const centro = (children, despues = 120, antes = 0) => new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: antes, after: despues }, children });
  const t = (text, opts = {}) => new TextRun({ text, font: FUENTE, ...opts });
  return [
    centro([t('PLATAFORMAS PARA EL DESARROLLO DE APLICACIONES', { size: 24, bold: true, color: COLORES.gris })], 60, 1200),
    centro([t('Proyecto integrador — Unidad III', { size: 24, color: COLORES.gris })], 1400),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 160 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: COLORES.primario, space: 10 } },
      children: [t('Clinipet', { size: 96, bold: true, color: COLORES.primario })],
    }),
    centro([t(TITULO_TEMA, { size: 30, bold: true, color: COLORES.oscuro })], 80, 400),
  ];
}

const indice = () => [U.titulo('Contenido'), new TableOfContents('Contenido', { hyperlink: true, headingStyleRange: '1-2' })];

function cargarUnaVez() {
  const elementos = [];
  MODULOS.forEach((nombre) => {
    const contenido = require(path.join(CARPETA_SECCIONES, `${nombre}.js`));
    if (!Array.isArray(contenido)) throw new Error(`secciones/${nombre}.js debe exportar un array de elementos docx`);
    elementos.push(...contenido);
  });
  return elementos;
}

function cargarSecciones() {
  const limpiarCache = () => Object.keys(require.cache).filter((k) => k.startsWith(CARPETA_SECCIONES)).forEach((k) => delete require.cache[k]);
  U.reiniciar({ ensayo: true });
  cargarUnaVez();
  const numeracion = U.numeracionTablas();
  limpiarCache();
  U.reiniciar({ ensayo: false, previa: numeracion });
  return cargarUnaVez();
}

const encabezado = new Header({
  children: [
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 0 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: COLORES.borde, space: 4 } },
      children: [new TextRun({ text: 'Clinipet — Sesión 3: configuración del backend', font: FUENTE, size: 18, color: COLORES.gris })],
    }),
  ],
});

const pie = new Footer({
  children: [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 0 },
      children: [new TextRun({ font: FUENTE, size: 18, color: COLORES.gris, children: ['Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES] })],
    }),
  ],
});

async function main() {
  const elementos = cargarSecciones();
  const documento = new Document({
    creator: 'Equipo Clinipet',
    title: 'Clinipet — Sesión 3: configuración del backend (Node.js, Express y estructura modular)',
    description: 'Evidencias de la configuración del backend de Clinipet según la guía de desarrollo de la Sesión 3',
    styles: ESTILOS,
    numbering: E.numbering,
    features: { updateFields: true },
    sections: [
      { properties: { ...E.propiedadesPagina }, children: portada() },
      { properties: { ...E.propiedadesPagina, type: SectionType.NEXT_PAGE }, headers: { default: encabezado }, footers: { default: pie }, children: [...indice(), ...elementos] },
    ],
  });

  const buffer = await Packer.toBuffer(documento);
  fs.writeFileSync(SALIDA, buffer);
  if (fs.existsSync(CARATULA)) {
    aplicarCaratula({ docxSalida: SALIDA, docxCaratula: CARATULA, titulo: TITULO_TEMA });
    console.log(`Carátula oficial aplicada (título del tema: «${TITULO_TEMA}»).`);
  } else {
    console.warn(`AVISO: no existe ${CARATULA}; se conserva la portada generada.`);
  }
  console.log(`Documento generado: ${SALIDA} (${(buffer.length / 1024).toFixed(0)} kB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
