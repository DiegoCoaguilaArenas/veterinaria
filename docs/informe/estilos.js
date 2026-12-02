'use strict';

/**
 * estilos.js — estilos, numeración y geometría de página del informe (§B.9 del plan).
 *
 *  - A4 (11906 x 16838 DXA), márgenes de 2,5 cm (1417 DXA).
 *  - Calibri 11 pt, interlineado 1,15 (line = 276).
 *  - Encabezados 1–3 con numeración multinivel (1, 1.1, 1.1.1) mediante la numeración 'encabezados'.
 *  - Heading 1 NO fuerza página nueva (documento más compacto); h1(texto, { pagina: true }) sí la fuerza.
 */

const {
  AlignmentType,
  LevelFormat,
  LevelSuffix,
  BorderStyle,
  HeadingLevel,
} = require('docx');

const FUENTE = 'Calibri';
const FUENTE_CODIGO = 'Consolas';

const COLORES = {
  primario: '0F766E', // verde azulado de la marca por defecto de Clinipet
  oscuro: '134E4A',
  texto: '1F2937',
  gris: '4B5563',
  grisClaro: '9CA3AF',
  borde: 'B6C2C0',
  cabeceraTabla: '0F766E',
  zebra: 'F2F7F6',
  codigoFondo: 'F3F4F6',
  infoFondo: 'EEF4FB',
  infoBorde: '3B6EA8',
  avisoFondo: 'FFF7E0',
  avisoBorde: 'D98E04',
  okFondo: 'EAF6EE',
  okBorde: '2E8B57',
};

// A4 y márgenes de 2,5 cm
const PAGINA = {
  ancho: 11906,
  alto: 16838,
  margen: 1417,
  // Ancho útil = 11906 − 2·1417 = 9072 DXA (16 cm)
  anchoUtil: 11906 - 2 * 1417,
  anchoUtilCm: 16,
};

const propiedadesPagina = {
  page: {
    size: { width: PAGINA.ancho, height: PAGINA.alto },
    margin: {
      top: PAGINA.margen,
      bottom: PAGINA.margen,
      left: PAGINA.margen,
      right: PAGINA.margen,
      header: 709,
      footer: 709,
    },
  },
};

const INTERLINEADO = 276; // 1,15

/** Estilos del documento (se pasa tal cual a `new Document({ styles })`). */
const estilos = {
  default: {
    document: {
      run: { font: FUENTE, size: 22, color: COLORES.texto },
      paragraph: { spacing: { line: INTERLINEADO, after: 120 } },
    },
  },
  paragraphStyles: [
    {
      id: 'Heading1',
      name: 'Heading 1',
      basedOn: 'Normal',
      next: 'Normal',
      quickFormat: true,
      run: { font: FUENTE, size: 32, bold: true, color: COLORES.oscuro },
      paragraph: {
        spacing: { before: 400, after: 160, line: INTERLINEADO },
        keepNext: true,
        keepLines: true,
        outlineLevel: 0,
        border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: COLORES.primario, space: 4 } },
      },
    },
    {
      id: 'Heading2',
      name: 'Heading 2',
      basedOn: 'Normal',
      next: 'Normal',
      quickFormat: true,
      run: { font: FUENTE, size: 26, bold: true, color: COLORES.primario },
      paragraph: { spacing: { before: 220, after: 100, line: INTERLINEADO }, keepNext: true, keepLines: true, outlineLevel: 1 },
    },
    {
      id: 'Heading3',
      name: 'Heading 3',
      basedOn: 'Normal',
      next: 'Normal',
      quickFormat: true,
      run: { font: FUENTE, size: 23, bold: true, color: COLORES.gris },
      paragraph: { spacing: { before: 200, after: 100, line: INTERLINEADO }, keepNext: true, keepLines: true, outlineLevel: 2 },
    },
    {
      id: 'TOC1',
      name: 'toc 1',
      basedOn: 'Normal',
      next: 'Normal',
      quickFormat: true,
      run: { font: FUENTE, size: 21, bold: true, color: COLORES.oscuro },
      paragraph: { spacing: { before: 100, after: 20, line: 250 } },
    },
    {
      id: 'TOC2',
      name: 'toc 2',
      basedOn: 'Normal',
      next: 'Normal',
      quickFormat: true,
      run: { font: FUENTE, size: 20, color: COLORES.texto },
      paragraph: { spacing: { before: 0, after: 10, line: 244 }, indent: { left: 340 } },
    },
    {
      id: 'TOC3',
      name: 'toc 3',
      basedOn: 'Normal',
      next: 'Normal',
      quickFormat: true,
      run: { font: FUENTE, size: 19, color: COLORES.gris },
      paragraph: { spacing: { before: 0, after: 10, line: 240 }, indent: { left: 680 } },
    },
    {
      // Título del índice y de bloques sin numerar (no entra en la tabla de contenido)
      id: 'TituloSinNumero',
      name: 'Titulo sin numero',
      basedOn: 'Normal',
      next: 'Normal',
      run: { font: FUENTE, size: 32, bold: true, color: COLORES.oscuro },
      paragraph: {
        spacing: { before: 0, after: 240 },
        keepNext: true,
        border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: COLORES.primario, space: 4 } },
      },
    },
    {
      id: 'PieDeTabla',
      name: 'Pie de tabla',
      basedOn: 'Normal',
      next: 'Normal',
      run: { font: FUENTE, size: 19, bold: false, color: COLORES.gris },
      paragraph: { spacing: { before: 80, after: 120, line: 252 }, keepNext: true },
    },
    {
      id: 'PieDeFigura',
      name: 'Pie de figura',
      basedOn: 'Normal',
      next: 'Normal',
      run: { font: FUENTE, size: 19, color: COLORES.gris },
      paragraph: { spacing: { before: 80, after: 200, line: 252 }, alignment: AlignmentType.CENTER },
    },
    {
      id: 'Nota',
      name: 'Nota',
      basedOn: 'Normal',
      next: 'Normal',
      run: { font: FUENTE, size: 18, italics: true, color: COLORES.gris },
      paragraph: { spacing: { before: 60, after: 160, line: 240 } },
    },
  ],
};

/** Numeración: encabezados multinivel, viñetas y listas numeradas (cada lista usa su propia instancia). */
const numbering = {
  config: [
    {
      reference: 'encabezados',
      levels: [
        {
          level: 0,
          format: LevelFormat.DECIMAL,
          text: '%1',
          alignment: AlignmentType.LEFT,
          suffix: LevelSuffix.TAB,
          style: { paragraph: { indent: { left: 567, hanging: 567 } } },
        },
        {
          level: 1,
          format: LevelFormat.DECIMAL,
          text: '%1.%2',
          alignment: AlignmentType.LEFT,
          suffix: LevelSuffix.TAB,
          style: { paragraph: { indent: { left: 709, hanging: 709 } } },
        },
        {
          level: 2,
          format: LevelFormat.DECIMAL,
          text: '%1.%2.%3',
          alignment: AlignmentType.LEFT,
          suffix: LevelSuffix.TAB,
          style: { paragraph: { indent: { left: 851, hanging: 851 } } },
        },
      ],
    },
    {
      reference: 'vinetas',
      levels: [
        {
          level: 0,
          format: LevelFormat.BULLET,
          text: '•',
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 567, hanging: 283 } } },
        },
        {
          level: 1,
          format: LevelFormat.BULLET,
          text: '–',
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 1134, hanging: 283 } } },
        },
      ],
    },
    {
      reference: 'numerada',
      levels: [
        {
          level: 0,
          format: LevelFormat.DECIMAL,
          text: '%1.',
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 567, hanging: 340 } } },
        },
        {
          level: 1,
          format: LevelFormat.LOWER_LETTER,
          text: '%2)',
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 1134, hanging: 340 } } },
        },
      ],
    },
  ],
};

const NIVELES_ENCABEZADO = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
};

module.exports = {
  FUENTE,
  FUENTE_CODIGO,
  COLORES,
  PAGINA,
  INTERLINEADO,
  propiedadesPagina,
  estilos,
  numbering,
  NIVELES_ENCABEZADO,
};
