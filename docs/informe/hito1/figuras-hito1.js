'use strict';

/**
 * figuras-hito1.js — diagramas del documento del Hito 1: SVG escritos por código → PNG con @resvg/resvg-js.
 *
 * Los tres diagramas entidad-relación se dibujan a partir de backend/prisma/schema.prisma (esquema.js): los
 * atributos, tipos, claves (PK/FK) y cardinalidades son los reales, de modo que el diagrama y las tablas de
 * atributos del documento no pueden diferir. Solo la posición de las cajas se define a mano.
 *
 * Salida en docs/informe/hito1/figuras/: er-nucleo, er-tienda, er-adopcion, arquitectura (.svg y .png).
 * `node hito1/figuras-hito1.js` las regenera.
 */

const fs = require('fs');
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');
const { parsear } = require('./esquema');

const CARPETA = path.join(__dirname, 'figuras');
const FUENTE = "Calibri, 'Segoe UI', Arial, sans-serif";

const C = {
  texto: '#1F2937',
  gris: '#4B5563',
  grisClaro: '#9CA3AF',
  linea: '#475569',
  nucleo: '#0F766E',
  tienda: '#B45309',
  adopcion: '#6D28D9',
  ref: '#6B7280',
  pk: '#B91C1C',
  fk: '#1D4ED8',
  fondo: '#FFFFFF',
  fila: '#F8FAFC',
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const txt = (x, y, s, { size = 11, peso = 'normal', fill = C.texto, anchor = 'start', italica = false } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${peso}" fill="${fill}" text-anchor="${anchor}"${italica ? ' font-style="italic"' : ''}>${esc(s)}</text>`;

const svgBase = (w, h, cuerpo) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FUENTE}">` +
  `<rect width="${w}" height="${h}" fill="#FFFFFF"/>${cuerpo}</svg>`;

// --- Cajas de entidad ---------------------------------------------------------------------------------

const RH = 14.5; // alto de cada fila de atributos
const CAB = 26; // alto de la cabecera
const OCULTOS = new Set(['createdAt', 'updatedAt']); // no se muestran (ver nota del documento)

function columnasVisibles(modelo) {
  return modelo.columnas.filter((c) => !OCULTOS.has(c.nombre));
}

/** Caja de una entidad. `soloPk` dibuja solo la clave primaria (cajas de referencia a otra figura). */
function crearCaja(modelo, { x, y, w = 250, color, referencia = null }) {
  const filas = referencia ? columnasVisibles(modelo).filter((c) => c.pk) : columnasVisibles(modelo);
  const h = CAB + filas.length * RH + 6 + (referencia ? 16 : 0);
  return { modelo, x, y, w, h, color: referencia ? C.ref : color, filas, referencia };
}

function dibujarCaja(b) {
  const dash = b.referencia ? ' stroke-dasharray="5 3"' : '';
  let s = `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="6" fill="${C.fondo}" stroke="${b.color}" stroke-width="1.6"${dash}/>`;
  s += `<path d="M${b.x},${b.y + CAB} L${b.x},${b.y + 6} Q${b.x},${b.y} ${b.x + 6},${b.y} L${b.x + b.w - 6},${b.y} Q${b.x + b.w},${b.y} ${b.x + b.w},${b.y + 6} L${b.x + b.w},${b.y + CAB} Z" fill="${b.color}"/>`;
  s += txt(b.x + 8, b.y + 17.5, b.modelo.nombre, { size: 12.5, peso: 'bold', fill: '#FFFFFF' });
  s += txt(b.x + b.w - 8, b.y + 17.5, b.modelo.tabla, { size: 9.5, fill: '#E5E7EB', anchor: 'end', italica: true });
  b.filas.forEach((c, i) => {
    const yy = b.y + CAB + 3 + i * RH;
    if (i % 2 === 1) s += `<rect x="${b.x + 1}" y="${yy}" width="${b.w - 2}" height="${RH}" fill="${C.fila}"/>`;
    const etiqueta = c.pk ? 'PK' : c.fk ? 'FK' : '';
    if (etiqueta) s += txt(b.x + 7, yy + 10.8, etiqueta, { size: 9, peso: 'bold', fill: c.pk ? C.pk : C.fk });
    s += txt(b.x + 29, yy + 10.8, c.columna, { size: 10.5, peso: c.pk ? 'bold' : 'normal' });
    s += txt(b.x + b.w - 7, yy + 10.8, c.tipo, { size: 9.5, fill: C.gris, anchor: 'end' });
  });
  if (b.referencia) s += txt(b.x + b.w / 2, b.y + b.h - 5, `atributos completos en la ${b.referencia}`, { size: 9.5, fill: C.gris, anchor: 'middle', italica: true });
  return s;
}

// --- Conectores ---------------------------------------------------------------------------------------

const anc = (b, lado, off = 0) =>
  ({ izq: { x: b.x, y: b.y + off }, der: { x: b.x + b.w, y: b.y + off }, arr: { x: b.x + off, y: b.y }, aba: { x: b.x + off, y: b.y + b.h } })[lado];

const NORMAL = { izq: [-1, 0], der: [1, 0], arr: [0, -1], aba: [0, 1] };

function etiquetaExtremo(p, lado, texto) {
  const [nx, ny] = NORMAL[lado];
  let x = p.x + nx * 7;
  let y = p.y + ny * 7;
  let anchor = 'middle';
  if (lado === 'izq') { anchor = 'end'; y -= 3; }
  else if (lado === 'der') { anchor = 'start'; y -= 3; }
  else if (lado === 'arr') { x += 8; y -= 1; anchor = 'start'; }
  else { x += 8; y += 10; anchor = 'start'; }
  return txt(x, y, texto, { size: 11, peso: 'bold', fill: C.linea, anchor });
}

/**
 * Relación entre dos cajas. `rel` viene del esquema ({opcional, unica}). Cardinalidad: lado del padre «1»
 * (o «0..1» si la clave foránea admite nulo) y lado del hijo «N» (o «0..1» si la clave es única).
 */
function conector({ hijo, ladoH, offH = 0, padre, ladoP, offP = 0, via = [], rel, punteada = false, etiquetaLogica = null }) {
  const a = anc(hijo, ladoH, offH);
  const b = anc(padre, ladoP, offP);
  const pts = [a, ...via.map(([x, y]) => ({ x, y })), b];
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
  let s = `<path d="${d}" fill="none" stroke="${C.linea}" stroke-width="1.4"${punteada ? ' stroke-dasharray="5 4"' : ''}/>`;
  if (rel) {
    s += etiquetaExtremo(a, ladoH, rel.unica ? '0..1' : 'N');
    s += etiquetaExtremo(b, ladoP, rel.opcional ? '0..1' : '1');
  }
  if (etiquetaLogica) {
    const m = pts[Math.floor(pts.length / 2) - (pts.length % 2 === 0 ? 1 : 0)];
    const n = pts[Math.floor(pts.length / 2)];
    s += txt((m.x + n.x) / 2 + 6, (m.y + n.y) / 2 + 3, etiquetaLogica, { size: 9.5, fill: C.gris, italica: true });
  }
  return s;
}

function leyenda(x, y, color) {
  return (
    `<rect x="${x}" y="${y}" width="250" height="62" rx="5" fill="#FFFFFF" stroke="${C.grisClaro}" stroke-width="1"/>` +
    txt(x + 8, y + 15, 'Leyenda', { size: 10.5, peso: 'bold' }) +
    txt(x + 8, y + 29, 'PK clave primaria · FK clave foránea', { size: 10 }) +
    txt(x + 8, y + 43, '1 / N / 0..1: cardinalidad (padre / hijo)', { size: 10 }) +
    txt(x + 8, y + 57, 'Línea punteada: referencia por clave, sin FK', { size: 10 }) +
    `<rect x="${x + 224}" y="${y + 6}" width="18" height="10" rx="2" fill="${color}"/>`
  );
}

// --- Figuras entidad-relación -------------------------------------------------------------------------

function figuras() {
  const esq = parsear();
  const M = Object.fromEntries(esq.modelos.map((m) => [m.nombre, m]));
  const rel = (hijo, padre, campo) => {
    const r = esq.relaciones.find((x) => x.hijo === hijo && x.padre === padre && (!campo || x.campoFk === campo));
    if (!r) throw new Error(`figuras-hito1: no existe la relación ${hijo}>${padre} en el esquema`);
    return r;
  };
  const salida = {};

  // Figura 1 — núcleo y reservas (8 entidades)
  {
    const Wc = 250;
    const clinicaEsp = crearCaja(M.ClinicaEspecialidad, { x: 20, y: 20, w: Wc, color: C.nucleo });
    const clinica = crearCaja(M.Clinica, { x: 20, y: 140, w: Wc, color: C.nucleo });
    const archivo = crearCaja(M.Archivo, { x: 20, y: clinica.y + 0, w: Wc, color: C.nucleo });
    archivo.y = clinica.y + clinica.h + 50;
    const servicio = crearCaja(M.Servicio, { x: 365, y: 20, w: Wc, color: C.nucleo });
    const cita = crearCaja(M.Cita, { x: 365, y: servicio.y + servicio.h + 60, w: Wc, color: C.nucleo });
    const historia = crearCaja(M.HistoriaClinica, { x: 365, y: cita.y + cita.h + 40, w: Wc, color: C.nucleo });
    const usuario = crearCaja(M.Usuario, { x: 710, y: 110, w: Wc, color: C.nucleo });
    const mascota = crearCaja(M.Mascota, { x: 710, y: usuario.y + usuario.h + 50, w: Wc, color: C.nucleo });
    const cajas = [clinicaEsp, clinica, archivo, servicio, cita, historia, usuario, mascota];
    const canalY = (servicio.y + servicio.h + cita.y) / 2; // pasillo entre Servicio y Cita
    const cuerpo =
      [
        conector({ hijo: clinicaEsp, ladoH: 'aba', offH: 60, padre: clinica, ladoP: 'arr', offP: 60, rel: rel('ClinicaEspecialidad', 'Clinica') }),
        conector({ hijo: servicio, ladoH: 'izq', offH: 60, padre: clinica, ladoP: 'der', offP: 50, via: [[318, 80], [318, clinica.y + 50]], rel: rel('Servicio', 'Clinica') }),
        conector({ hijo: cita, ladoH: 'izq', offH: 60, padre: clinica, ladoP: 'der', offP: 180, via: [[318, cita.y + 60], [318, clinica.y + 180]], rel: rel('Cita', 'Clinica') }),
        conector({ hijo: usuario, ladoH: 'izq', offH: 40, padre: clinica, ladoP: 'der', offP: 120, via: [[675, usuario.y + 40], [675, canalY], [318, canalY], [318, clinica.y + 120]], rel: rel('Usuario', 'Clinica') }),
        conector({ hijo: cita, ladoH: 'arr', offH: 60, padre: servicio, ladoP: 'aba', offP: 60, rel: rel('Cita', 'Servicio') }),
        conector({ hijo: cita, ladoH: 'der', offH: 40, padre: usuario, ladoP: 'izq', offP: 110, via: [[670, cita.y + 40], [670, usuario.y + 110]], rel: rel('Cita', 'Usuario', 'veterinario_id') }),
        conector({ hijo: cita, ladoH: 'der', offH: 100, padre: mascota, ladoP: 'izq', offP: 70, via: [[660, cita.y + 100], [660, mascota.y + 70]], rel: rel('Cita', 'Mascota') }),
        conector({ hijo: mascota, ladoH: 'arr', offH: 100, padre: usuario, ladoP: 'aba', offP: 100, rel: rel('Mascota', 'Usuario') }),
        conector({ hijo: historia, ladoH: 'arr', offH: 60, padre: cita, ladoP: 'aba', offP: 60, rel: rel('HistoriaClinica', 'Cita') }),
        conector({ hijo: clinica, ladoH: 'aba', offH: 125, padre: archivo, ladoP: 'arr', offP: 125, punteada: true, etiquetaLogica: 'logo_clave → clave' }),
      ].join('') +
      cajas.map(dibujarCaja).join('') +
      leyenda(710, mascota.y + mascota.h + 30, C.nucleo);
    const alto = Math.max(historia.y + historia.h, archivo.y + archivo.h, mascota.y + mascota.h + 30 + 62) + 25;
    salida['er-nucleo'] = svgBase(980, Math.round(alto), cuerpo);
  }

  // Figura 2 — tienda
  {
    const archivo = crearCaja(M.Archivo, { x: 20, y: 20, w: 250, color: C.nucleo, referencia: 'Figura 1' });
    const clinica = crearCaja(M.Clinica, { x: 330, y: 20, w: 250, color: C.nucleo, referencia: 'Figura 1' });
    const usuario = crearCaja(M.Usuario, { x: 640, y: 20, w: 250, color: C.nucleo, referencia: 'Figura 1' });
    const producto = crearCaja(M.Producto, { x: 20, y: 150, w: 250, color: C.tienda });
    const pedido = crearCaja(M.Pedido, { x: 640, y: 150, w: 250, color: C.tienda });
    const item = crearCaja(M.PedidoItem, { x: 330, y: 150 + Math.max(producto.h, pedido.h) + 60, w: 250, color: C.tienda });
    const cuerpo =
      [
        conector({ hijo: producto, ladoH: 'arr', offH: 125, padre: archivo, ladoP: 'aba', offP: 125, punteada: true, etiquetaLogica: 'imagen_clave → clave' }),
        conector({ hijo: producto, ladoH: 'der', offH: 40, padre: clinica, ladoP: 'izq', offP: 30, via: [[300, producto.y + 40], [300, clinica.y + 30]], rel: rel('Producto', 'Clinica') }),
        conector({ hijo: pedido, ladoH: 'izq', offH: 40, padre: clinica, ladoP: 'aba', offP: 125, via: [[455, pedido.y + 40]], rel: rel('Pedido', 'Clinica') }),
        conector({ hijo: pedido, ladoH: 'arr', offH: 125, padre: usuario, ladoP: 'aba', offP: 125, rel: rel('Pedido', 'Usuario') }),
        conector({ hijo: item, ladoH: 'der', offH: 40, padre: pedido, ladoP: 'aba', offP: 125, via: [[765, item.y + 40]], rel: rel('PedidoItem', 'Pedido') }),
        conector({ hijo: item, ladoH: 'izq', offH: 40, padre: producto, ladoP: 'aba', offP: 125, via: [[145, item.y + 40]], rel: rel('PedidoItem', 'Producto') }),
      ].join('') +
      [archivo, clinica, usuario, producto, pedido, item].map(dibujarCaja).join('') +
      leyenda(330, 235, C.tienda);
    const alto = item.y + item.h + 25;
    salida['er-tienda'] = svgBase(910, Math.round(alto), cuerpo);
  }

  // Figura 3 — adopción y favoritos
  {
    const clinica = crearCaja(M.Clinica, { x: 20, y: 20, w: 250, color: C.nucleo, referencia: 'Figura 1' });
    const mascota = crearCaja(M.MascotaAdopcion, { x: 330, y: 20, w: 250, color: C.adopcion });
    const foto = crearCaja(M.FotoAdopcion, { x: 640, y: 20, w: 250, color: C.adopcion });
    const archivo = crearCaja(M.Archivo, { x: 640, y: 160, w: 250, color: C.nucleo, referencia: 'Figura 1' });
    const fav = crearCaja(M.FavoritoClinica, { x: 20, y: clinica.y + clinica.h + 60, w: 250, color: C.adopcion });
    const solicitud = crearCaja(M.SolicitudAdopcion, { x: 330, y: mascota.y + mascota.h + 60, w: 250, color: C.adopcion });
    const usuario = crearCaja(M.Usuario, { x: 20, y: Math.max(fav.y + fav.h + 70, solicitud.y), w: 250, color: C.nucleo, referencia: 'Figura 1' });
    const cuerpo =
      [
        conector({ hijo: mascota, ladoH: 'izq', offH: 40, padre: clinica, ladoP: 'der', offP: 40, rel: rel('MascotaAdopcion', 'Clinica') }),
        conector({ hijo: foto, ladoH: 'izq', offH: 40, padre: mascota, ladoP: 'der', offP: 40, rel: rel('FotoAdopcion', 'MascotaAdopcion') }),
        conector({ hijo: foto, ladoH: 'aba', offH: 125, padre: archivo, ladoP: 'arr', offP: 125, punteada: true, etiquetaLogica: 'clave → clave' }),
        conector({ hijo: solicitud, ladoH: 'arr', offH: 125, padre: mascota, ladoP: 'aba', offP: 125, rel: rel('SolicitudAdopcion', 'MascotaAdopcion') }),
        conector({ hijo: solicitud, ladoH: 'izq', offH: 40, padre: usuario, ladoP: 'der', offP: 24, via: [[300, solicitud.y + 40], [300, usuario.y + 24]], rel: rel('SolicitudAdopcion', 'Usuario') }),
        conector({ hijo: fav, ladoH: 'arr', offH: 100, padre: clinica, ladoP: 'aba', offP: 100, rel: rel('FavoritoClinica', 'Clinica') }),
        conector({ hijo: fav, ladoH: 'aba', offH: 100, padre: usuario, ladoP: 'arr', offP: 100, rel: rel('FavoritoClinica', 'Usuario') }),
      ].join('') +
      [clinica, mascota, foto, archivo, fav, solicitud, usuario].map(dibujarCaja).join('') +
      leyenda(640, solicitud.y, C.adopcion);
    const alto = Math.max(usuario.y + usuario.h, solicitud.y + solicitud.h) + 25;
    salida['er-adopcion'] = svgBase(910, Math.round(alto), cuerpo);
  }

  return salida;
}

// --- Arquitectura -------------------------------------------------------------------------------------

function figuraArquitectura() {
  const W = 720;
  const base = path.join(__dirname, '..', '..', '..', 'backend', 'src', 'modules');
  const modulos = fs.readdirSync(base).filter((n) => fs.statSync(path.join(base, n)).isDirectory()).sort();
  const nTablas = parsear().modelos.length;
  const nMigraciones = fs.readdirSync(path.join(__dirname, '..', '..', '..', 'backend', 'prisma', 'migrations')).filter((n) => /^[0-9]/.test(n)).length;
  const previstos = ['favoritos'].filter((n) => !modulos.includes(n)); // módulos de las mejoras aún sin crear

  const caja = (x, y, w, h, { titulo, lineas = [], color = C.nucleo, fill = '#FFFFFF', dash = false, tituloFill = color }) => {
    let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="8" fill="${fill}" stroke="${color}" stroke-width="1.8"${dash ? ' stroke-dasharray="6 4"' : ''}/>`;
    s += txt(x + w / 2, y + 19, titulo, { size: 13, peso: 'bold', fill: tituloFill, anchor: 'middle' });
    lineas.forEach((l, i) => (s += txt(x + w / 2, y + 38 + i * 15, l, { size: 11, fill: C.texto, anchor: 'middle' })));
    return s;
  };
  const flecha = (x1, y1, x2, y2, etiqueta, { doble = true } = {}) => {
    const ang = Math.atan2(y2 - y1, x2 - x1);
    const punta = (x, y, a) => `<path d="M${x},${y} L${x - 9 * Math.cos(a - 0.4)},${y - 9 * Math.sin(a - 0.4)} L${x - 9 * Math.cos(a + 0.4)},${y - 9 * Math.sin(a + 0.4)} Z" fill="${C.linea}"/>`;
    let s = `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${C.linea}" stroke-width="1.8"/>` + punta(x2, y2, ang);
    if (doble) s += punta(x1, y1, ang + Math.PI);
    if (etiqueta) s += Math.abs(y2 - y1) < 2 ? txt((x1 + x2) / 2, y1 - 8, etiqueta, { size: 10.5, fill: C.gris, italica: true, anchor: 'middle' }) : txt((x1 + x2) / 2 + 8, (y1 + y2) / 2 + 4, etiqueta, { size: 10.5, fill: C.gris, italica: true });
    return s;
  };

  let s = '';
  // 1. Navegador (React)
  s += caja(40, 15, 640, 92, {
    titulo: '1. Navegador del usuario — React 18 + Vite + Tailwind',
    lineas: ['Páginas · Componentes · Contextos (sesión, carrito, bandejas) · Plantillas de ficha (3)', 'Servicios (Axios): las páginas nunca llaman a la API directamente', 'Roles: cliente · veterinario · administrador de clínica · super administrador'],
    color: C.tienda,
  });
  s += flecha(360, 107, 360, 143, 'HTTP · JSON · JWT');
  // 2. nginx
  s += caja(140, 143, 440, 34, { titulo: '2. nginx (Docker): sirve la aplicación y reenvía /api y /socket.io', lineas: [], color: C.ref });
  s += flecha(360, 177, 360, 213, 'HTTP · JSON');
  // 3. API
  const filasMod = Math.ceil((modulos.length + previstos.length) / 5);
  const yApi = 213;
  s += `<rect x="40" y="${yApi}" width="640" height="${100 + filasMod * 24}" rx="10" fill="#F0FDFA" stroke="${C.nucleo}" stroke-width="2"/>`;
  s += txt(360, 235, '3. API REST — Node.js 22 + Express 4', { size: 14, peso: 'bold', fill: C.nucleo, anchor: 'middle' });
  s += txt(360, 253, 'Middlewares: helmet · CORS · límite de intentos · authenticate · authorize · tenantScope · validate (Zod) · errorHandler', { size: 10, fill: C.gris, anchor: 'middle' });
  s += txt(360, 271, 'Cada módulo:  routes → controller → service → rules (+ schema Zod)', { size: 11, peso: 'bold', fill: C.texto, anchor: 'middle' });
  const todos = [...modulos.map((n) => ({ n, previsto: false })), ...previstos.map((n) => ({ n, previsto: true }))];
  const colsPorFila = 5;
  const anchoChip = 118;
  const sepX = 8;
  const inicioX = 360 - (colsPorFila * anchoChip + (colsPorFila - 1) * sepX) / 2;
  todos.forEach((m, i) => {
    const col = i % colsPorFila;
    const fila = Math.floor(i / colsPorFila);
    const x = inicioX + col * (anchoChip + sepX);
    const y = 283 + fila * 24;
    const color = ['productos', 'pedidos'].includes(m.n) ? C.tienda : ['adopciones', 'solicitudesAdopcion', 'favoritos'].includes(m.n) ? C.adopcion : C.nucleo;
    s += `<rect x="${x}" y="${y}" width="${anchoChip}" height="19" rx="4" fill="#FFFFFF" stroke="${color}" stroke-width="1.3"${m.previsto ? ' stroke-dasharray="4 3"' : ''}/>`;
    s += txt(x + anchoChip / 2, y + 13.5, m.previsto ? `${m.n} (previsto)` : m.n, { size: 10.5, fill: color, anchor: 'middle', peso: 'bold' });
  });
  const yIn = 283 + filasMod * 24 + 8;
  s += txt(360, yIn + 8, 'Además: Socket.io en /chat (asistente) · Swagger UI en /api/docs (OpenAPI 3.0.3)', { size: 10.5, fill: C.gris, anchor: 'middle' });
  const yApiFin = yApi + 100 + filasMod * 24;
  // 4. Prisma + PostgreSQL y storage
  const yBase = yApiFin + 45;
  s += flecha(190, yApiFin, 190, yBase, 'Prisma 6');
  s += flecha(530, yApiFin, 530, yBase, 'módulo storage');
  s += caja(60, yBase, 260, 78, { titulo: '4. PostgreSQL 16', lineas: [`${nTablas} tablas, ${nMigraciones} migraciones`, 'claves foráneas Restrict · CHECK de stock'], color: C.nucleo });
  s += caja(400, yBase, 260, 78, { titulo: '5. Almacenamiento de imágenes', lineas: ['drivers: local · bd · memoria', 'bd = tabla archivos (BYTEA), en Docker/Render'], color: C.adopcion });
  s += flecha(400, yBase + 40, 320, yBase + 40, 'driver bd');
  const alto = yBase + 78 + 18;
  return svgBase(W, alto, s);
}

// --- Salida -------------------------------------------------------------------------------------------

function generarFiguras() {
  fs.mkdirSync(CARPETA, { recursive: true });
  const todas = { ...figuras(), arquitectura: figuraArquitectura() };
  const rutas = {};
  for (const [clave, svg] of Object.entries(todas)) {
    fs.writeFileSync(path.join(CARPETA, `${clave}.svg`), svg);
    const ancho = Number(svg.match(/width="(\d+)"/)[1]);
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: ancho * 2 }, font: { loadSystemFonts: true, defaultFontFamily: 'Calibri' } }).render();
    const ruta = path.join(CARPETA, `${clave}.png`);
    fs.writeFileSync(ruta, png.asPng());
    const alto = Number(svg.match(/height="(\d+)"/)[1]);
    rutas[clave] = { ruta, ancho, alto };
  }
  return rutas;
}

if (require.main === module) {
  const r = generarFiguras();
  Object.entries(r).forEach(([k, v]) => console.log(`${k}: ${v.ancho}×${v.alto} → ${v.ruta}`));
}

module.exports = { generarFiguras };
