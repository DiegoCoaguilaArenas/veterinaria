'use strict';

/**
 * figuras3.js — Figura 3 del informe (despliegue) para la versión con las «mejoras v2».
 *
 * Es independiente de figuras.js (que conserva su figura de despliegue anterior, ya sin uso): escribe
 * figuras/despliegue-v2.svg y figuras/despliegue-v2.png (resvg, 2x). La sección 12 llama a generarDespliegue()
 * al cargarse y usa rutaPngDespliegue() en figura({ clave: 'despliegue', … }).
 *
 *   figuraDespliegueV2()   -> string SVG
 *   generarDespliegue()    -> ruta absoluta del PNG (síncrono)
 *   rutaPngDespliegue()    -> ruta absoluta del PNG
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
  ambar: '#B45309',
  ambarFondo: '#FFF7E0',
  ambarBorde: '#D98E04',
  rojo: '#B91C1C',
  verde: '#15803D',
};

// --- Primitivas SVG (copia mínima de las de figuras.js) ---------------------------------------------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function svgBase(ancho, alto, cuerpo) {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="${FUENTE}">` +
    '<defs>' +
    `<marker id="punta" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0 L10,4 L0,8 z" fill="${C.gris}"/></marker>` +
    `<marker id="puntaTeal" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0 L10,4 L0,8 z" fill="${C.primario}"/></marker>` +
    `<marker id="puntaAmbar" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0 L10,4 L0,8 z" fill="${C.ambar}"/></marker>` +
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

function rect(x, y, w, h, { fill = C.fondo, stroke = C.borde, sw = 1.5, rx = 8, dash } = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${
    dash ? ` stroke-dasharray="${dash}"` : ''
  }/>`;
}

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

function contenedor({ x, y, w, h, rotulo, fill = '#FAFCFC', stroke = C.primario, dash, rotuloFill }) {
  return rect(x, y, w, h, { fill, stroke, sw: 2, rx: 12, dash }) + texto(x + 14, y + 22, rotulo, { size: 13.5, peso: 'bold', fill: rotuloFill || stroke });
}

function flecha(puntos, { color = C.gris, dash, doble = false, grosor = 1.8, etiqueta, fin = true } = {}) {
  const marca = color === C.primario ? 'puntaTeal' : color === C.ambar ? 'puntaAmbar' : 'punta';
  const pts = puntos.map((p) => p.join(',')).join(' ');
  let s = `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${grosor}"${
    dash ? ` stroke-dasharray="${dash}"` : ''
  }${fin ? ` marker-end="url(#${marca})"` : ''}${doble ? ` marker-start="url(#${marca})"` : ''} stroke-linejoin="round"/>`;
  if (etiqueta) {
    const { x, y, t, anchor = 'middle', size = 10.5 } = etiqueta;
    s += texto(x, y, t, { size, fill: color === C.gris ? C.gris : color, anchor, italica: true });
  }
  return s;
}

// --- Figura 3: despliegue ---------------------------------------------------------------------------

function figuraDespliegueV2() {
  const W = 1000;
  const H = 825;
  let s = '';

  // Navegador
  s += caja({ x: 20, y: 150, w: 150, h: 90, titulo: 'Navegador', detalle: ['SPA React', 'HTTP + WebSocket'], fill: C.ambarFondo, stroke: C.ambarBorde });

  // --- Opción A: Docker Compose (probada en local) ---
  s += contenedor({ x: 200, y: 20, w: 780, h: 380, rotulo: 'Opción A — Docker Compose: construida y probada en local (un solo host)' });
  s += caja({
    x: 220, y: 60, w: 220, h: 178, titulo: 'web', size: 11.5, fill: C.fondo, stroke: C.primario, sw: 2,
    detalle: ['nginx:stable-alpine', 'SPA compilada en Debian', '(VITE_API_URL=/api)', 'proxy /api/ y /socket.io/', 'client_max_body_size 2m', 'publica 8080:80'],
  });
  s += caja({
    x: 480, y: 60, w: 230, h: 178, titulo: 'api', size: 11.5, fill: C.fondo, stroke: C.primario, sw: 2,
    detalle: ['Node 22 (Debian slim) + Prisma', 'prisma migrate deploy al arrancar', 'usuario node · HEALTHCHECK', 'STORAGE_DRIVER=bd', 'TRUST_PROXY=1', 'puerto 3000 (interno)'],
  });
  s += caja({
    x: 750, y: 60, w: 210, h: 178, titulo: 'db', size: 11.5, fill: C.fondo, stroke: C.primario, sw: 2,
    detalle: ['postgres:16-alpine', 'volumen pgdata', 'tabla «archivos»:', 'logos de las clínicas', 'sin puerto publicado', 'healthcheck pg_isready'],
  });
  s += caja({ x: 480, y: 288, w: 230, h: 56, titulo: 'volumen uploads', size: 11, dash: '5,4', detalle: ['solo con STORAGE_DRIVER=local'] });
  s += caja({ x: 750, y: 288, w: 210, h: 56, titulo: 'seed (perfil «seed»)', size: 11, dash: '5,4', detalle: ['puntual · solo datos de demo'] });
  s += flecha([[170, 195], [220, 195]], { doble: true, color: C.primario, etiqueta: { x: 195, y: 180, t: ':8080', size: 10.5 } });
  s += flecha([[440, 150], [480, 150]], { doble: true, color: C.primario, etiqueta: { x: 460, y: 138, t: 'proxy', size: 10 } });
  s += flecha([[710, 150], [750, 150]], { doble: true, color: C.primario, etiqueta: { x: 730, y: 138, t: 'SQL', size: 10 } });
  s += flecha([[855, 288], [855, 238]], { dash: '4,3' });
  s += flecha([[595, 288], [595, 238]], { dash: '4,3' });
  s += texto(330, 270, 'Mismo origen: sin CORS entre SPA y API', { size: 11, fill: C.primario, anchor: 'middle', italica: true });
  s += texto(330, 287, 'WebSocket: cabeceras Upgrade y Connection', { size: 11, fill: C.primario, anchor: 'middle', italica: true });
  s += texto(330, 304, 'api, db y seed no publican puertos', { size: 11, fill: C.gris, anchor: 'middle', italica: true });
  s += texto(590, 377, 'Imágenes y compose construidos y probados en local; migración aplicada sobre una base con datos.', { size: 11, fill: C.verde, anchor: 'middle', peso: 'bold' });

  // --- Opción B: Render (sin probar) ---
  s += contenedor({ x: 200, y: 430, w: 780, h: 250, rotulo: 'Opción B — Render y Neon: configuración escrita, NO probada (dominios distintos)', stroke: C.ambar, dash: '8,5' });
  s += caja({
    x: 220, y: 470, w: 220, h: 116, titulo: 'vetsaas-web', size: 11.5, fill: C.ambarFondo, stroke: C.ambarBorde, dash: '5,4',
    detalle: ['sitio estático (dist)', 'rewrite /* → /index.html', 'VITE_API_URL=<API>/api'],
  });
  s += caja({
    x: 480, y: 470, w: 230, h: 116, titulo: 'vetsaas-api', size: 11.5, fill: C.ambarFondo, stroke: C.ambarBorde, dash: '5,4',
    detalle: ['servicio web Node 22', 'npm run start:prod (migrate + API)', 'STORAGE_DRIVER=bd · TRUST_PROXY=1', 'healthCheckPath /api/health'],
  });
  s += caja({
    x: 750, y: 470, w: 210, h: 116, titulo: 'vetsaas-db / Neon', size: 11.5, fill: C.ambarFondo, stroke: C.ambarBorde, dash: '5,4',
    detalle: ['PostgreSQL 16', 'DATABASE_URL por', 'fromDatabase (o Neon directa)', 'logos en la tabla archivos'],
  });
  s += flecha([[710, 528], [750, 528]], { doble: true, color: C.ambar, etiqueta: { x: 730, y: 516, t: 'SQL', size: 10 } });
  s += flecha([[440, 528], [480, 528]], { doble: true, color: C.ambar, dash: '5,4', etiqueta: { x: 460, y: 516, t: 'HTTPS', size: 10 } });
  s += texto(590, 612, 'CORS_ORIGIN de la API = URL exacta del sitio estático (sin barra final); el socket de /chat usa el mismo origen.', { size: 11, fill: C.ambar, anchor: 'middle', italica: true });
  s += texto(590, 632, 'Plan gratuito: la API se duerme a los ~15 min y arranca en frío en ~50 s; el disco es efímero (por eso los logos van a la BD).', { size: 11, fill: C.gris, anchor: 'middle', italica: true });
  s += texto(590, 662, 'Pendiente de ejecutar: ningún servicio de Render ni Neon se ha usado.', { size: 11.5, fill: C.rojo, anchor: 'middle', peso: 'bold' });
  s += flecha([[95, 240], [95, 470], [220, 470]], { doble: true, dash: '5,4', color: C.ambar });

  // --- Integración continua ---
  s += caja({
    x: 200, y: 706, w: 780, h: 62, titulo: 'GitHub Actions (.github/workflows/ci.yml): escrito, NO ejecutado en GitHub', size: 11.5, dash: '5,4', fill: C.ambarFondo, stroke: C.ambarBorde,
    detalle: ['jobs: backend (lint + Jest), backend-db (PostgreSQL real), backend-newman, frontend y docker-build (compila las imágenes sin publicarlas)'],
  });

  // Leyenda y fuente
  s += rect(20, 706, 150, 62, { fill: '#FAFCFC', stroke: C.borde, sw: 1.2, rx: 8 });
  s += rect(32, 718, 22, 11, { fill: C.fondo, stroke: C.primario, sw: 1.8, rx: 3 });
  s += texto(60, 728, 'probado en local', { size: 10.5 });
  s += rect(32, 740, 22, 11, { fill: C.ambarFondo, stroke: C.ambarBorde, sw: 1.5, rx: 3, dash: '3,2' });
  s += texto(60, 750, 'no probado', { size: 10.5 });
  s += texto(500, 796, 'Fuente: elaboración propia a partir de docker-compose.yml, render.yaml, frontend/nginx.conf y .github/workflows/ci.yml.', { size: 10.5, fill: C.grisClaro, anchor: 'middle', italica: true });

  return svgBase(W, H, s);
}

const rutaSvgDespliegue = () => path.join(CARPETA, 'despliegue-v2.svg');
const rutaPngDespliegue = () => path.join(CARPETA, 'despliegue-v2.png');

/** Escribe despliegue-v2.svg y .png (2x) y devuelve la ruta del PNG. */
function generarDespliegue() {
  fs.mkdirSync(CARPETA, { recursive: true });
  const svg = figuraDespliegueV2();
  fs.writeFileSync(rutaSvgDespliegue(), svg, 'utf8');
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: 2 },
    background: '#FFFFFF',
    font: { loadSystemFonts: true, defaultFontFamily: 'Calibri' },
  });
  fs.writeFileSync(rutaPngDespliegue(), resvg.render().asPng());
  return rutaPngDespliegue();
}

module.exports = { figuraDespliegueV2, generarDespliegue, rutaPngDespliegue, rutaSvgDespliegue };

if (require.main === module) {
  console.log('Figura 3 generada:', generarDespliegue());
}
