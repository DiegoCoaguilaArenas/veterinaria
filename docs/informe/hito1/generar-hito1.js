'use strict';

/**
 * generar-hito1.js — genera docs/informe/Hito1_Evidencia_VetSaaS.docx con docx-js.
 *
 * Sigue la estructura del documento de ejemplo de la asignatura («Requerimientos, modelo de datos y
 * arquitectura»): 1. Requerimientos, 2. Modelo de datos, 3. Arquitectura, 4. Evidencias del Hito 1 y
 * 5. Consideraciones para la entrega. Abarca TODO el proyecto (sistema base, mejoras v2, tienda y adopción).
 *
 * Uso (desde docs/informe/):   npm run hito1      (equivale a  node hito1/generar-hito1.js)
 *
 * Fuentes: backend/prisma/schema.prisma (entidades, atributos, relaciones y diagramas ER), ../datos.js (cifras),
 * docs/PLAN_TIENDA_ADOPCION.md (estado de las fases) y el sistema de archivos (árboles de carpetas y módulos).
 */

const fs = require('fs');
const path = require('path');
const {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  ShadingType,
  AlignmentType,
  Header,
  Footer,
  PageNumber,
  ImageRun,
  PageOrientation,
  SectionType,
  LevelFormat,
  VerticalAlign,
  TableLayoutType,
} = require('docx');

const d = require('../datos');
const { parsear } = require('./esquema');
const { generarFiguras } = require('./figuras-hito1');
const K = require('./contenido');

const { aplicarCaratula } = require('../sesion02/aplicar-caratula');

const SALIDA = path.join(__dirname, '..', 'Hito1_Evidencia_VetSaaS.docx');
// Carátula oficial de la universidad (sin modificar, la misma de la sesión 2); solo cambia el título del tema.
const CARATULA = path.join(__dirname, '..', 'sesion02', 'caratula', 'CARATULA.docx');
const TITULO_TEMA = 'Hito 1: Propuesta y diseño técnico del sistema VetSaaS';
const FUENTE = 'Times New Roman';
const CODIGO = 'Courier New';
const GRIS = '4B5563';
const LINEA = 'BFC5CC';
const SOMBRA = 'EEF1F2';

// Medidas (twips): A4 vertical con márgenes de 2 cm; apaisado con 1,5 cm.
const PAG = { ancho: 11906, alto: 16838 };
const MARGEN = 1134;
const ANCHO_UTIL = PAG.ancho - 2 * MARGEN; // 9638
const MARGEN_APAISADO = 850;

// --- Texto en línea: **negrita**, `código` y [[COMPLETAR: …]] (resaltado) ------------------------------------

function runs(texto, { size = 22, bold = false, italics = false, color } = {}) {
  // Salvaguarda: un valor sin definir en el texto es siempre un error (así no se publica «undefined»).
  if (/undefined|\bNaN\b|\[object/.test(texto)) throw new Error(`Texto con un valor sin definir: ${texto.slice(0, 120)}`);
  const out = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[\[[^\]]+\]\])/g;
  let ultimo = 0;
  let m;
  const base = { font: FUENTE, size, bold, italics, color };
  while ((m = re.exec(texto))) {
    if (m.index > ultimo) out.push(new TextRun({ ...base, text: texto.slice(ultimo, m.index) }));
    const t = m[0];
    if (t.startsWith('**')) out.push(new TextRun({ ...base, bold: true, text: t.slice(2, -2) }));
    else if (t.startsWith('`')) out.push(new TextRun({ ...base, font: CODIGO, size: Math.round(size * 0.88), text: t.slice(1, -1) }));
    else out.push(new TextRun({ ...base, text: t, highlight: 'yellow' }));
    ultimo = m.index + t.length;
  }
  if (ultimo < texto.length) out.push(new TextRun({ ...base, text: texto.slice(ultimo) }));
  return out;
}

const p = (texto, o = {}) =>
  new Paragraph({
    keepNext: o.keepNext,
    alignment: o.centro ? AlignmentType.CENTER : o.justificado === false ? AlignmentType.LEFT : AlignmentType.LEFT,
    spacing: { before: o.antes ?? 0, after: o.despues ?? 110, line: o.interlineado ?? 264 },
    indent: o.sangria ? { left: o.sangria } : undefined,
    children: runs(texto, { size: o.size ?? 22, bold: o.bold, italics: o.italics, color: o.color }),
  });

const h1 = (t, { regla = true } = {}) =>
  new Paragraph({
    heading: 'Heading1',
    keepNext: true,
    pageBreakBefore: false,
    spacing: { before: regla ? 360 : 0, after: 140 },
    border: regla ? { top: { style: BorderStyle.SINGLE, size: 6, color: 'A3A9AF', space: 10 } } : undefined,
    children: [new TextRun({ text: t, font: FUENTE, size: 32, bold: true })],
  });
const h2 = (t) =>
  new Paragraph({ heading: 'Heading2', keepNext: true, spacing: { before: 240, after: 100 }, children: [new TextRun({ text: t, font: FUENTE, size: 25, bold: true })] });
const h3 = (t) =>
  new Paragraph({ heading: 'Heading3', keepNext: true, spacing: { before: 170, after: 60 }, children: [new TextRun({ text: t, font: FUENTE, size: 22, bold: true })] });

const viñetas = (items, { size = 22 } = {}) =>
  items.map(
    (t) =>
      new Paragraph({
        numbering: { reference: 'viñetas', level: 0 },
        spacing: { before: 0, after: 50, line: 264 },
        children: runs(t, { size }),
      })
  );
const pasos = (items) =>
  items.map(
    (t) =>
      new Paragraph({ numbering: { reference: 'pasos', level: 0 }, spacing: { before: 0, after: 50, line: 264 }, children: runs(t) })
  );

const bloqueCodigo = (lineas, size = 17) =>
  lineas.map(
    (l, i) =>
      new Paragraph({
        keepNext: i < lineas.length - 1,
        keepLines: true,
        spacing: { before: 0, after: 0, line: 232 },
        shading: { type: ShadingType.CLEAR, fill: 'F5F6F7', color: 'auto' },
        children: [new TextRun({ text: l === '' ? ' ' : l, font: CODIGO, size })],
      })
  );

// --- Tablas ---------------------------------------------------------------------------------------------

const borde = (color = LINEA, size = 4) => ({ style: BorderStyle.SINGLE, size, color });
const sinBorde = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };

/**
 * columnas: [{ t, w (porcentaje), centro?, mono? }]; filas: array de arrays de texto, o { grupo }.
 * La fila de encabezado se repite en cada página y las filas no se parten.
 */
function tabla({ columnas, filas, fuente = 20, ancho = ANCHO_UTIL }) {
  const total = columnas.reduce((a, c) => a + c.w, 0);
  const anchos = columnas.map((c) => Math.round((c.w / total) * ancho));
  anchos[anchos.length - 1] += ancho - anchos.reduce((a, b) => a + b, 0);
  const margenes = { top: 36, bottom: 36, left: 80, right: 80 };

  const celda = (contenido, i, { cab = false, span = 1, sombra, negrita = false } = {}) =>
    new TableCell({
      columnSpan: span,
      width: { size: span === 1 ? anchos[i] : ancho, type: WidthType.DXA },
      margins: margenes,
      verticalAlign: VerticalAlign.CENTER,
      shading: sombra ? { type: ShadingType.CLEAR, fill: sombra, color: 'auto' } : undefined,
      borders: {
        top: cab ? borde('7B838B', 8) : sinBorde,
        bottom: cab ? borde('7B838B', 8) : borde(),
        left: sinBorde,
        right: sinBorde,
      },
      children: String(contenido)
        .split('\n')
        .map(
          (linea) =>
            new Paragraph({
              alignment: columnas[i]?.centro && span === 1 ? AlignmentType.CENTER : AlignmentType.LEFT,
              spacing: { before: 0, after: 0, line: 240 },
              children: runs(linea, { size: fuente, bold: cab || negrita || columnas[i]?.negrita }),
            })
        ),
    });

  const cabecera = new TableRow({ tableHeader: true, cantSplit: true, children: columnas.map((c, i) => celda(c.t, i, { cab: true })) });
  const cuerpo = filas.map((f) =>
    Array.isArray(f)
      ? new TableRow({ cantSplit: true, children: f.map((c, i) => celda(c, i)) })
      : new TableRow({ cantSplit: true, children: [celda(f.grupo, 0, { span: columnas.length, sombra: SOMBRA, negrita: true })] })
  );
  return new Table({
    width: { size: ancho, type: WidthType.DXA },
    columnWidths: anchos,
    layout: TableLayoutType.FIXED,
    rows: [cabecera, ...cuerpo],
  });
}
const sep = (despues = 120) => new Paragraph({ spacing: { before: 0, after: despues }, children: [] });

// --- Imágenes -------------------------------------------------------------------------------------------

/** Figura centrada que cabe en (maxAnchoCm × maxAltoCm), con su pie «Figura n. …». */
function figura({ clave, rutas, n, pie, maxAnchoCm, maxAltoCm, saltoPrevio = false }) {
  const f = rutas[clave];
  const esc = Math.min(maxAnchoCm / f.ancho, maxAltoCm / f.alto);
  const px = (cm) => Math.round((cm / 2.54) * 96);
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      pageBreakBefore: saltoPrevio,
      keepNext: true,
      spacing: { before: 60, after: 60 },
      children: [
        new ImageRun({
          type: 'png',
          data: fs.readFileSync(f.ruta),
          transformation: { width: px(f.ancho * esc), height: px(f.alto * esc) },
          altText: { title: `Figura ${n}`, description: pie, name: `figura-${clave}` },
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 100 },
      children: [new TextRun({ text: `Figura ${n}. `, font: FUENTE, size: 20, bold: true }), new TextRun({ text: pie, font: FUENTE, size: 20, italics: true })],
    }),
  ];
}

// --- Árboles de carpetas (leídos del sistema de archivos) ---------------------------------------------

const RAIZ = K.RAIZ;
const dirsDe = (rel) =>
  fs
    .readdirSync(path.join(RAIZ, rel))
    .filter((n) => fs.statSync(path.join(RAIZ, rel, n)).isDirectory() && n !== 'node_modules')
    .sort();
const archivosDe = (rel, filtro) =>
  fs
    .readdirSync(path.join(RAIZ, rel))
    .filter((n) => fs.statSync(path.join(RAIZ, rel, n)).isFile() && filtro(n))
    .sort();

/** nodos: [{ n: 'nombre', c: 'comentario', h: [nodos] }] → líneas con ├── └── │. */
function arbol(nodos, prefijo = '') {
  const lineas = [];
  nodos.forEach((nodo, i) => {
    const ultimo = i === nodos.length - 1;
    const texto = nodo.c ? `${nodo.n.padEnd(26)}${nodo.c}` : nodo.n;
    lineas.push(`${prefijo}${ultimo ? '└── ' : '├── '}${texto}`.trimEnd());
    if (nodo.h) lineas.push(...arbol(nodo.h, prefijo + (ultimo ? '    ' : '│   ')));
  });
  return lineas;
}

function arbolBackend(nMigraciones) {
  const modulos = dirsDe('backend/src/modules').map((m) => ({ n: `${m}/` }));
  return [
    'backend/',
    ...arbol([
      { n: 'prisma/', h: [{ n: 'schema.prisma', c: `modelo de datos (${parsear().modelos.length} entidades)` }, { n: 'migrations/', c: `${nMigraciones} migraciones` }, { n: 'seed.js', c: 'datos de demostración' }] },
      {
        n: 'src/',
        h: [
          { n: 'config/', c: 'variables de entorno y registros' },
          { n: 'constants/', c: 'estados, etiquetas, categorías, especies' },
          { n: 'docs/openapi/', c: 'especificación OpenAPI 3.0.3' },
          { n: 'middlewares/', c: 'authenticate, authorize, tenantScope, validate…' },
          { n: 'modules/', c: 'un módulo por recurso', h: modulos },
          { n: 'routes/', c: 'montaje de las rutas /api' },
          { n: 'storage/', c: 'drivers local, bd y memoria' },
          { n: 'utils/', c: 'respuestas, paginación, archivos' },
          { n: 'app.js', c: 'aplicación Express' },
          { n: 'server.js', c: 'arranque y Socket.io' },
        ],
      },
      { n: 'tests/', c: 'unit, integration y db (PostgreSQL real)' },
      { n: 'postman/', c: 'colección y servidor de prueba' },
      { n: 'Dockerfile' },
      { n: 'package.json' },
    ]),
  ];
}

function arbolFrontend() {
  const paginas = dirsDe('frontend/src/pages').map((m) => `${m}`).join(', ');
  const servicios = archivosDe('frontend/src/services', (n) => n.endsWith('.js') && !n.includes('.test.')).map((n) => ({ n }));
  return [
    'frontend/',
    ...arbol([
      {
        n: 'src/',
        h: [
          { n: 'components/', c: 'componentes reutilizables (tienda, ficha, citas…)' },
          { n: 'context/', c: 'sesión, marca, carrito, bandejas' },
          { n: 'hooks/', c: 'useFetch, useMutation, useConfirmacion…' },
          { n: 'layouts/', c: 'diseños por rol' },
          { n: 'pages/', c: paginas },
          { n: 'router/', c: 'rutas y protección por rol' },
          { n: 'services/', c: 'consumo de la API REST (Axios)', h: servicios },
          { n: 'utils/', c: 'lógica pura (carrito, formato, tema…)' },
          { n: 'App.jsx' },
          { n: 'main.jsx' },
        ],
      },
      { n: 'package.json' },
    ]),
  ];
}

// --- Documento ------------------------------------------------------------------------------------------

function construir() {
  const rutas = generarFiguras();
  const esq = parsear();
  const nTablas = esq.modelos.length;
  const nEnums = Object.keys(esq.enums).length;
  const migraciones = fs.readdirSync(path.join(RAIZ, 'backend', 'prisma', 'migrations')).filter((n) => /^[0-9]/.test(n));
  const nRf = K.RF.filter(Array.isArray).length;
  const nRn = K.RN.filter(Array.isArray).length;

  // ---- Sección A (vertical): título, 1, 2.1 a 2.4
  const A = [];
  A.push(new Paragraph({ spacing: { before: 0, after: 100 }, children: [new TextRun({ text: 'HITO 1: PROPUESTA Y DISEÑO TÉCNICO', font: FUENTE, size: 36, bold: true })] }));
  A.push(p('**VetSaaS** — Plataforma SaaS multi-clínica de gestión veterinaria, con tienda y adopción de mascotas', { size: 25, bold: true, despues: 140 }));
  [
    '**Asignatura:** Plataformas para el Desarrollo de Aplicaciones',
    '**Unidad:** III – Proyecto Integrador',
    '**Equipo:** [[COMPLETAR: nombre del equipo]]',
    '**Integrantes:** Coaguila Arenas Diego Fabricio; Molleda Flores Josuhe; Quispe Pilares Jose Julian',
  ].forEach((t, i, a) => A.push(p(t, { despues: i === a.length - 1 ? 60 : 20, size: 21 })));

  A.push(h1('1. REQUERIMIENTOS DEL SISTEMA'));
  A.push(p('Los requerimientos describen las funcionalidades que tendrá el sistema y las condiciones técnicas que deberá cumplir. Abarcan todo el proyecto: la gestión de clínicas, citas e historias clínicas, y las ampliaciones de búsqueda por necesidad, solicitudes de reserva, tienda por clínica y adopción de mascotas.'));
  A.push(
    p(
      'Actores: visitante (sin sesión), cliente, veterinario, administrador de clínica y super administrador. Los códigos RF-01 a RF-63 y RNF-01 a RNF-20 son los del informe técnico del proyecto; RF-64 a RF-85 y RNF-21 a RNF-24 corresponden a la tienda, la adopción y las mejoras complementarias, y RF-86 a RF-97 y RNF-25 a RNF-27, a los horarios por veterinario y las recomendaciones por especie.',
      { size: 21, color: GRIS }
    )
  );

  A.push(h2('1.1. Requerimientos funcionales'));
  A.push(p(`Son las acciones y operaciones que el sistema debe permitir realizar a sus usuarios (${nRf} requerimientos, agrupados por módulo).`, { keepNext: true }));
  A.push(tabla({ columnas: [{ t: 'Código', w: 11, negrita: true }, { t: 'Requerimiento funcional', w: 89 }], filas: K.RF, fuente: 20 }));

  A.push(h2('1.2. Requerimientos no funcionales'));
  A.push(p('Describen las características de calidad y las condiciones que debe cumplir la solución.', { keepNext: true }));
  A.push(tabla({ columnas: [{ t: 'Código', w: 12, negrita: true }, { t: 'Requerimiento no funcional', w: 88 }], filas: K.RNF, fuente: 20 }));

  A.push(h2('1.3. Reglas de negocio'));
  A.push(p(`Son condiciones que determinan cómo deben ejecutarse las operaciones del sistema (${nRn} reglas).`, { keepNext: true }));
  A.push(tabla({ columnas: [{ t: 'Código', w: 11, negrita: true }, { t: 'Regla de negocio', w: 89 }], filas: K.RN, fuente: 20 }));

  A.push(h1('2. MODELO DE DATOS'));
  A.push(
    p(
      `El modelo de datos define las entidades que permiten almacenar la información del sistema y las relaciones existentes entre ellas. Se implementa en PostgreSQL mediante Prisma: **${nTablas} entidades**, ${nEnums} enumeraciones y ${migraciones.length} migraciones (sistema base, solicitudes y búsqueda, y tienda y adopción).`
    )
  );

  A.push(h2('2.1. Identificación de entidades'));
  A.push(p('Para el proyecto se identifican las siguientes entidades:', { keepNext: true }));
  const modulo = (n) => (['Producto', 'Pedido', 'PedidoItem'].includes(n) ? 'Tienda' : ['MascotaAdopcion', 'FotoAdopcion', 'SolicitudAdopcion', 'FavoritoClinica'].includes(n) ? 'Adopción y favoritos' : ['HorarioVeterinario', 'Recomendacion'].includes(n) ? 'Horarios y recomendaciones' : 'Núcleo y reservas');
  A.push(
    tabla({
      columnas: [{ t: 'Entidad', w: 19, negrita: true }, { t: 'Descripción', w: 61 }, { t: 'Módulo', w: 20 }],
      filas: esq.modelos.map((m) => [m.nombre, K.ENTIDADES[m.nombre], modulo(m.nombre)]),
      fuente: 20,
    })
  );

  A.push(h2('2.2. Atributos principales de las entidades'));
  const conUpdated = esq.modelos.filter((m) => m.columnas.some((c) => c.nombre === 'updatedAt')).map((m) => m.nombre);
  const soloCreated = esq.modelos.filter((m) => !m.columnas.some((c) => c.nombre === 'updatedAt')).map((m) => m.nombre);
  A.push(
    p(
      `Los tipos de datos son los del esquema Prisma (\`backend/prisma/schema.prisma\`) sobre PostgreSQL. Por brevedad no se listan \`created_at\`, presente en todas las tablas, ni \`updated_at\`, presente en ${conUpdated.join(', ')} (no lo tienen ${listaY(soloCreated)}).`,
      { size: 21, color: GRIS }
    )
  );
  for (const m of esq.modelos) {
    A.push(h3(`Entidad: ${m.nombre}`));
    const filas = m.columnas
      .filter((c) => !['createdAt', 'updatedAt'].includes(c.nombre))
      .map((c) => [c.columna, c.tipo, c.pk ? 'PK' : c.fk ? `FK → ${c.fk}` : c.unico ? 'UQ' : '', K.descripcionCampo(m.nombre, c)]);
    A.push(
      tabla({
        columnas: [{ t: 'Campo', w: 21 }, { t: 'Tipo de dato', w: 20 }, { t: 'Clave', w: 16 }, { t: 'Descripción', w: 43 }],
        filas,
        fuente: 19,
      })
    );
    if (m.unicos.length) {
      const col = (n) => m.columnas.find((c) => c.nombre === n).columna;
      A.push(p(`Restricción única: ${m.unicos.map((u) => `(${u.map(col).join(', ')})`).join('; ')}.`, { size: 19, color: GRIS, antes: 40, despues: 60 }));
    }
    A.push(sep(40));
  }
  A.push(
    p(
      'Restricciones adicionales de la migración de tienda y adopción (no expresables en Prisma): `CHECK (stock >= 0)` y `CHECK (precio >= 0)` en productos; `CHECK (cantidad > 0)` y `CHECK (precio_unitario >= 0)` en pedido_items; y `CHECK (edad_meses BETWEEN 0 AND 360)` en mascotas_adopcion. Todas las claves foráneas usan `Restrict` y las claves primarias son UUID.',
      { size: 21, color: GRIS }
    )
  );
  A.push(h3('Enumeraciones'));
  A.push(
    tabla({
      columnas: [{ t: 'Enumeración', w: 28, negrita: true }, { t: 'Valores', w: 72 }],
      filas: Object.entries(esq.enums).map(([n, v]) => [n, v.join(', ')]),
      fuente: 19,
    })
  );

  A.push(h2('2.3. Relaciones entre las entidades'));
  A.push(p('Se identifican las siguientes relaciones:', { keepNext: true }));
  const frases = esq.relaciones.map((r) => {
    const k = `${r.hijo}>${r.padre}:${r.campoFk}`;
    if (!K.FRASES_RELACION[k]) throw new Error(`Falta la frase de la relación ${k}`);
    return K.FRASES_RELACION[k];
  });
  A.push(...viñetas(frases));
  K.NOTAS_NM.forEach((t) => A.push(p(t, { antes: 80 })));

  A.push(h2('2.4. Diagrama entidad-relación'));
  A.push(p('El equipo elaboró los diagramas a partir del esquema real de la base de datos (`schema.prisma`), de modo que corresponden exactamente a las entidades y atributos descritos en este documento. Por su tamaño se presentan en tres figuras apaisadas, una por módulo, que en conjunto muestran:', { keepNext: true }));
  A.push(...viñetas([`Las ${nTablas} entidades identificadas (las cajas punteadas son referencias a una entidad dibujada en otra figura).`, 'Los atributos principales, con su tipo de dato.', 'Las claves primarias (PK).', 'Las claves foráneas (FK).', 'Las relaciones entre las entidades.', 'La cardinalidad de cada relación (1, N y 0..1).']));
  A.push(p('**Figura 1:** núcleo y reservas (8 entidades). **Figura 2:** tienda por clínica. **Figura 3:** adopción de mascotas y favoritos. Las entidades de los horarios (HorarioVeterinario) y de las recomendaciones (Recomendacion), posteriores a estas figuras, figuran en las tablas de las secciones 2.1 a 2.3 y en la figura 3 del informe técnico.', { antes: 80 }));

  // ---- Sección B (apaisada): figuras ER
  const maxA = 26.0;
  const maxH = 15.4;
  const B = [
    ...figura({ clave: 'er-nucleo', rutas, n: 1, pie: 'Diagrama entidad-relación del núcleo y las reservas (clínicas, usuarios, servicios, mascotas, citas, historias clínicas y archivos).', maxAnchoCm: maxA, maxAltoCm: maxH }),
    ...figura({ clave: 'er-tienda', rutas, n: 2, pie: 'Diagrama entidad-relación de la tienda por clínica (productos, pedidos y líneas de pedido).', maxAnchoCm: maxA, maxAltoCm: maxH, saltoPrevio: true }),
    ...figura({ clave: 'er-adopcion', rutas, n: 3, pie: 'Diagrama entidad-relación de la adopción de mascotas y los favoritos (mascotas en adopción, fotos, solicitudes y favoritos).', maxAnchoCm: maxA, maxAltoCm: maxH, saltoPrevio: true }),
  ];

  // ---- Sección C (vertical): 3, 4, 5
  const Cc = [];
  Cc.push(h1('3. ARQUITECTURA DEL SISTEMA', { regla: false }));
  Cc.push(h2('3.1. Arquitectura propuesta'));
  Cc.push(p('El sistema utiliza una arquitectura cliente-servidor de tres capas, con aislamiento por clínica (multi-tenant) en todas ellas:', { keepNext: true }));
  Cc.push(h3('Capa de presentación (Frontend)'));
  Cc.push(p('Desarrollada con React 18, Vite y Tailwind CSS en JavaScript, como aplicación de una sola página con rutas por rol. Ofrece el buscador de clínicas y la ficha pública de cada clínica —con las pestañas Información, Tienda y Adopción en tres plantillas visuales—, el flujo de reserva, el panel de la clínica (agenda, solicitudes, servicios, equipo, marca, productos, pedidos y adopciones) y el área del cliente (citas, mascotas, pedidos, solicitudes de adopción y favoritos). Las páginas nunca llaman a la API directamente: todo pasa por la carpeta `services`.'));
  Cc.push(h3('Capa de lógica de negocio (Backend)'));
  Cc.push(p('Desarrollada con Node.js 22 y Express 4. Expone una API REST en JSON organizada en módulos (`routes → controller → service → rules`, más un esquema Zod estricto). Cada petición pasa por cabeceras de seguridad, autenticación JWT, comprobación de rol, selección de la clínica del usuario y validación; los servicios ejecutan las reglas de negocio —las operaciones críticas de reservas, pedidos y adopciones se hacen en transacciones con candado— y las reglas son funciones puras. Un servidor Socket.io atiende al asistente virtual.'));
  Cc.push(h3('Capa de datos (Base de datos)'));
  Cc.push(p(`Utiliza PostgreSQL 16 para almacenar la información (${nTablas} entidades). Prisma ORM realiza las operaciones de consulta, registro, actualización y eliminación, y gestiona las migraciones. Las imágenes (logotipos, productos y mascotas en adopción) se guardan mediante un módulo de almacenamiento con tres drivers intercambiables (local, base de datos y memoria).`));

  Cc.push(h2('3.2. Tecnologías propuestas'));
  Cc.push(tabla({ columnas: [{ t: 'Componente', w: 20, negrita: true }, { t: 'Tecnología', w: 33 }, { t: 'Función', w: 47 }], filas: K.TECNOLOGIAS, fuente: 20 }));

  Cc.push(h2('3.3. Diagrama de arquitectura'));
  Cc.push(p('La Figura 4 muestra cómo se comunican los componentes de la aplicación y las tecnologías utilizadas.', { keepNext: true }));
  Cc.push(...figura({ clave: 'arquitectura', rutas, n: 4, pie: 'Arquitectura de VetSaaS: navegador React, nginx, API REST con sus módulos, PostgreSQL y almacenamiento de imágenes.', maxAnchoCm: 16.4, maxAltoCm: 12.8 }));
  Cc.push(p('La comunicación es la siguiente:', { keepNext: true, antes: 60 }));
  Cc.push(
    ...pasos([
      'El usuario interactúa con la aplicación React desde su navegador.',
      'React, mediante la capa `services` (Axios), envía solicitudes HTTP con el token JWT a la API REST, a través de nginx cuando se ejecuta en Docker.',
      'Express aplica las cabeceras de seguridad, autentica el token, comprueba el rol, fija la clínica del usuario y valida el cuerpo con Zod.',
      'El servicio ejecuta las reglas de negocio; las operaciones críticas (reservas, pedidos, adopciones) se hacen en una transacción con candado.',
      'Prisma consulta o escribe en PostgreSQL; las imágenes pasan por el módulo de almacenamiento.',
      'La API responde en JSON con el formato `{ success, data, message, meta }` o, en error, `{ success: false, error: { code } }`.',
      'React procesa la respuesta y actualiza la interfaz, con estados de carga, éxito, error y vacío.',
    ])
  );

  Cc.push(h2('3.4. Organización del backend'));
  Cc.push(p('El backend se organiza mediante una estructura modular, con una separación clara de responsabilidades:', { keepNext: true }));
  Cc.push(...bloqueCodigo(arbolBackend(migraciones.length)));
  Cc.push(p('Cada carpeta de `modules/` contiene sus archivos `*.routes.js`, `*.controller.js`, `*.service.js`, `*.rules.js` y `*.schema.js`. Las rutas y los controladores no tocan Prisma; los servicios y las reglas no usan `req`, `res` ni Express.', { antes: 100, size: 21 }));

  Cc.push(h2('3.5. Organización del frontend'));
  Cc.push(p('Se utiliza la siguiente estructura:', { keepNext: true }));
  Cc.push(...bloqueCodigo(arbolFrontend()));
  Cc.push(p('La carpeta `services` contiene las funciones encargadas de consumir la API REST mediante Axios; las páginas no llaman a Axios.', { antes: 100, size: 21 }));

  Cc.push(h2('3.6. Comunicación entre frontend y backend'));
  Cc.push(p('La comunicación se realiza mediante solicitudes HTTP utilizando el formato JSON. Ejemplo de consulta de productos de una clínica (público, paginado):', { keepNext: true }));
  Cc.push(p('**Solicitud:**', { despues: 40, keepNext: true }));
  Cc.push(...bloqueCodigo(['GET /api/public/clinicas/{clinicaId}/productos?categoria=HIGIENE&pagina=1&limite=12']));
  Cc.push(p('**Respuesta esperada:**', { despues: 40, antes: 90, keepNext: true }));
  Cc.push(
    ...bloqueCodigo([
      '{',
      '  "success": true,',
      '  "data": [',
      '    {',
      '      "id": "c3a85f21-9d64-4e7b-b1a0-6e2f4d8c9a15",',
      '      "nombre": "Shampoo hipoalergénico 250 ml",',
      '      "precio": 29.9,',
      '      "stock": 3,',
      '      "categoria": "HIGIENE",',
      '      "imagenUrl": null',
      '    }',
      '  ],',
      '  "message": "OK",',
      '  "meta": { "total": 1, "pagina": 1, "limite": 12, "paginas": 1 }',
      '}',
    ])
  );
  Cc.push(p('Ejemplo de error de una regla de negocio (confirmar un pedido sin stock suficiente, HTTP 409):', { antes: 100, keepNext: true }));
  Cc.push(...bloqueCodigo(['{', '  "success": false,', '  "message": "<mensaje en español>",', '  "error": { "code": "STOCK_INSUFICIENTE" }', '}']));
  Cc.push(p('Estos ejemplos representan el formato real de intercambio de información entre React y la API (la respuesta es una versión abreviada del ejemplo de la documentación OpenAPI).', { antes: 100 }));

  Cc.push(h1('4. EVIDENCIAS DEL HITO 1'));
  Cc.push(p('Para considerar completo el primer hito, el equipo presenta:', { keepNext: true }));
  Cc.push(
    tabla({
      columnas: [{ t: 'N.º', w: 5, centro: true }, { t: 'Evidencia', w: 21, negrita: true }, { t: 'Descripción', w: 38 }, { t: 'Dónde se encuentra', w: 36 }],
      filas: [
        ['1', 'Documento de requerimientos', 'Requerimientos funcionales, no funcionales y reglas de negocio.', `Sección 1 de este documento (${nRf} RF, ${K.RNF.length} RNF y ${nRn} RN).`],
        ['2', 'Modelo de datos', 'Entidades, atributos, claves primarias y foráneas.', `Secciones 2.1 a 2.3 (${nTablas} entidades, con sus atributos y claves).`],
        ['3', 'Diagrama entidad-relación', 'Representación visual de las relaciones y cardinalidades.', 'Sección 2.4, Figuras 1 a 3.'],
        ['4', 'Arquitectura del sistema', 'Diagrama de comunicación entre frontend, backend y base de datos.', 'Sección 3.3, Figura 4.'],
        ['5', 'Estructura tecnológica', 'Tecnologías seleccionadas y responsabilidad de cada componente.', 'Secciones 3.1 y 3.2 (tabla de tecnologías).'],
        ['6', 'Repositorio GitHub', 'Repositorio inicial con README y organización preliminar del proyecto.', 'README.md en la raíz y en backend, frontend y pruebas; estructura en 3.4 y 3.5. URL: [[COMPLETAR: URL del repositorio]] (el código aún no se ha subido a GitHub).'],
      ],
      fuente: 20,
    })
  );

  Cc.push(h1('5. CONSIDERACIONES PARA LA ENTREGA'));
  Cc.push(h2('5.1. Coherencia con la propuesta y cambios justificados'));
  Cc.push(p('Los requerimientos corresponden a funcionalidades realmente previstas, el modelo de datos permite implementarlas y la arquitectura representa las tecnologías que el equipo utiliza. Respecto del sistema base planteado inicialmente (gestión de clínicas, citas e historias clínicas) se incorporaron los siguientes cambios, con su justificación:', { keepNext: true }));
  Cc.push(tabla({ columnas: [{ t: 'Cambio', w: 48 }, { t: 'Justificación', w: 52 }], filas: K.CAMBIOS, fuente: 20 }));

  Cc.push(h2('5.2. Estado de avance'));
  const { fases, cifras } = K.estadoFases();
  const etiquetasFase = { 1: 'Esquema, migración, constantes, datos de prueba y base de las pruebas', 2: 'Backend de la tienda', 3: 'Backend de la adopción', 4: 'Frontend de la tienda', 5: 'Frontend de la adopción', 6: 'Mejoras: vencidos, adopción hacia «Mis mascotas» y favoritos', 7: 'Verificación integral y documentación final' };
  Cc.push(
    p(
      `Como lo permite el hito, el sistema no necesita estar completamente programado. El sistema base y las mejoras de reserva están implementados y probados (medición del ${d.FECHA_MEDICION}: backend con ${d.backend.suites} suites y ${d.backend.tests} pruebas, frontend con ${d.frontend.archivosTest} archivos y ${d.frontend.tests} pruebas). La tienda y la adopción avanzan por fases, según \`docs/PLAN_TIENDA_ADOPCION.md\`:`,
      { keepNext: true }
    )
  );
  Cc.push(
    tabla({
      columnas: [{ t: 'Fase', w: 8, centro: true }, { t: 'Alcance', w: 62 }, { t: 'Estado', w: 30 }],
      filas: fases.map((f) => [String(f.n), etiquetasFase[f.n] || f.alcance, f.hecha ? `Hecha (${f.hecha})` : 'Pendiente']),
      fuente: 20,
    })
  );
  const ultima = (clave) => [...cifras].reverse().find((c) => c.texto.toLowerCase().includes(clave));
  const cb = ultima('backend');
  const cf = ultima('frontend');
  if (cb || cf) {
    Cc.push(p(`Últimas cifras registradas: ${cb ? `tras la Fase ${cb.fase}, ${cb.texto}` : ''}${cb && cf ? ' ' : ''}${cf ? `Tras la Fase ${cf.fase}, ${cf.texto}` : ''}`.replace(/\s+/g, ' '), { antes: 100, size: 21 }));
  }

  Cc.push(h2('5.3. Lo que aún no se ha verificado'));
  const verificada = fases.find((f) => f.n === 7)?.hecha;
  if (verificada) {
    Cc.push(p('La verificación integral (Fase 7) está registrada en `docs/PLAN_TIENDA_ADOPCION.md`, con lo que se probó y lo que no.'));
  } else {
    Cc.push(
      ...viñetas([
        'Despliegue en Internet (Render y Neon) y ejecución del flujo de GitHub Actions: no realizados; el repositorio aún no existe en GitHub.',
        'Subida de imágenes (logotipo, producto y fotos de adopción) desde el navegador real: cubierta solo por pruebas automáticas y por Postman.',
        'Concurrencia real en PostgreSQL (confirmar un pedido, aprobar una adopción): requiere la suite `tests/db` sobre una base de pruebas, que se ejecuta con consentimiento del usuario.',
        'Aplicación de la migración de tienda y adopción sobre una base PostgreSQL real y prueba completa con Docker: pendientes de la verificación integral.',
        'Maquetación en móvil (375 px) de las pantallas de adopción y de los estados de error y vacío de la tienda.',
      ])
    );
  }

  const hechas = fases.filter((f) => f.hecha).map((f) => (etiquetasFase[f.n] || f.alcance).replace(/^./, (c) => c.toLowerCase()));
  const avance = hechas.length ? ` En este proyecto, además, ya se completaron: ${listaY(hechas)} (ver 5.2).` : '';
  Cc.push(p(`**Resultado esperado del Hito 1:** contar con una propuesta aprobada y un diseño técnico suficientemente definido para la construcción del backend, la base de datos y la interfaz frontend.${avance}`, { antes: 200 }));

  return { A, B, Cc };
}

// «a, b y c» para listas de nombres
function listaY(lista) {
  if (lista.length <= 1) return lista.join('');
  return `${lista.slice(0, -1).join(', ')} y ${lista[lista.length - 1]}`;
}

// --- Ensamblado -----------------------------------------------------------------------------------------

const encabezado = () =>
  new Header({
    children: [
      new Paragraph({
        spacing: { after: 0 },
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: LINEA, space: 4 } },
        children: [new TextRun({ text: 'VetSaaS — Hito 1: propuesta y diseño técnico', font: FUENTE, size: 18, color: GRIS })],
      }),
    ],
  });
const pie = () =>
  new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 0 },
        children: [new TextRun({ font: FUENTE, size: 18, color: GRIS, children: ['Página ', PageNumber.CURRENT, ' de ', PageNumber.TOTAL_PAGES] })],
      }),
    ],
  });

async function main() {
  const { A, B, Cc } = construir();
  const vertical = { page: { size: { width: PAG.ancho, height: PAG.alto }, margin: { top: 1247, bottom: 1134, left: MARGEN, right: MARGEN, header: 600, footer: 560 } } };
  const apaisado = {
    page: {
      size: { width: PAG.ancho, height: PAG.alto, orientation: PageOrientation.LANDSCAPE },
      margin: { top: MARGEN_APAISADO, bottom: MARGEN_APAISADO, left: MARGEN_APAISADO, right: MARGEN_APAISADO, header: 400, footer: 400 },
    },
  };
  const documento = new Document({
    creator: 'Equipo VetSaaS',
    title: 'VetSaaS — Hito 1: propuesta y diseño técnico',
    description: 'Requerimientos, modelo de datos y arquitectura de VetSaaS (sistema base, tienda y adopción)',
    features: { updateFields: false },
    styles: {
      default: { document: { run: { font: FUENTE, size: 22 } } },
      paragraphStyles: [
        { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FUENTE, size: 32, bold: true }, paragraph: { outlineLevel: 0 } },
        { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FUENTE, size: 25, bold: true }, paragraph: { outlineLevel: 1 } },
        { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FUENTE, size: 22, bold: true }, paragraph: { outlineLevel: 2 } },
      ],
    },
    numbering: {
      config: [
        { reference: 'viñetas', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 600, hanging: 300 } } } }] },
        { reference: 'pasos', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 600, hanging: 360 } } } }] },
      ],
    },
    sections: [
      // Portada de respaldo: aplicarCaratula() la sustituye por la carátula oficial (sin encabezado ni pie).
      { properties: vertical, children: [new Paragraph({ children: [new TextRun({ text: 'Carátula', font: FUENTE, size: 22 })] })] },
      { properties: { ...vertical, type: SectionType.NEXT_PAGE }, headers: { default: encabezado() }, footers: { default: pie() }, children: A },
      { properties: { ...apaisado, type: SectionType.NEXT_PAGE }, headers: { default: encabezado() }, footers: { default: pie() }, children: B },
      { properties: { ...vertical, type: SectionType.NEXT_PAGE }, headers: { default: encabezado() }, footers: { default: pie() }, children: Cc },
    ],
  });
  const buffer = await Packer.toBuffer(documento);
  fs.writeFileSync(SALIDA, buffer);
  if (fs.existsSync(CARATULA)) {
    aplicarCaratula({ docxSalida: SALIDA, docxCaratula: CARATULA, titulo: TITULO_TEMA });
    console.log(`Carátula oficial aplicada (título del tema: «${TITULO_TEMA}»).`);
  } else {
    console.warn(`AVISO: no existe ${CARATULA}; el documento queda sin carátula.`);
  }
  console.log(`Documento generado: ${SALIDA} (${(buffer.length / 1024).toFixed(0)} kB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
