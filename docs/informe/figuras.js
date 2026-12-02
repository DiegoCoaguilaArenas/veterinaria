'use strict';

/**
 * figuras.js — diagramas del informe: SVG escritos a mano (cajas, flechas y texto) → PNG con
 * @resvg/resvg-js (binario precompilado; sin Python ni canvas).
 *
 * Salida en docs/informe/figuras/: arquitectura.svg|png, er.svg|png, despliegue.svg|png.
 *
 * API:
 *   figuraArquitectura() / figuraER() / figuraDespliegue()  -> string SVG
 *   generarFiguras()    -> { arquitectura, er, despliegue } con las rutas absolutas de los .png (síncrono)
 *   rutaPng(clave)      -> ruta absoluta del PNG de una figura ('arquitectura' | 'er' | 'despliegue')
 *
 * `node figuras.js` regenera los tres .svg y .png.
 */

const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const CARPETA = path.join(__dirname, 'figuras');
const FUENTE = "Calibri, 'Segoe UI', Arial, sans-serif";

const C = {
  primario: '#0F766E',
  oscuro: '#134E4A',
  texto: '#1F2937',
  gris: '#4B5563',
  grisClaro: '#9CA3AF',
  borde: '#7A9C98',
  fondo: '#F2F7F6',
  fondoAlt: '#FFFFFF',
  azul: '#1D4ED8',
  ambar: '#B45309',
  violeta: '#6D28D9',
  rojo: '#B91C1C',
  externo: '#FFF7E0',
  externoBorde: '#D98E04',
};

// --- Primitivas SVG ---------------------------------------------------------------------------------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function svgBase(ancho, alto, cuerpo) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="${FUENTE}">` +
    '<defs>' +
    `<marker id="punta" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0 L10,4 L0,8 z" fill="${C.gris}"/></marker>` +
    `<marker id="puntaTeal" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0 L10,4 L0,8 z" fill="${C.primario}"/></marker>` +
    '</defs>' +
    `<rect width="${ancho}" height="${alto}" fill="#FFFFFF"/>` +
    cuerpo +
    '</svg>'
  );
}

function texto(x, y, s, { size = 12, peso = 'normal', fill = C.texto, anchor = 'start', italica = false } = {}) {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${peso}" fill="${fill}" text-anchor="${anchor}"${
    italica ? ' font-style="italic"' : ''
  }>${esc(s)}</text>`;
}

/** Varias líneas de texto centradas/alineadas a partir de (x, yPrimera). */
function lineas(x, yPrimera, arr, { size = 12, paso = 16, anchor = 'middle', fill = C.texto, peso = 'normal' } = {}) {
  return arr.map((l, i) => texto(x, yPrimera + i * paso, l, { size, anchor, fill, peso })).join('');
}

function rect(x, y, w, h, { fill = C.fondo, stroke = C.borde, sw = 1.5, rx = 8, dash } = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${
    dash ? ` stroke-dasharray="${dash}"` : ''
  }/>`;
}

/** Caja con título (negrita) y líneas de detalle, centrada. */
function caja({ x, y, w, h, titulo, detalle = [], fill = C.fondoAlt, stroke = C.borde, tituloFill = C.oscuro, size = 12, dash, sw }) {
  const total = (titulo ? 1 : 0) + detalle.length;
  const paso = size + 4;
  const inicio = y + (h - (total - 1) * paso) / 2 + size * 0.35;
  let s = rect(x, y, w, h, { fill, stroke, dash, sw });
  let i = 0;
  if (titulo) {
    s += texto(x + w / 2, inicio, titulo, { size: size + 1, peso: 'bold', fill: tituloFill, anchor: 'middle' });
    i = 1;
  }
  detalle.forEach((l, k) => {
    s += texto(x + w / 2, inicio + (i + k) * paso, l, { size: size - 0.5, fill: C.gris, anchor: 'middle' });
  });
  return s;
}

/** Contenedor (marco con rótulo arriba a la izquierda). */
function contenedor({ x, y, w, h, rotulo, fill = '#FAFCFC', stroke = C.primario, dash }) {
  return rect(x, y, w, h, { fill, stroke, sw: 2, rx: 12, dash }) + texto(x + 14, y + 22, rotulo, { size: 13.5, peso: 'bold', fill: stroke });
}

/** Polilínea con flecha(s) y etiqueta opcional. puntos: [[x,y],...] */
function flecha(puntos, { color = C.gris, dash, doble = false, grosor = 1.8, etiqueta, fin = true } = {}) {
  const marca = color === C.primario ? 'puntaTeal' : 'punta';
  const pts = puntos.map((p) => p.join(',')).join(' ');
  let s = `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${grosor}"${
    dash ? ` stroke-dasharray="${dash}"` : ''
  }${fin ? ` marker-end="url(#${marca})"` : ''}${doble ? ` marker-start="url(#${marca})"` : ''} stroke-linejoin="round"/>`;
  if (etiqueta) {
    const { x, y, t, anchor = 'middle', size = 10.5 } = etiqueta;
    const arr = Array.isArray(t) ? t : [t];
    s += arr.map((l, i) => texto(x, y + i * (size + 2), l, { size, fill: color === C.primario ? C.primario : C.gris, anchor, italica: true })).join('');
  }
  return s;
}

// --- Figura 1: arquitectura -------------------------------------------------------------------------

function figuraArquitectura() {
  const W = 940;
  const H = 720;
  let s = '';

  // Navegador (cliente)
  s += contenedor({ x: 230, y: 16, w: 470, h: 150, rotulo: 'Navegador del usuario — SPA React 18 (Vite 5, Tailwind 3)' });
  s += caja({ x: 248, y: 50, w: 140, h: 100, titulo: 'Páginas por rol', detalle: ['Público · Cliente', 'Personal · Super admin', 'Sesión · marca · sondeo'], size: 11.5 });
  s += caja({ x: 398, y: 50, w: 150, h: 100, titulo: 'Capa de servicios', detalle: ['Axios (api.js)', 'Interceptor JWT', 'Errores del envelope'], size: 11.5 });
  s += caja({ x: 558, y: 50, w: 126, h: 100, titulo: 'Widget de chat', detalle: ['socket.io-client', 'Respaldo REST'], size: 11.5 });

  // Clientes de prueba (izquierda)
  s += caja({ x: 20, y: 40, w: 170, h: 100, titulo: 'Swagger UI y Postman', detalle: ['Newman (colección de', '565 requests)', 'Clientes de la API'], fill: C.externo, stroke: C.externoBorde, size: 11.5 });
  // Jitsi (derecha)
  s += caja({ x: 745, y: 40, w: 175, h: 100, titulo: 'Jitsi Meet (externo)', detalle: ['Sala por enlace único', 'TELEMED_BASE_URL', 'La API solo genera el enlace'], fill: C.externo, stroke: C.externoBorde, size: 11.5 });
  s += flecha([[700, 90], [745, 90]], { dash: '5,4', etiqueta: { x: 722, y: 80, t: 'enlace', size: 9.5 } });

  // API
  s += contenedor({ x: 40, y: 240, w: 860, h: 300, rotulo: 'API REST — Node.js (≥ 18) + Express 4, CommonJS' });
  // Fila 1: middlewares
  s += caja({ x: 58, y: 272, w: 188, h: 62, titulo: 'pino · helmet · CORS', detalle: ['CSP estricta; JSON ≤ 100 kb', 'límite de intentos en /auth'], size: 11.5 });
  s += caja({ x: 276, y: 272, w: 188, h: 62, titulo: 'authenticate', detalle: ['JWT HS256; usuario y rol', 'recargados desde la BD'], size: 11.5 });
  s += caja({ x: 494, y: 272, w: 188, h: 62, titulo: 'authorize · tenantScope', detalle: ['rol permitido', 'tenant = clínica del usuario'], size: 11.5 });
  s += caja({ x: 712, y: 272, w: 170, h: 62, titulo: 'validate (Zod)', detalle: ['body, params y query', '.strict()'], size: 11.5 });
  s += flecha([[246, 303], [276, 303]]) + flecha([[464, 303], [494, 303]]) + flecha([[682, 303], [712, 303]]);
  // Fila 2: capas
  s += caja({ x: 58, y: 366, w: 150, h: 62, titulo: 'routes', detalle: ['/api/auth, /citas,', '/pacientes… (14 módulos)'], size: 11.5, fill: C.fondo });
  s += caja({ x: 238, y: 366, w: 150, h: 62, titulo: 'controller', detalle: ['delgado: HTTP ↔', 'llamada al servicio'], size: 11.5, fill: C.fondo });
  s += caja({ x: 418, y: 366, w: 270, h: 62, titulo: 'service', detalle: ['reglas de negocio y acceso a datos;', 'tenantId como primer parámetro'], size: 11.5, fill: C.fondo });
  s += caja({ x: 718, y: 366, w: 164, h: 62, titulo: 'rules / schema', detalle: ['funciones puras;', 'esquemas Zod'], size: 11.5, fill: C.fondo });
  s += flecha([[208, 397], [238, 397]]) + flecha([[388, 397], [418, 397]]) + flecha([[688, 397], [718, 397]], { doble: true });
  s += flecha([[797, 334], [797, 366]], { dash: '4,3' });
  // Fila 3: transversales
  s += caja({ x: 58, y: 460, w: 190, h: 62, titulo: 'errorHandler · notFound', detalle: ['{ success:false, error:{ code } }', '400 · 401 · 403 · 404 · 409 · 429'], size: 10.5 });
  s += caja({ x: 258, y: 460, w: 180, h: 62, titulo: 'Swagger UI /api/docs', detalle: ['OpenAPI 3.0.3 · 86 operaciones', 'apagada en producción'], size: 10.5 });
  s += caja({ x: 566, y: 460, w: 150, h: 62, titulo: 'Socket.io /chat', detalle: ['asistente de reglas', 'mismo servidor HTTP'], size: 11 });
  s += caja({ x: 726, y: 460, w: 156, h: 62, titulo: 'storage (imágenes)', detalle: ['driver local · bd · memoria', 'servicio: solo la clave'], size: 10.5 });

  // Flechas cliente → API
  s += flecha([[473, 166], [473, 240]], { doble: true, color: C.primario, etiqueta: { x: 463, y: 205, t: ['REST / JSON', 'Authorization: Bearer'], anchor: 'end' } });
  s += flecha([[621, 166], [621, 240]], { doble: true, color: C.primario, dash: '6,3', etiqueta: { x: 631, y: 205, t: ['WebSocket /chat', 'JWT en el handshake'], anchor: 'start' } });
  s += flecha([[105, 140], [105, 240]], { doble: true, dash: '5,4', etiqueta: { x: 115, y: 195, t: ['HTTP /api', ''], anchor: 'start', size: 9.5 } });

  // Prisma y PostgreSQL
  s += caja({ x: 290, y: 592, w: 310, h: 78, titulo: 'Prisma Client 6 (ORM)', detalle: ['consultas, transacciones interactivas', 'y migraciones (prisma migrate)'], size: 12, fill: C.fondo, stroke: C.primario, sw: 2 });
  s += caja({ x: 670, y: 572, w: 240, h: 118, titulo: 'PostgreSQL', detalle: ['8 tablas · IDs UUID', 'timestamptz(3) en UTC', 'pg_advisory_xact_lock', 'contra dobles reservas'], size: 12, fill: C.fondo, stroke: C.primario, sw: 2 });
  s += flecha([[480, 428], [480, 592]], { doble: true, etiqueta: { x: 490, y: 500, t: 'desde service', anchor: 'start' } });
  s += flecha([[804, 522], [804, 572]], { dash: '4,3', etiqueta: { x: 812, y: 552, t: 'driver bd', anchor: 'start', size: 9.5 } });
  s += flecha([[600, 631], [670, 631]], { doble: true, color: C.primario, etiqueta: { x: 635, y: 621, t: 'SQL', size: 11 } });
  s += texto(470, 706, 'Fuente: elaboración propia a partir de backend/src y frontend/src.', { size: 10.5, fill: C.grisClaro, anchor: 'middle', italica: true });

  return svgBase(W, H, s);
}

// --- Figura 2: modelo entidad-relación (8 entidades, tras las mejoras v2) ---------------------------

const ETIQUETA_COLOR = { PK: C.ambar, FK: C.azul, UK: C.violeta, '': C.gris };

const ER_CAB = 42; // alto de la cabecera de una entidad
const ER_PASO = 18; // alto de cada atributo

/** Entidad con cabecera (nombre y tabla) y lista de campos [[marca, nombre, tipo], ...]. Devuelve { svg, h }. */
function entidad({ x, y, w, titulo, tabla, campos }) {
  const alto = ER_CAB + campos.length * ER_PASO + 8;
  let s = rect(x, y, w, alto, { fill: C.fondoAlt, stroke: C.oscuro, sw: 1.8, rx: 6 });
  s += `<path d="M${x},${y + ER_CAB} L${x},${y + 6} Q${x},${y} ${x + 6},${y} L${x + w - 6},${y} Q${x + w},${y} ${x + w},${y + 6} L${x + w},${y + ER_CAB} Z" fill="${C.oscuro}"/>`;
  s += texto(x + w / 2, y + 19, titulo, { size: 15, peso: 'bold', fill: '#FFFFFF', anchor: 'middle' });
  s += texto(x + w / 2, y + 35, tabla, { size: 11, fill: '#BFE3DE', anchor: 'middle', italica: true });
  campos.forEach(([marca, nombre, tipo], i) => {
    const yy = y + ER_CAB + 17 + i * ER_PASO;
    if (marca) s += texto(x + 10, yy, marca, { size: 11, peso: 'bold', fill: ETIQUETA_COLOR[marca] });
    s += texto(x + 38, yy, nombre, { size: 12.5, peso: marca === 'PK' ? 'bold' : 'normal' });
    s += texto(x + w - 10, yy, tipo, { size: 11, fill: C.gris, anchor: 'end' });
  });
  return { svg: s, h: alto };
}

function figuraER() {
  const W = 1120;
  const H = 1040;
  let s = '';
  const w = 300;
  const XA = 20; // columna A: 20–320
  const XB = 410; // columna B: 410–710
  const XC = 800; // columna C: 800–1100

  const especialidad = entidad({
    x: XA, y: 30, w, titulo: 'ClinicaEspecialidad', tabla: 'clinica_especialidades',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId', 'uuid'],
      ['UK', 'etiqueta (con clinicaId)', 'varchar(40)'],
      ['', 'createdAt', 'timestamptz(3)'],
    ],
  });
  const servicio = entidad({
    x: XA, y: 210, w, titulo: 'Servicio', tabla: 'servicios',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId', 'uuid'],
      ['UK', 'nombre (con clinicaId)', 'varchar(80)'],
      ['', 'descripcion?', 'varchar(500)'],
      ['', 'nombreIcono', 'varchar(40)'],
      ['', 'duracionMin', 'int'],
      ['', 'precio?', 'decimal(10,2)'],
      ['', 'etiqueta?', 'varchar(40)'],
      ['', 'activo', 'boolean'],
      ['', 'createdAt · updatedAt', 'timestamptz(3)'],
    ],
  });
  const clinica = entidad({
    x: XB, y: 30, w, titulo: 'Clinica  (tenant)', tabla: 'clinicas',
    campos: [
      ['PK', 'id', 'uuid'],
      ['', 'nombre', 'varchar(120)'],
      ['UK', 'slug', 'varchar(80)'],
      ['', 'direccion', 'varchar(255)'],
      ['', 'telefono?', 'varchar(30)'],
      ['', 'latitud', 'decimal(9,6)'],
      ['', 'longitud', 'decimal(9,6)'],
      ['', 'logoUrl?', 'varchar(500)'],
      ['', 'logoClave?', 'varchar(120)'],
      ['', 'plantilla', 'PlantillaFicha'],
      ['', 'colorPrimario', 'varchar(7)'],
      ['', 'colorSecundario', 'varchar(7)'],
      ['', 'estado', 'EstadoClinica'],
      ['', 'createdAt · updatedAt', 'timestamptz(3)'],
    ],
  });
  const archivo = entidad({
    x: XC, y: 30, w, titulo: 'Archivo', tabla: 'archivos (logos, driver bd)',
    campos: [
      ['PK', 'id', 'uuid'],
      ['UK', 'clave', 'varchar(120)'],
      ['', 'mime', 'varchar(40)'],
      ['', 'tamano', 'int'],
      ['', 'contenido', 'bytea'],
      ['', 'createdAt', 'timestamptz(3)'],
    ],
  });
  const usuario = entidad({
    x: XC, y: 230, w, titulo: 'Usuario', tabla: 'usuarios',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId?', 'uuid'],
      ['', 'nombre', 'varchar(100)'],
      ['UK', 'email', 'varchar(254)'],
      ['', 'password (hash bcrypt)', 'varchar(100)'],
      ['', 'telefono?', 'varchar(30)'],
      ['', 'rol', 'Rol'],
      ['', 'activo', 'boolean'],
      ['', 'createdAt · updatedAt', 'timestamptz(3)'],
    ],
  });
  const cita = entidad({
    x: XB, y: 420, w, titulo: 'Cita', tabla: 'citas',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId', 'uuid'],
      ['FK', 'servicioId', 'uuid'],
      ['FK', 'veterinarioId', 'uuid → Usuario'],
      ['FK', 'mascotaId', 'uuid'],
      ['', 'fechaHora · fechaFin', 'timestamptz(3)'],
      ['', 'modalidad', 'Modalidad'],
      ['', 'estado', 'EstadoCita'],
      ['', 'origen', 'OrigenCita'],
      ['', 'linkReunion?', 'varchar(500)'],
      ['', 'motivo?', 'varchar(500)'],
      ['', 'motivoCancelacion?', 'varchar(500)'],
      ['', 'motivoRechazo?', 'varchar(500)'],
      ['', 'iniciadaEn?', 'timestamptz(3)'],
      ['', 'leidaEn?', 'timestamptz(3)'],
      ['', 'respondidaEn?', 'timestamptz(3)'],
      ['', 'createdAt · updatedAt', 'timestamptz(3)'],
    ],
  });
  const mascota = entidad({
    x: XC, y: 590, w, titulo: 'Mascota', tabla: 'mascotas',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'usuarioId', 'uuid → Usuario'],
      ['', 'nombre', 'varchar(80)'],
      ['', 'especie', 'varchar(40)'],
      ['', 'raza?', 'varchar(80)'],
      ['', 'fechaNacimiento?', 'date'],
      ['', 'createdAt · updatedAt', 'timestamptz(3)'],
    ],
  });
  const historia = entidad({
    x: XB, y: 850, w, titulo: 'HistoriaClinica', tabla: 'historias_clinicas',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'citaId (único)', 'uuid'],
      ['', 'diagnostico', 'text'],
      ['', 'receta?', 'text'],
      ['', 'observaciones?', 'text'],
      ['', 'createdAt · updatedAt', 'timestamptz(3)'],
    ],
  });
  s += especialidad.svg + servicio.svg + clinica.svg + archivo.svg + usuario.svg + cita.svg + mascota.svg + historia.svg;

  const k = { size: 13, peso: 'bold', fill: C.primario };
  const et = { size: 10.5, fill: C.gris, italica: true };
  const pq = { size: 9.5, fill: C.gris, italica: true };
  const L = { fin: false, color: C.primario };

  // Clinica — ClinicaEspecialidad (1 : N, máx. 5 por clínica)
  s += flecha([[XA + w, 85], [XB, 85]], L);
  s += texto(XA + w + 8, 77, 'N', k) + texto(XB - 8, 77, '1', { ...k, anchor: 'end' });
  s += texto((XA + w + XB) / 2, 103, 'clinica_id', { ...et, anchor: 'middle' }) + texto((XA + w + XB) / 2, 116, '(máx. 5)', { ...pq, anchor: 'middle' });
  // Clinica — Archivo (0..1 : 0..1, referencia lógica sin clave foránea)
  s += flecha([[XB + w, 110], [XC, 110]], { ...L, dash: '5,4' });
  s += texto(XB + w + 8, 102, '0..1', k) + texto(XC - 8, 102, '0..1', { ...k, anchor: 'end' });
  s += texto((XB + w + XC) / 2, 128, 'logoClave → clave', { ...et, anchor: 'middle' }) + texto((XB + w + XC) / 2, 141, '(sin clave foránea)', { ...pq, anchor: 'middle' });
  // Clinica — Servicio (1 : N)
  s += flecha([[XA + w, 290], [XB, 290]], L);
  s += texto(XA + w + 8, 282, 'N', k) + texto(XB - 8, 282, '1', { ...k, anchor: 'end' }) + texto((XA + w + XB) / 2, 308, 'clinica_id', { ...et, anchor: 'middle' });
  // Clinica — Usuario (1 : 0..N)
  s += flecha([[XB + w, 290], [XC, 290]], L);
  s += texto(XB + w + 8, 282, '1', k) + texto(XC - 8, 282, '0..N', { ...k, anchor: 'end' });
  s += texto((XB + w + XC) / 2, 308, 'clinica_id', { ...et, anchor: 'middle' });
  s += texto((XB + w + XC) / 2, 321, 'nulo en el super', { ...pq, anchor: 'middle' }) + texto((XB + w + XC) / 2, 333, 'admin y el cliente', { ...pq, anchor: 'middle' });
  // Clinica — Cita (1 : N)
  const xv = XB + 150;
  s += flecha([[xv, 30 + clinica.h], [xv, 420]], L);
  s += texto(xv + 8, 30 + clinica.h + 17, '1', k) + texto(xv + 8, 412, 'N', k) + texto(xv + 8, 380, 'clinica_id', et);
  // Servicio — Cita (1 : N)
  s += flecha([[170, 210 + servicio.h], [170, 500], [XB, 500]], L);
  s += texto(178, 210 + servicio.h + 17, '1', k) + texto(XB - 8, 492, 'N', { ...k, anchor: 'end' }) + texto(290, 492, 'servicio_id', { ...et, anchor: 'middle' });
  // Usuario (veterinario) — Cita (1 : N)
  s += flecha([[890, 230 + usuario.h], [890, 500], [XB + w, 500]], L);
  s += texto(898, 230 + usuario.h + 17, '1', k) + texto(XB + w + 8, 492, 'N', k) + texto(800, 492, 'veterinario_id', { ...et, anchor: 'middle' });
  s += texto(800, 518, '(rol VETERINARIO)', { ...pq, anchor: 'middle' });
  // Usuario (cliente) — Mascota (1 : N)
  s += flecha([[1040, 230 + usuario.h], [1040, 590]], L);
  s += texto(1048, 230 + usuario.h + 17, '1', k) + texto(1048, 582, 'N', k) + texto(1032, 520, 'usuario_id', { ...et, anchor: 'end' }) + texto(1032, 533, '(dueño: rol CLIENTE)', { ...pq, anchor: 'end' });
  // Mascota — Cita (1 : N)
  s += flecha([[XC, 680], [XB + w, 680]], L);
  s += texto(XC - 8, 672, '1', { ...k, anchor: 'end' }) + texto(XB + w + 8, 672, 'N', k) + texto((XC + XB + w) / 2, 698, 'mascota_id', { ...et, anchor: 'middle' });
  // Cita — HistoriaClinica (1 : 0..1)
  s += flecha([[xv, 420 + cita.h], [xv, 850]], L);
  s += texto(xv + 8, 420 + cita.h + 16, '1', k) + texto(xv + 8, 842, '0..1', k) + texto(xv + 14, 828, 'cita_id (único)', et);

  // Leyenda y enumeraciones
  s += rect(XA, 560, 370, 236, { fill: '#FAFCFC', stroke: C.borde, sw: 1.2, rx: 8 });
  s += texto(XA + 16, 586, 'Leyenda', { size: 13.5, peso: 'bold', fill: C.oscuro });
  s += texto(XA + 16, 610, 'PK', { size: 11.5, peso: 'bold', fill: C.ambar }) + texto(XA + 48, 610, 'clave primaria (UUID)', { size: 11.5 });
  s += texto(XA + 16, 629, 'FK', { size: 11.5, peso: 'bold', fill: C.azul }) + texto(XA + 48, 629, 'clave foránea (onDelete: Restrict en todas)', { size: 11.5 });
  s += texto(XA + 16, 648, 'UK', { size: 11.5, peso: 'bold', fill: C.violeta }) + texto(XA + 48, 648, 'restricción de unicidad', { size: 11.5 });
  s += texto(XA + 16, 667, '?', { size: 11.5, peso: 'bold', fill: C.gris }) + texto(XA + 48, 667, 'campo opcional (admite NULL)', { size: 11.5 });
  s += texto(XA + 16, 686, '1 · N · 0..N · 0..1', { size: 11.5, peso: 'bold', fill: C.primario }) + texto(XA + 172, 686, 'cardinalidades de cada relación', { size: 11.5 });
  s += texto(XA + 16, 712, 'Enumeraciones (6)', { size: 12, peso: 'bold', fill: C.oscuro });
  s += texto(XA + 16, 730, 'Rol (4) · EstadoClinica (2) · Modalidad (2)', { size: 11, fill: C.gris });
  s += texto(XA + 16, 747, 'EstadoCita (7, incluye RECHAZADA)', { size: 11, fill: C.gris });
  s += texto(XA + 16, 764, 'OrigenCita (CLIENTE, CLINICA)', { size: 11, fill: C.gris });
  s += texto(XA + 16, 781, 'PlantillaFicha (CLASICA, EDITORIAL, MOSAICO)', { size: 11, fill: C.gris });

  return svgBase(W, H, s);
}


// --- Figura 3: modelo de la tienda, la adopción, los favoritos, los horarios y las recomendaciones (9 entidades más) ---

function figuraER2() {
  const W = 1120;
  const H = 990;
  const w = 330;
  const X1 = 20;
  const X2 = 395;
  const X3 = 770;
  let s = '';

  const producto = entidad({
    x: X1, y: 30, w, titulo: 'Producto', tabla: 'productos',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId → Clinica', 'uuid'],
      ['UK', 'nombre (con clinicaId)', 'varchar(100)'],
      ['', 'precio ≥ 0 · stock ≥ 0', 'decimal(10,2) · int'],
      ['', 'categoria', 'CategoriaProducto'],
      ['', 'imagenClave?', 'varchar(120)'],
      ['', 'activo', 'boolean'],
    ],
  });
  const pedido = entidad({
    x: X2, y: 30, w, titulo: 'Pedido', tabla: 'pedidos',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId → Clinica', 'uuid'],
      ['FK', 'clienteId → Usuario', 'uuid'],
      ['', 'estado', 'EstadoPedido'],
      ['', 'total (lo calcula el servidor)', 'decimal(10,2)'],
      ['', 'metodoPago? · notaCliente?', 'enum · varchar'],
      ['', 'motivoRechazo? · motivoCancelacion?', 'varchar(500)'],
      ['', 'leidoEn? · respondidoEn?', 'timestamptz(3)'],
    ],
  });
  const item = entidad({
    x: X3, y: 30, w, titulo: 'PedidoItem', tabla: 'pedido_items',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'pedidoId → Pedido', 'uuid'],
      ['FK', 'productoId → Producto', 'uuid'],
      ['', 'nombreProducto (copia)', 'varchar(100)'],
      ['', 'cantidad > 0', 'int'],
      ['', 'precioUnitario ≥ 0 (copia)', 'decimal(10,2)'],
    ],
  });
  const mascota = entidad({
    x: X1, y: 330, w, titulo: 'MascotaAdopcion', tabla: 'mascotas_adopcion',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId → Clinica', 'uuid'],
      ['', 'nombre · especie · raza?', 'varchar'],
      ['', 'sexo · tamano', 'enum'],
      ['', 'edadMeses (0 a 360)', 'int'],
      ['', 'vacunado · esterilizado', 'boolean'],
      ['', 'estado', 'EstadoAdopcion'],
      ['', 'adoptadaEn?', 'timestamptz(3)'],
    ],
  });
  const foto = entidad({
    x: X2, y: 330, w, titulo: 'FotoAdopcion', tabla: 'fotos_adopcion',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'mascotaAdopcionId', 'uuid'],
      ['', 'clave (archivo)', 'varchar(120)'],
      ['', 'orden (0 = portada, máx. 4)', 'int'],
    ],
  });
  const solicitud = entidad({
    x: X3, y: 330, w, titulo: 'SolicitudAdopcion', tabla: 'solicitudes_adopcion',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'mascotaAdopcionId', 'uuid'],
      ['FK', 'clienteId → Usuario', 'uuid'],
      ['', 'mensaje · telefonoContacto?', 'varchar'],
      ['', 'estado', 'EstadoSolicitudAdopcion'],
      ['', 'motivoRechazo?', 'varchar(500)'],
      ['', 'leidaEn? · respondidaEn?', 'timestamptz(3)'],
    ],
  });
  const favorito = entidad({
    x: X2, y: 560, w, titulo: 'FavoritoClinica', tabla: 'favoritos_clinicas',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clienteId → Usuario', 'uuid'],
      ['FK', 'clinicaId → Clinica', 'uuid'],
      ['UK', '(clienteId, clinicaId)', ''],
    ],
  });
  const horario = entidad({
    x: X2, y: 770, w, titulo: 'HorarioVeterinario', tabla: 'horarios_veterinario',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId → Clinica', 'uuid'],
      ['FK', 'veterinarioId → Usuario', 'uuid'],
      ['', 'diaSemana? (0 a 6) · fecha?', 'int · date'],
      ['', 'libre', 'boolean'],
      ['', 'inicioMin? < finMin? (0 a 1440)', 'int'],
    ],
  });
  const recomendacion = entidad({
    x: X3, y: 770, w, titulo: 'Recomendacion', tabla: 'recomendaciones',
    campos: [
      ['PK', 'id', 'uuid'],
      ['FK', 'clinicaId → Clinica', 'uuid'],
      ['FK', 'autorId → Usuario', 'uuid'],
      ['', 'especie (catálogo de especies)', 'varchar(40)'],
      ['', 'categoria', 'CategoriaRecomendacion'],
      ['', 'titulo · contenido (texto plano)', 'varchar(100) · (2000)'],
      ['', 'activa', 'boolean'],
    ],
  });
  s += producto.svg + pedido.svg + item.svg + mascota.svg + foto.svg + solicitud.svg + favorito.svg + horario.svg + recomendacion.svg;

  const k = { size: 13, peso: 'bold', fill: C.primario };
  const et = { size: 10.5, fill: C.gris, italica: true };
  const L = { fin: false, color: C.primario };

  // Pedido — PedidoItem (1 : N) y Producto — PedidoItem (1 : N, el producto no se borra si tiene pedidos)
  s += flecha([[X2 + w, 110], [X3, 110]], L);
  s += texto(X2 + w + 5, 102, '1', { ...k, size: 11 }) + texto(X3 - 6, 102, 'N', { ...k, size: 11, anchor: 'end' });
  s += flecha([[X1 + w / 2, 30 + producto.h], [X1 + w / 2, 300], [X3 + w / 2, 300], [X3 + w / 2, 30 + item.h]], { ...L, dash: '5,4' });
  s += texto(X1 + w / 2 + 8, 30 + producto.h + 17, '1', k) + texto(X3 + w / 2 + 8, 30 + item.h + 17, 'N', k) + texto(X2 + w / 2, 292, 'producto_id (Restrict: se desactiva, no se borra)', { ...et, anchor: 'middle' });
  // MascotaAdopcion — FotoAdopcion (1 : 0..4) y MascotaAdopcion — SolicitudAdopcion (1 : N)
  s += flecha([[X1 + w, 420], [X2, 420]], L);
  s += texto(X1 + w + 5, 412, '1', { ...k, size: 11 }) + texto(X2 - 6, 412, '0..4', { ...k, size: 11, anchor: 'end' });
  s += flecha([[X1 + w / 2, 330 + mascota.h], [X1 + w / 2, 545], [X3 + w / 2, 545], [X3 + w / 2, 330 + solicitud.h]], L);
  s += texto(X1 + w / 2 + 8, 330 + mascota.h + 16, '1', k) + texto(X3 + w / 2 + 8, 330 + solicitud.h + 16, 'N', k) + texto(X3 - 70, 538, 'mascota_adopcion_id', { ...et, anchor: 'middle' });

  // Leyenda
  s += rect(X1, 570, 330, 150, { fill: '#FAFCFC', stroke: C.borde, sw: 1.2, rx: 8 });
  s += texto(X1 + 14, 594, 'Clinica y Usuario son las del núcleo (figura 2)', { size: 12, peso: 'bold', fill: C.oscuro });
  s += texto(X1 + 14, 614, 'Todas las claves foráneas son onDelete: Restrict.', { size: 11, fill: C.gris });
  s += texto(X1 + 14, 632, 'Los CHECK (stock, precios, cantidad y edad) viven', { size: 11, fill: C.gris });
  s += texto(X1 + 14, 648, 'solo en el SQL de la migración.', { size: 11, fill: C.gris });
  s += texto(X1 + 14, 670, 'Enumeraciones (7): CategoriaProducto (5) · EstadoPedido (6)', { size: 10.5, fill: C.gris });
  s += texto(X1 + 14, 686, 'MetodoPagoPedido (3) · EstadoAdopcion (3) · SexoAdopcion (2)', { size: 10.5, fill: C.gris });
  s += texto(X1 + 14, 702, 'TamanoAdopcion (3) · EstadoSolicitudAdopcion (4)', { size: 10.5, fill: C.gris });

  // Horarios y recomendaciones: sin flechas entre sí; ambas cuelgan de Clinica y Usuario (núcleo).
  s += rect(X1, 790, 330, 150, { fill: '#FAFCFC', stroke: C.borde, sw: 1.2, rx: 8 });
  s += texto(X1 + 14, 814, 'Horarios y recomendaciones (figura 3, fila inferior)', { size: 12, peso: 'bold', fill: C.oscuro });
  s += texto(X1 + 14, 834, 'Ambas tablas cuelgan de Clinica y de Usuario (veterinario', { size: 11, fill: C.gris });
  s += texto(X1 + 14, 850, 'o autor) con onDelete: Restrict. Enumeración (1):', { size: 11, fill: C.gris });
  s += texto(X1 + 14, 866, 'CategoriaRecomendacion (4). CHECK solo en el SQL:', { size: 11, fill: C.gris });
  s += texto(X1 + 14, 882, 'día XOR fecha, libre sin horas y bloque inicio < fin;', { size: 11, fill: C.gris });
  s += texto(X1 + 14, 898, 'título y contenido no vacíos.', { size: 11, fill: C.gris });

  return svgBase(W, H, s);
}

// --- Figura 4: despliegue ---------------------------------------------------------------------------

function figuraDespliegue() {
  const W = 980;
  const H = 780;
  let s = '';

  // Navegador
  s += caja({ x: 20, y: 120, w: 150, h: 90, titulo: 'Navegador', detalle: ['SPA React', 'HTTP + WebSocket'], fill: C.externo, stroke: C.externoBorde });

  // Opción A: Docker Compose
  s += contenedor({ x: 220, y: 20, w: 740, h: 330, rotulo: 'Opción A — docker compose (un solo host; solo «web» publica puerto)' });
  s += caja({ x: 240, y: 70, w: 210, h: 140, titulo: 'web', detalle: ['nginx:stable-alpine', 'sirve la SPA compilada', '(VITE_API_URL=/api)', 'proxy /api/ y /socket.io/', 'publica 8080:80'], fill: C.fondo, stroke: C.primario, sw: 2 });
  s += caja({ x: 500, y: 70, w: 210, h: 140, titulo: 'api', detalle: ['Node 22 + Prisma', 'prisma migrate deploy', 'al arrancar; usuario node', 'HEALTHCHECK /api/health', 'puerto 3000 (interno)'], fill: C.fondo, stroke: C.primario, sw: 2 });
  s += caja({ x: 750, y: 70, w: 190, h: 140, titulo: 'db', detalle: ['postgres:16-alpine', 'volumen pgdata', 'sin puerto publicado', 'healthcheck pg_isready'], fill: C.fondo, stroke: C.primario, sw: 2 });
  s += caja({ x: 750, y: 250, w: 190, h: 70, titulo: 'seed (perfil «seed»)', detalle: ['ejecución puntual', 'solo datos de demo'], size: 11.5, dash: '5,4' });
  s += flecha([[170, 165], [240, 165]], { doble: true, color: C.primario, etiqueta: { x: 205, y: 152, t: ':8080', size: 10.5 } });
  s += flecha([[450, 140], [500, 140]], { doble: true, color: C.primario, etiqueta: { x: 475, y: 128, t: 'proxy', size: 10 } });
  s += flecha([[710, 140], [750, 140]], { doble: true, color: C.primario, etiqueta: { x: 730, y: 128, t: 'SQL', size: 10 } });
  s += flecha([[845, 250], [845, 210]], { dash: '4,3' });
  s += texto(345, 236, 'Mismo origen: sin CORS entre la SPA y la API', { size: 11, fill: C.primario, anchor: 'middle', italica: true });
  s += texto(345, 252, 'WebSocket: cabeceras Upgrade y Connection', { size: 11, fill: C.primario, anchor: 'middle', italica: true });
  s += texto(605, 252, 'red interna de compose (api y db no expuestos)', { size: 11, fill: C.gris, anchor: 'middle', italica: true });

  // Opción B: Render
  s += contenedor({ x: 220, y: 390, w: 740, h: 300, rotulo: 'Opción B — Render (sin Docker; dominios distintos)', stroke: C.azul });
  s += caja({ x: 240, y: 440, w: 210, h: 130, titulo: 'vetsaas-web', detalle: ['sitio estático (dist)', 'rewrite /* → /index.html', 'VITE_API_URL=<URL de la API>/api'], fill: C.fondo, stroke: C.azul, sw: 2 });
  s += caja({ x: 500, y: 440, w: 210, h: 130, titulo: 'vetsaas-api', detalle: ['servicio web Node 22', 'npm run start:prod', '(migrate deploy + server)', 'healthCheckPath /api/health'], fill: C.fondo, stroke: C.azul, sw: 2 });
  s += caja({ x: 750, y: 440, w: 190, h: 130, titulo: 'vetsaas-db', detalle: ['PostgreSQL 16', 'plan gratuito', 'DATABASE_URL por', 'fromDatabase'], fill: C.fondo, stroke: C.azul, sw: 2 });
  s += flecha([[710, 505], [750, 505]], { doble: true, color: C.primario, etiqueta: { x: 730, y: 493, t: 'SQL', size: 10 } });
  s += flecha([[450, 520], [500, 520]], { doble: true, dash: '5,4', etiqueta: { x: 475, y: 510, t: 'HTTPS', size: 10 } });
  s += texto(470, 604, 'CORS_ORIGIN de la API = URL exacta del sitio estático (sin barra final).', { size: 11, fill: C.azul, anchor: 'middle', italica: true });
  s += texto(470, 622, 'El socket de /chat también necesita ese origen; si falla, el widget usa el respaldo REST.', { size: 11, fill: C.azul, anchor: 'middle', italica: true });
  s += texto(470, 648, 'Plan gratuito: la API se duerme a los ~15 min de inactividad y el arranque en frío tarda ~50 s.', { size: 11, fill: C.gris, anchor: 'middle', italica: true });
  s += flecha([[95, 210], [95, 440], [240, 440]], { doble: true, dash: '5,4', color: C.azul });

  s += texto(490, 730, 'Configuración preparada (Dockerfiles, docker-compose.yml y render.yaml); NO ejecutada ni construida por el equipo de desarrollo.', { size: 11.5, fill: C.rojo, anchor: 'middle', peso: 'bold' });
  s += texto(490, 750, 'Fuente: docs/PLAN_DESPLIEGUE_INFORME.md (diseño decidido).', { size: 10.5, fill: C.grisClaro, anchor: 'middle', italica: true });
  return svgBase(W, H, s);
}

// --- Generación -------------------------------------------------------------------------------------

const FIGURAS = {
  arquitectura: figuraArquitectura,
  er: figuraER,
  er2: figuraER2,
  despliegue: figuraDespliegue,
};

const rutaSvg = (clave) => path.join(CARPETA, `${clave}.svg`);
const rutaPng = (clave) => path.join(CARPETA, `${clave}.png`);

/** Escribe los .svg y los .png (2x) de las cuatro figuras y devuelve las rutas de los .png. */
function generarFiguras() {
  fs.mkdirSync(CARPETA, { recursive: true });
  const salida = {};
  for (const [clave, fn] of Object.entries(FIGURAS)) {
    const svg = fn();
    fs.writeFileSync(rutaSvg(clave), svg, 'utf8');
    const resvg = new Resvg(svg, {
      fitTo: { mode: 'zoom', value: 2 },
      background: '#FFFFFF',
      font: { loadSystemFonts: true, defaultFontFamily: 'Calibri' },
    });
    fs.writeFileSync(rutaPng(clave), resvg.render().asPng());
    salida[clave] = rutaPng(clave);
  }
  return salida;
}

module.exports = { figuraArquitectura, figuraER, figuraER2, figuraDespliegue, generarFiguras, rutaPng, rutaSvg };

if (require.main === module) {
  const r = generarFiguras();
  console.log('Figuras generadas:');
  Object.values(r).forEach((p) => console.log(' -', p));
}
