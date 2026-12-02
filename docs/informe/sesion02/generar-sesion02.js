'use strict';

/**
 * generar-sesion02.js — genera docs/informe/Sesion02_Propuesta_Diseno_VetSaaS.docx con docx-js.
 *
 * Uso (desde docs/informe/):   npm run sesion02      (equivale a  node sesion02/generar-sesion02.js)
 *
 * Reutiliza estilos.js, util.js (vía util2.js) y la infraestructura de figuras del informe técnico, sin
 * modificarlos ni ejecutar generar-informe.js. Estructura: portada (sin encabezado ni pie), índice y
 * secciones sesion02/secciones/s01.js … s09.js más el anexo sA.js. Cada módulo exporta un array de elementos docx.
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

const E = require('../estilos');
const U = require('./util2');
const { generarFiguras2 } = require('./figuras2');

const { aplicarCaratula } = require('./aplicar-caratula');

const SALIDA = path.join(__dirname, '..', 'Sesion02_Propuesta_Diseno_VetSaaS.docx');
// Carátula oficial de la universidad (sin modificar); solo cambia el título del tema.
const CARATULA = path.join(__dirname, 'caratula', 'CARATULA.docx');
const TITULO_TEMA = 'Sesión 2: Requerimientos, modelo de datos y arquitectura de VetSaaS';
const CARPETA_SECCIONES = path.join(__dirname, 'secciones');
const MODULOS = ['s01', 's02', 's03', 's04', 's05', 's06', 's07', 's08', 's09', 'sA'];
const { FUENTE, COLORES } = E;

// Documento más compacto que el informe técnico: cuerpo de 10,5 pt e interlineado 1,10 (el informe usa 11 pt y 1,15).
// util.js lee E.INTERLINEADO en cada llamada, así que basta con fijarlo aquí antes de cargar las secciones.
E.INTERLINEADO = 264;
// Encabezados con menos aire vertical (los estilos del informe técnico no se modifican: se clonan aquí).
const espaciar = (estilo) => {
  if (estilo.id === 'Heading1') return { ...estilo, paragraph: { ...estilo.paragraph, spacing: { ...estilo.paragraph.spacing, before: 340, after: 150 } } };
  if (estilo.id === 'Heading2') return { ...estilo, paragraph: { ...estilo.paragraph, spacing: { ...estilo.paragraph.spacing, before: 200, after: 90 } } };
  return estilo;
};
const ESTILOS = {
  ...E.estilos,
  paragraphStyles: E.estilos.paragraphStyles.map(espaciar),
  default: {
    document: { run: { ...E.estilos.default.document.run, size: 21 }, paragraph: { spacing: { line: 264, after: 110 } } },
  },
};

// --- Portada ----------------------------------------------------------------------------------------

function portada() {
  const centro = (children, despues = 120, antes = 0) =>
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: antes, after: despues }, children });
  const t = (text, opts = {}) => new TextRun({ text, font: FUENTE, ...opts });

  return [
    centro([t('PLATAFORMAS PARA EL DESARROLLO DE APLICACIONES', { size: 24, bold: true, color: COLORES.gris })], 60, 1200),
    centro([t('Proyecto integrador — Unidad III', { size: 24, color: COLORES.gris })], 1400),

    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 160 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: COLORES.primario, space: 10 } },
      children: [t('VetSaaS', { size: 96, bold: true, color: COLORES.primario })],
    }),
    centro([t('Plataforma SaaS multi-clínica de gestión veterinaria', { size: 32, color: COLORES.texto })], 700, 160),

    centro([t('Sesión 2: Requerimientos, modelo de datos y arquitectura', { size: 30, bold: true, color: COLORES.oscuro })], 80),
    centro([t('Hito 1: propuesta y diseño técnico', { size: 26, italics: true, color: COLORES.gris })], 1500),

    centro([U.marcador('universidad', 'COMPLETAR', { size: 24 })], 100),
    centro([U.marcador('integrantes', 'COMPLETAR', { size: 24 })], 100),
    centro([U.marcador('docente', 'COMPLETAR', { size: 24 })], 100),
    centro([U.marcador('fecha', 'COMPLETAR', { size: 24 })], 100),
  ];
}

// --- Índice -----------------------------------------------------------------------------------------

const indice = () => [U.titulo('Contenido'), new TableOfContents('Contenido', { hyperlink: true, headingStyleRange: '1-2' })];

// --- Carga de secciones (dos pasadas para las referencias hacia adelante a tablas) ------------------

function cargarUnaVez() {
  const elementos = [];
  MODULOS.forEach((nombre) => {
    const ruta = path.join(CARPETA_SECCIONES, `${nombre}.js`);
    if (!fs.existsSync(ruta)) throw new Error(`Falta secciones/${nombre}.js`);
    const contenido = require(ruta);
    if (!Array.isArray(contenido)) throw new Error(`secciones/${nombre}.js debe exportar un array de elementos docx`);
    elementos.push(...contenido);
  });
  return elementos;
}

function cargarSecciones() {
  const limpiarCache = () =>
    Object.keys(require.cache)
      .filter((k) => k.startsWith(CARPETA_SECCIONES))
      .forEach((k) => delete require.cache[k]);

  U.reiniciar({ ensayo: true });
  cargarUnaVez();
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
      children: [new TextRun({ text: 'VetSaaS — Sesión 2: Hito 1, propuesta y diseño técnico', font: FUENTE, size: 18, color: COLORES.gris })],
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
  generarFiguras2(); // los .png deben existir antes de cargar las secciones
  const elementos = cargarSecciones();

  const documento = new Document({
    creator: 'Equipo VetSaaS',
    title: 'VetSaaS — Sesión 2: requerimientos, modelo de datos y arquitectura (Hito 1)',
    description: 'Propuesta y diseño técnico de VetSaaS: sistema base existente y propuesta de evolución (diseño)',
    styles: ESTILOS,
    numbering: E.numbering,
    features: { updateFields: true },
    sections: [
      {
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
  // La portada generada (función portada) solo queda como respaldo si falta la carátula oficial.
  if (fs.existsSync(CARATULA)) {
    aplicarCaratula({ docxSalida: SALIDA, docxCaratula: CARATULA, titulo: TITULO_TEMA });
    console.log('Carátula oficial aplicada (título del tema: «' + TITULO_TEMA + '»).');
  } else {
    console.warn(`AVISO: no existe ${CARATULA}; se conserva la portada generada con marcadores [[COMPLETAR]].`);
  }
  console.log(`Documento generado: ${SALIDA} (${(buffer.length / 1024).toFixed(0)} kB)`);
  console.log(`Módulos incluidos: ${MODULOS.join(', ')}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
