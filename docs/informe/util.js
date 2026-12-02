'use strict';

/**
 * util.js — constructores de contenido del informe (los usan todas las secciones).
 *
 * Marcado en línea dentro de cualquier texto (parrafo, celdas de tabla, listas, cajas):
 *   **negrita**   ~cursiva~   `código`   [[COMPLETAR: …]] / [[CAPTURA n: …]] (resaltado amarillo)
 * Los saltos de línea NUNCA se escriben con \n dentro de un texto: se pasa un array (un párrafo por
 * elemento) o se llama varias veces a parrafo().
 *
 * API (todas devuelven elementos docx o arrays de elementos; las secciones hacen `...tabla(...)`):
 *   runs(texto, opts)                     -> TextRun[]   (interpreta el marcado en línea)
 *   marcador(texto, tipo = 'COMPLETAR')   -> TextRun     (ÚNICA función de marcadores: "[[tipo: texto]]" resaltado)
 *   parrafo(contenido, opts)              -> Paragraph   (contenido: string | (string|TextRun)[])
 *   h1(texto, {pagina}) h2 h3             -> Paragraph   (numerados 1, 1.1, 1.1.1; {pagina:true} fuerza página nueva)
 *   h1sn(texto, {pagina})                 -> Paragraph   (Heading 1 SIN número, para anexos; entra en el índice)
 *   titulo(texto)                         -> Paragraph   (título suelto sin numerar y fuera del índice)
 *   lista(items, { nivel })               -> Paragraph[] (viñetas; un item puede ser [texto, [subitems]])
 *   listaNumerada(items)                  -> Paragraph[] (numerada; cada llamada reinicia en 1)
 *   tabla(opts)                           -> [Paragraph(título), Table, Paragraph(fuente)?, Paragraph(espacio)]
 *   figura(opts)                          -> [Paragraph(imagen), Paragraph(pie)]
 *   capturaRecuadro(n, descripcion, opts) -> [Table, Paragraph(espacio)]  recuadro con "[[CAPTURA n: …]]"
 *   caja(titulo, contenido, tipo)         -> [Table, Paragraph(espacio)]  (tipo: 'info' | 'aviso' | 'ok')
 *   codigo(lineas)                        -> Paragraph[] (bloque monoespaciado)
 *   nota(texto)                           -> Paragraph   (texto pequeño en cursiva)
 *   salto()                               -> Paragraph   (salto de página)
 *   espacio(pt)                           -> Paragraph   (espacio vertical)
 *   refTabla(clave) / refFigura(clave)    -> "Tabla N" / "Figura N" (la clave debe estar ya registrada)
 *   numeroTabla(clave) / numeroFigura(clave)
 *
 * refTabla() admite referencias hacia adelante (se resuelven con dos pasadas en generar-informe.js).
 * Numeración de pies: las figuras tienen número FIJO (arquitectura = 1, er = 2, despliegue = 3; el
 * resto se numera a partir de 4 en orden de aparición). Las tablas se numeran en orden de creación,
 * así que las secciones deben cargarse en orden (s01 … s14), como hace generar-informe.js.
 */

const fs = require('fs');
const {
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  ShadingType,
  BorderStyle,
  AlignmentType,
  VerticalAlign,
  TableLayoutType,
  ImageRun,
  PageBreak,
  HeightRule,
  LineRuleType,
} = require('docx');
const E = require('./estilos');

const { COLORES, FUENTE, FUENTE_CODIGO, PAGINA } = E;

// --- Marcadores y texto en línea --------------------------------------------------------------------

/**
 * ÚNICA función de marcadores del documento: texto "[[tipo: texto]]" con resaltado amarillo.
 *   marcador('nombre de la universidad')              -> [[COMPLETAR: nombre de la universidad]]
 *   marcador('Swagger UI con el login', 'CAPTURA 1')  -> [[CAPTURA 1: Swagger UI con el login]]
 */
function marcador(texto, tipo = 'COMPLETAR', opts = {}) {
  return new TextRun({
    text: `[[${tipo}: ${texto}]]`,
    highlight: 'yellow',
    font: FUENTE,
    size: opts.size,
    bold: opts.bold,
    color: '000000',
  });
}

const PATRON_EN_LINEA = /(\*\*[^*]+\*\*|`[^`]+`|~[^~]+~|\[\[[^\]]+\]\])/g;

/** Convierte un texto con marcado en línea en TextRun[]. `opts`: { size, bold, italics, color }. */
function runs(texto, opts = {}) {
  const base = { font: FUENTE, size: opts.size, bold: opts.bold, italics: opts.italics, color: opts.color };
  const salida = [];
  String(texto)
    .split(PATRON_EN_LINEA)
    .filter((t) => t !== '')
    .forEach((trozo) => {
      if (trozo.startsWith('**') && trozo.endsWith('**') && trozo.length > 4) {
        salida.push(...runs(trozo.slice(2, -2), { ...opts, bold: true })); // admite `código` dentro de la negrita
      } else if (trozo.startsWith('`') && trozo.endsWith('`') && trozo.length > 2) {
        salida.push(
          new TextRun({
            ...base,
            text: trozo.slice(1, -1),
            font: FUENTE_CODIGO,
            size: opts.size ? Math.max(opts.size - 2, 16) : 20,
            shading: { type: ShadingType.CLEAR, fill: COLORES.codigoFondo, color: 'auto' },
          })
        );
      } else if (trozo.startsWith('~') && trozo.endsWith('~') && trozo.length > 2) {
        salida.push(new TextRun({ ...base, text: trozo.slice(1, -1), italics: true }));
      } else if (trozo.startsWith('[[') && trozo.endsWith(']]')) {
        // [[TIPO: contenido]] → se reconstruye con la función única marcador()
        const interior = trozo.slice(2, -2);
        const i = interior.indexOf(':');
        const tipo = i >= 0 ? interior.slice(0, i).trim() : 'COMPLETAR';
        const resto = i >= 0 ? interior.slice(i + 1).trim() : interior.trim();
        salida.push(marcador(resto, tipo, { size: opts.size, bold: opts.bold }));
      } else {
        salida.push(new TextRun({ ...base, text: trozo }));
      }
    });
  return salida;
}

function aRuns(contenido, opts) {
  if (Array.isArray(contenido)) {
    return contenido.flatMap((c) => (typeof c === 'string' ? runs(c, opts) : [c]));
  }
  return runs(contenido, opts);
}

// --- Párrafos y encabezados -------------------------------------------------------------------------

/**
 * Párrafo de cuerpo. opts: { alineacion ('justificado' por defecto | 'izquierda' | 'centro' | 'derecha'),
 * despues (DXA), antes (DXA), negrita, cursiva, size (half-points), color, sangria (DXA), keepNext, keepLines,
 * interlineado }
 */
function parrafo(contenido, opts = {}) {
  const alin = {
    justificado: AlignmentType.JUSTIFIED,
    izquierda: AlignmentType.LEFT,
    centro: AlignmentType.CENTER,
    derecha: AlignmentType.RIGHT,
  };
  return new Paragraph({
    alignment: alin[opts.alineacion || 'justificado'],
    spacing: {
      before: opts.antes ?? 0,
      after: opts.despues ?? 120,
      line: opts.interlineado ?? E.INTERLINEADO,
    },
    indent: opts.sangria ? { left: opts.sangria } : undefined,
    keepNext: opts.keepNext,
    keepLines: opts.keepLines,
    shading: opts.fondo ? { type: ShadingType.CLEAR, fill: opts.fondo, color: 'auto' } : undefined,
    children: aRuns(contenido, { bold: opts.negrita, italics: opts.cursiva, size: opts.size, color: opts.color }),
  });
}

function encabezado(texto, nivel, opts = {}) {
  return new Paragraph({
    heading: E.NIVELES_ENCABEZADO[nivel],
    pageBreakBefore: opts.pagina === true,
    numbering: { reference: 'encabezados', level: nivel - 1 },
    children: [new TextRun({ text: texto, font: FUENTE })],
  });
}

/** opts.pagina = true fuerza salto de página antes del encabezado (por defecto, no). */
const h1 = (texto, opts) => encabezado(texto, 1, opts);
const h2 = (texto, opts) => encabezado(texto, 2, opts);
const h3 = (texto, opts) => encabezado(texto, 3, opts);

/** Heading 1 sin número (anexos): sigue en el índice y empieza en página nueva. */
function h1sn(texto, opts = {}) {
  return new Paragraph({
    heading: E.NIVELES_ENCABEZADO[1],
    spacing: { before: 240, after: 120 },
    pageBreakBefore: opts.pagina === true,
    children: [new TextRun({ text: texto, font: FUENTE })],
  });
}

/** Título suelto sin numerar y fuera del índice (título del propio índice, etc.). */
function titulo(texto) {
  return new Paragraph({ style: 'TituloSinNumero', children: [new TextRun({ text: texto, font: FUENTE })] });
}

function nota(texto) {
  return new Paragraph({ style: 'Nota', children: aRuns(texto, { italics: true, size: 18, color: COLORES.gris }) });
}

function salto() {
  return new Paragraph({ children: [new PageBreak()] });
}

function espacio(pt = 6) {
  return new Paragraph({ spacing: { before: 0, after: 0, line: 20 * pt, lineRule: LineRuleType.EXACT }, children: [] });
}

// --- Listas -----------------------------------------------------------------------------------------

/** items: string | [string, subitems[]]. */
function lista(items, opts = {}) {
  const nivel = opts.nivel || 0;
  const salida = [];
  items.forEach((item, i) => {
    const [texto, hijos] = Array.isArray(item) ? item : [item, null];
    const ultimo = i === items.length - 1 && !hijos;
    salida.push(
      new Paragraph({
        numbering: { reference: 'vinetas', level: nivel },
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: ultimo && nivel === 0 ? 120 : 60, line: E.INTERLINEADO },
        children: runs(texto),
      })
    );
    if (hijos) salida.push(...lista(hijos, { nivel: nivel + 1 }));
  });
  return salida;
}

let instanciaNumerada = 0;
/** Lista numerada que reinicia en 1 en cada llamada. */
function listaNumerada(items) {
  instanciaNumerada += 1;
  const instance = instanciaNumerada;
  return items.map(
    (texto, i) =>
      new Paragraph({
        numbering: { reference: 'numerada', level: 0, instance },
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: i === items.length - 1 ? 120 : 60, line: E.INTERLINEADO },
        children: runs(texto),
      })
  );
}

// --- Numeración de tablas y figuras -----------------------------------------------------------------

const FIGURAS_FIJAS = { arquitectura: 1, er: 2, er2: 3, despliegue: 4 };
const numerosFigura = new Map(Object.entries(FIGURAS_FIJAS));
let siguienteFigura = 5;
const numerosTabla = new Map();
let siguienteTabla = 1;

function registrarFigura(clave) {
  if (!clave) throw new Error('figura(): falta la clave');
  if (!numerosFigura.has(clave)) numerosFigura.set(clave, siguienteFigura++);
  return numerosFigura.get(clave);
}

function registrarTabla(clave) {
  if (clave && numerosTabla.has(clave)) throw new Error(`tabla(): la clave "${clave}" ya existe`);
  const n = siguienteTabla++;
  if (clave) numerosTabla.set(clave, n);
  return n;
}

// Las referencias hacia adelante (refTabla de una tabla que se crea más abajo) se resuelven con DOS pasadas:
// generar-informe.js carga primero las secciones en modo ensayo (número "?"), guarda la numeración con
// numeracionTablas(), llama a reiniciar(numeracion) y vuelve a cargarlas ya con los números definitivos.
let modoEnsayo = false;
let numerosPrevios = new Map();

function numeroTabla(clave) {
  if (numerosTabla.has(clave)) return numerosTabla.get(clave);
  if (numerosPrevios.has(clave)) return numerosPrevios.get(clave);
  if (modoEnsayo) return '?';
  throw new Error(`Tabla "${clave}" no existe (¿clave mal escrita?)`);
}

/** Pone el estado de numeración a cero. Con `ensayo` true las referencias desconocidas devuelven "?". */
function reiniciar({ ensayo = false, previa = null } = {}) {
  modoEnsayo = ensayo;
  numerosTabla.clear();
  siguienteTabla = 1;
  numerosPrevios = new Map(previa ? [...previa] : []);
  numerosFigura.clear();
  Object.entries(FIGURAS_FIJAS).forEach(([k, n]) => numerosFigura.set(k, n));
  siguienteFigura = 5;
}

/** Copia del mapa clave → número de las tablas creadas hasta ahora. */
const numeracionTablas = () => new Map(numerosTabla);

function numeroFigura(clave) {
  if (!numerosFigura.has(clave)) throw new Error(`Figura "${clave}" no registrada`);
  return numerosFigura.get(clave);
}

const refTabla = (clave) => `Tabla ${numeroTabla(clave)}`;
const refFigura = (clave) => `Figura ${numeroFigura(clave)}`;

// --- Tablas -----------------------------------------------------------------------------------------

const borde = (color = COLORES.borde, size = 4) => ({ style: BorderStyle.SINGLE, size, color });
const BORDES = {
  top: borde(),
  bottom: borde(),
  left: borde(),
  right: borde(),
};

const ALINEACION_CELDA = {
  izquierda: AlignmentType.LEFT,
  centro: AlignmentType.CENTER,
  derecha: AlignmentType.RIGHT,
};

function celda(contenido, { ancho, fuente, alin = 'izquierda', cabecera = false, fondo, negrita, colspan }) {
  const color = cabecera ? 'FFFFFF' : undefined;
  const textos = Array.isArray(contenido) ? contenido : [contenido];
  const parrafos = textos.map((t, i) => {
    if (t instanceof Paragraph) return t;
    return new Paragraph({
      alignment: ALINEACION_CELDA[alin],
      spacing: { before: 0, after: i === textos.length - 1 ? 0 : 30, line: 240 },
      children: aRuns(String(t ?? ''), { size: fuente, bold: cabecera || negrita, color }),
    });
  });
  return new TableCell({
    width: { size: ancho, type: WidthType.DXA },
    columnSpan: colspan,
    borders: BORDES,
    shading: fondo ? { type: ShadingType.CLEAR, fill: fondo, color: 'auto' } : undefined,
    margins: { top: 22, bottom: 22, left: 90, right: 90 },
    verticalAlign: cabecera ? VerticalAlign.CENTER : VerticalAlign.TOP,
    children: parrafos,
  });
}

/**
 * Tabla con título numerado arriba ("Tabla N. título") y encabezado repetido en cada página.
 * opts:
 *   clave      identificador para refTabla() (opcional pero recomendado)
 *   titulo     texto del pie/título
 *   columnas   [{ t: 'Encabezado', w: proporción (número), a: 'izquierda'|'centro'|'derecha' }]
 *   filas      array de filas; cada fila es un array de celdas (string | string[] para varios párrafos)
 *   fuente     tamaño de letra de la tabla en puntos (por defecto 9)
 *   zebra      true por defecto
 *   anchoTotal DXA (por defecto el ancho útil, 9072)
 *   origen     texto opcional «Fuente: …» bajo la tabla
 *   negritaPrimera  true: primera columna en negrita
 */
function tabla(opts) {
  const { columnas, filas, titulo: tituloTabla, clave } = opts;
  const ptFuente = (opts.fuente || 9) * 2;
  const total = opts.anchoTotal || PAGINA.anchoUtil;
  const sumaW = columnas.reduce((s, c) => s + (c.w || 1), 0);
  const anchos = columnas.map((c) => Math.round((total * (c.w || 1)) / sumaW));
  // Corrige el redondeo para que sumen exactamente `total`
  anchos[anchos.length - 1] += total - anchos.reduce((s, a) => s + a, 0);

  const cabecera = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: columnas.map((c, i) =>
      celda(c.t, { ancho: anchos[i], fuente: ptFuente, alin: 'centro', cabecera: true, fondo: COLORES.cabeceraTabla })
    ),
  });

  const zebra = opts.zebra !== false;
  const cuerpo = filas.map(
    (fila, r) =>
      new TableRow({
        cantSplit: true,
        children: fila.map((c, i) =>
          celda(c, {
            ancho: anchos[i],
            fuente: ptFuente,
            alin: columnas[i].a || 'izquierda',
            fondo: zebra && r % 2 === 1 ? COLORES.zebra : undefined,
            negrita: opts.negritaPrimera && i === 0,
          })
        ),
      })
  );

  const t = new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: anchos,
    layout: TableLayoutType.FIXED,
    rows: [cabecera, ...cuerpo],
  });

  const salida = [];
  if (tituloTabla) {
    const n = registrarTabla(clave);
    salida.push(
      new Paragraph({
        style: 'PieDeTabla',
        keepNext: true,
        children: [
          new TextRun({ text: `Tabla ${n}. `, bold: true, font: FUENTE, size: 20, color: COLORES.oscuro }),
          ...aRuns(tituloTabla, { size: 20, color: COLORES.gris }),
        ],
      })
    );
  } else if (clave) {
    registrarTabla(clave);
  }
  salida.push(t);
  if (opts.origen) {
    salida.push(nota(`Fuente: ${opts.origen}`));
  } else {
    salida.push(espacio(6));
  }
  return salida;
}

// --- Figuras y capturas -----------------------------------------------------------------------------

function dimensionesPng(buffer) {
  // Cabecera PNG: firma de 8 bytes + chunk IHDR (ancho y alto como enteros de 32 bits a partir del byte 16)
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') throw new Error('Archivo PNG inválido');
  return { ancho: buffer.readUInt32BE(16), alto: buffer.readUInt32BE(20) };
}

/**
 * Figura (imagen PNG centrada) con pie numerado «Figura N. título».
 * opts: { clave, archivo (ruta del PNG), titulo, anchoCm (por defecto 15,5), origen, alt }
 */
function figura(opts) {
  const { clave, archivo, titulo: tituloFigura } = opts;
  const n = registrarFigura(clave);
  const datos = fs.readFileSync(archivo);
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
        altText: { title: `Figura ${n}`, description: opts.alt || tituloFigura, name: `figura-${clave}` },
      }),
    ],
  });
  const pie = new Paragraph({
    style: 'PieDeFigura',
    children: [
      new TextRun({ text: `Figura ${n}. `, bold: true, font: FUENTE, size: 20, color: COLORES.oscuro }),
      ...aRuns(tituloFigura + (opts.origen ? ` Fuente: ${opts.origen}` : ''), { size: 20, color: COLORES.gris }),
    ],
  });
  return [imagen, pie];
}

/**
 * Recuadro de captura de pantalla pendiente: borde discontinuo y «[[CAPTURA n: descripción]]».
 * opts: { altoCm (por defecto 5) }
 */
function capturaRecuadro(n, descripcion, opts = {}) {
  const alto = Math.round(((opts.altoCm || 5) / 2.54) * 1440);
  const discontinuo = { style: BorderStyle.DASHED, size: 8, color: COLORES.grisClaro };
  const t = new Table({
    width: { size: PAGINA.anchoUtil, type: WidthType.DXA },
    columnWidths: [PAGINA.anchoUtil],
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        cantSplit: true,
        height: { value: alto, rule: HeightRule.ATLEAST },
        children: [
          new TableCell({
            width: { size: PAGINA.anchoUtil, type: WidthType.DXA },
            borders: { top: discontinuo, bottom: discontinuo, left: discontinuo, right: discontinuo },
            shading: { type: ShadingType.CLEAR, fill: 'FAFAFA', color: 'auto' },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 70, bottom: 70, left: 200, right: 200 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                spacing: { before: 0, after: 0 },
                children: [marcador(descripcion, `CAPTURA ${n}`)],
              }),
            ],
          }),
        ],
      }),
    ],
  });
  return [t, espacio(10)];
}

// --- Cajas de aviso ---------------------------------------------------------------------------------

const TIPOS_CAJA = {
  info: { fondo: COLORES.infoFondo, borde: COLORES.infoBorde },
  aviso: { fondo: COLORES.avisoFondo, borde: COLORES.avisoBorde },
  ok: { fondo: COLORES.okFondo, borde: COLORES.okBorde },
};

/** Caja de color con borde izquierdo grueso. contenido: string | string[] (un párrafo por elemento). */
function caja(tituloCaja, contenido, tipo = 'info') {
  const c = TIPOS_CAJA[tipo];
  const textos = Array.isArray(contenido) ? contenido : [contenido];
  const hijos = [];
  if (tituloCaja) {
    hijos.push(
      new Paragraph({
        spacing: { before: 0, after: 60, line: 252 },
        keepNext: true,
        children: runs(tituloCaja, { bold: true, size: 21, color: c.borde }),
      })
    );
  }
  textos.forEach((t, i) =>
    hijos.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: i === textos.length - 1 ? 0 : 60, line: 252 },
        children: runs(t, { size: 21 }),
      })
    )
  );
  const sinBorde = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const t = new Table({
    width: { size: PAGINA.anchoUtil, type: WidthType.DXA },
    columnWidths: [PAGINA.anchoUtil],
    layout: TableLayoutType.FIXED,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: PAGINA.anchoUtil, type: WidthType.DXA },
            borders: {
              top: sinBorde,
              bottom: sinBorde,
              right: sinBorde,
              left: { style: BorderStyle.SINGLE, size: 24, color: c.borde },
            },
            shading: { type: ShadingType.CLEAR, fill: c.fondo, color: 'auto' },
            margins: { top: 100, bottom: 100, left: 180, right: 160 },
            children: hijos,
          }),
        ],
      }),
    ],
  });
  return [t, espacio(10)];
}

// --- Bloque de código -------------------------------------------------------------------------------

function codigo(lineas) {
  const arr = Array.isArray(lineas) ? lineas : String(lineas).split('\n');
  return arr.map(
    (linea, i) =>
      new Paragraph({
        alignment: AlignmentType.LEFT,
        keepLines: true,
        keepNext: i < arr.length - 1,
        spacing: { before: 0, after: i === arr.length - 1 ? 160 : 0, line: 240 },
        indent: { left: 284 },
        shading: { type: ShadingType.CLEAR, fill: COLORES.codigoFondo, color: 'auto' },
        children: [new TextRun({ text: linea === '' ? ' ' : linea, font: FUENTE_CODIGO, size: 18 })],
      })
  );
}

module.exports = {
  runs,
  marcador,
  parrafo,
  h1,
  h2,
  h3,
  h1sn,
  titulo,
  lista,
  listaNumerada,
  tabla,
  figura,
  capturaRecuadro,
  caja,
  codigo,
  nota,
  salto,
  espacio,
  refTabla,
  refFigura,
  numeroTabla,
  numeroFigura,
  reiniciar,
  numeracionTablas,
};
