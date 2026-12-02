'use strict';

/**
 * figuras2.js — figuras de la Sesión 2 (propuesta y diseño técnico). Mismo enfoque que ../figuras.js:
 * SVG escritos a mano por funciones Node (cajas, flechas y texto) → PNG a 2x con @resvg/resvg-js.
 *
 * Los lienzos miden ~780 unidades de ancho y se insertan a 15,5 cm: 1 unidad ≈ 0,56 pt, de modo que
 * el texto de 14–14,5 unidades equivale a ≈ 8 pt en el documento.
 *
 * Salida en docs/informe/sesion02/figuras/: er-antes, er-despues, arquitectura-propuesta, estados-cita,
 * secuencia-solicitudes y wireframes (.svg y .png).
 *
 * `node sesion02/figuras2.js` regenera todo.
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
  blanco: '#FFFFFF',
  azul: '#1D4ED8',
  ambar: '#B45309',
  violeta: '#6D28D9',
  rojo: '#B91C1C',
  externo: '#FFF7E0',
  externoBorde: '#D98E04',
  // Lo propuesto (nuevo) se resalta siempre en verde
  nuevo: '#2E8B57',
  nuevoFondo: '#EAF6EE',
  nuevoFila: '#CDEBD8',
  nuevoOscuro: '#1E6B40',
};

const FS = 14.5; // tamaño base del texto (≈ 8 pt a 15,5 cm de ancho)

// --- Primitivas SVG ---------------------------------------------------------------------------------

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function svgBase(ancho, alto, cuerpo) {
  const marca = (id, color) =>
    `<marker id="${id}" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0,0 L10,4 L0,8 z" fill="${color}"/></marker>`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="${FUENTE}">` +
    `<defs>${marca('punta', C.gris)}${marca('puntaTeal', C.primario)}${marca('puntaVerde', C.nuevo)}</defs>` +
    `<rect width="${ancho}" height="${alto}" fill="#FFFFFF"/>` +
    cuerpo +
    '</svg>'
  );
}

function texto(x, y, s, { size = FS, peso = 'normal', fill = C.texto, anchor = 'start', italica = false, familia, halo = false } = {}) {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${peso}" fill="${fill}" text-anchor="${anchor}"${halo ? ' stroke="#FFFFFF" stroke-width="6" paint-order="stroke" stroke-linejoin="round"' : ''}${
    italica ? ' font-style="italic"' : ''
  }${familia ? ` font-family="${familia}"` : ''}>${esc(s)}</text>`;
}

function rect(x, y, w, h, { fill = C.fondo, stroke = C.borde, sw = 1.5, rx = 8, dash } = {}) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"${
    dash ? ` stroke-dasharray="${dash}"` : ''
  }/>`;
}

/**
 * Caja con título (negrita) y líneas de detalle centradas. `detalle` admite cadenas o { t, nuevo }
 * (las líneas marcadas como nuevas se pintan en verde).
 */
function caja({ x, y, w, h, titulo, detalle = [], fill = C.blanco, stroke = C.borde, tituloFill = C.oscuro, dash, sw, size = FS, paso = 18 }) {
  const total = (titulo ? 1 : 0) + detalle.length;
  const inicio = y + (h - (total - 1) * paso) / 2 + size * 0.35;
  let s = rect(x, y, w, h, { fill, stroke, dash, sw });
  let i = 0;
  if (titulo) {
    s += texto(x + w / 2, inicio, titulo, { size, peso: 'bold', fill: tituloFill, anchor: 'middle' });
    i = 1;
  }
  detalle.forEach((l, k) => {
    const nuevo = typeof l === 'object' && l.nuevo;
    const t = typeof l === 'object' ? l.t : l;
    s += texto(x + w / 2, inicio + (i + k) * paso, t, { size: size - 0.5, fill: nuevo ? C.nuevoOscuro : C.gris, peso: nuevo ? 'bold' : 'normal', anchor: 'middle' });
  });
  return s;
}

/** Variante «nuevo» de caja: relleno y borde verdes. */
const cajaNueva = (o) => caja({ ...o, fill: C.nuevoFondo, stroke: C.nuevo, tituloFill: C.nuevoOscuro, sw: 2 });

function contenedor({ x, y, w, h, rotulo, stroke = C.primario, fill = '#FAFCFC', dash }) {
  return rect(x, y, w, h, { fill, stroke, sw: 2, rx: 12, dash }) + texto(x + 14, y + 22, rotulo, { size: FS + 1, peso: 'bold', fill: stroke });
}

/** Polilínea con punta(s) y etiqueta opcional. */
function flecha(puntos, { color = C.gris, dash, doble = false, grosor = 1.8, fin = true } = {}) {
  const marca = color === C.primario ? 'puntaTeal' : color === C.nuevo ? 'puntaVerde' : 'punta';
  const pts = puntos.map((p) => p.join(',')).join(' ');
  return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="${grosor}"${dash ? ` stroke-dasharray="${dash}"` : ''}${
    fin ? ` marker-end="url(#${marca})"` : ''
  }${doble ? ` marker-start="url(#${marca})"` : ''} stroke-linejoin="round"/>`;
}

/** Círculo numerado (transiciones y pasos). */
function insignia(x, y, n, { fill = C.primario, r = 12 } = {}) {
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>` + texto(x, y + 5, n, { size: 14, peso: 'bold', fill: '#FFFFFF', anchor: 'middle' });
}

function guardar(clave, svg) {
  fs.mkdirSync(CARPETA, { recursive: true });
  fs.writeFileSync(path.join(CARPETA, `${clave}.svg`), svg, 'utf8');
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'zoom', value: 2 },
    background: '#FFFFFF',
    font: { loadSystemFonts: true, defaultFontFamily: 'Calibri' },
  });
  fs.writeFileSync(path.join(CARPETA, `${clave}.png`), resvg.render().asPng());
  return path.join(CARPETA, `${clave}.png`);
}

// --- Modelo entidad-relación (antes y después con las mismas posiciones) ----------------------------------

const f = (m, t, tipo = '', nuevo = false) => ({ m, t, tipo, nuevo });
const COLOR_MARCA = { PK: C.ambar, FK: C.azul, UK: C.violeta, '': C.gris };

const ENTIDADES = {
  archivo: {
    nuevo: true,
    titulo: 'Archivo',
    campos: [f('PK', 'id'), f('UK', 'clave'), f('', 'mime'), f('', 'tamano'), f('', 'contenido', 'bytes'), f('', 'createdAt')],
  },
  clinica: {
    titulo: 'Clinica',
    campos: [
      f('PK', 'id'),
      f('', 'nombre'),
      f('UK', 'slug'),
      f('', 'logoUrl?'),
      f('', 'logoClave?', '', true),
      f('', 'plantilla', 'PlantillaFicha', true),
      f('', 'colores de marca'),
      f('', 'estado', 'EstadoClinica'),
    ],
  },
  especialidad: {
    nuevo: true,
    titulo: 'ClinicaEspecialidad',
    campos: [f('PK', 'id'), f('FK', 'clinicaId'), f('', 'etiqueta', 'varchar(40)'), f('', 'createdAt')],
  },
  servicio: {
    titulo: 'Servicio',
    campos: [
      f('PK', 'id'),
      f('FK', 'clinicaId'),
      f('UK', 'nombre'),
      f('', 'nombreIcono'),
      f('', 'duracionMin · precio?'),
      f('', 'activo'),
      f('', 'etiqueta?', 'varchar(40)', true),
    ],
  },
  cita: {
    titulo: 'Cita',
    campos: [
      f('PK', 'id'),
      f('FK', 'clinicaId'),
      f('FK', 'servicioId'),
      f('FK', 'veterinarioId'),
      f('FK', 'mascotaId'),
      f('', 'fechaHora · fechaFin'),
      f('', 'modalidad', 'Modalidad'),
      f('', 'estado', 'EstadoCita'),
      f('', 'motivoCancelacion?'),
      f('', 'origen', 'OrigenCita', true),
      f('', 'leidaEn? · respondidaEn?', '', true),
      f('', 'motivoRechazo?', '', true),
    ],
  },
  usuario: {
    titulo: 'Usuario',
    campos: [f('PK', 'id'), f('FK', 'clinicaId?'), f('', 'nombre'), f('UK', 'email'), f('', 'rol', 'Rol'), f('', 'activo')],
  },
  historia: {
    titulo: 'HistoriaClinica',
    campos: [f('PK', 'id'), f('FK', 'citaId (único)'), f('', 'diagnostico'), f('', 'receta? · observaciones?')],
  },
  mascota: {
    titulo: 'Mascota',
    campos: [f('PK', 'id'), f('FK', 'usuarioId'), f('', 'nombre'), f('', 'especie'), f('', 'raza? · fechaNacimiento?')],
  },
};

const ER = { ancho: 228, cabecera: 32, fila: 20, hueco: 44, colX: [10, 276, 542], margen: 10 };

const altoEntidad = (e) => ER.cabecera + 4 + e.campos.length * ER.fila + 8;
const yFila = (e, i) => e.y + ER.cabecera + 4 + i * ER.fila + 10; // centro vertical de la fila i

function dibujarEntidad(e) {
  const { x, y } = e;
  const nuevaEnt = !!e.nuevo;
  let s = rect(x, y, ER.ancho, e.h, { fill: C.blanco, stroke: nuevaEnt ? C.nuevo : C.oscuro, sw: nuevaEnt ? 2.4 : 1.8, rx: 6 });
  const cab = nuevaEnt ? C.nuevo : C.oscuro;
  s += `<path d="M${x},${y + ER.cabecera} L${x},${y + 6} Q${x},${y} ${x + 6},${y} L${x + ER.ancho - 6},${y} Q${x + ER.ancho},${y} ${x + ER.ancho},${y + 6} L${x + ER.ancho},${y + ER.cabecera} Z" fill="${cab}"/>`;
  s += texto(x + ER.ancho / 2, y + 22, e.titulo, { size: FS + 1, peso: 'bold', fill: '#FFFFFF', anchor: 'middle' });
  e.campos.forEach((c, i) => {
    const cy = yFila(e, i);
    if (c.nuevo && !nuevaEnt) s += `<rect x="${x + 3}" y="${cy - 10}" width="${ER.ancho - 6}" height="${ER.fila}" fill="${C.nuevoFila}"/>`;
    if (c.m) s += texto(x + 8, cy + 5, c.m, { size: 13, peso: 'bold', fill: COLOR_MARCA[c.m] });
    s += texto(x + 36, cy + 5, c.t, { size: FS, peso: c.m === 'PK' || c.nuevo ? 'bold' : 'normal', fill: c.nuevo && !nuevaEnt ? C.nuevoOscuro : C.texto });
    if (c.tipo) s += texto(x + ER.ancho - 8, cy + 5, c.tipo, { size: 13.5, fill: C.gris, anchor: 'end', italica: true });
  });
  return s;
}

function figuraER(despues) {
  const pos = {
    archivo: [0, 0], clinica: [1, 0], especialidad: [2, 0],
    servicio: [0, 1], cita: [1, 1], usuario: [2, 1],
    historia: [1, 2], mascota: [2, 2],
  };
  const E = {};
  Object.entries(ENTIDADES).forEach(([k, def]) => {
    if (!despues && def.nuevo) return;
    const campos = despues ? def.campos : def.campos.filter((c) => !c.nuevo);
    E[k] = { ...def, campos, h: 0 };
    E[k].h = altoEntidad(E[k]);
  });
  // Filas: y de cada fila = fila anterior + alto máximo + hueco
  const altoFila = [0, 1, 2].map((r) => Math.max(0, ...Object.entries(E).filter(([k]) => pos[k][1] === r).map(([, e]) => e.h)));
  const yFilaR = [ER.margen, 0, 0];
  yFilaR[1] = yFilaR[0] + altoFila[0] + ER.hueco;
  yFilaR[2] = yFilaR[1] + altoFila[1] + ER.hueco;
  Object.entries(E).forEach(([k, e]) => {
    e.x = ER.colX[pos[k][0]];
    e.y = yFilaR[pos[k][1]];
  });
  const W = 780;
  const H = yFilaR[2] + Math.max(altoFila[2], despues ? 176 : 150) + ER.margen;
  const filaDe = (e, nombre) => yFila(e, e.campos.findIndex((c) => c.t === nombre));
  let s = Object.values(E).map(dibujarEntidad).join('');

  const k = { size: FS, peso: 'bold', fill: C.primario };
  const linea = (pts, dash) => flecha(pts, { fin: false, color: C.primario, grosor: 2, dash });
  const { clinica, servicio, cita, usuario, mascota, historia } = E;
  const canal = Math.max(clinica.y + clinica.h, servicio.y - ER.hueco + 0) + 22; // canal horizontal bajo la fila 1
  const canalY = yFilaR[1] - ER.hueco / 2;

  // Clínica — Servicio (1 : N): sale por la base de Clínica y entra por la parte superior de Servicio
  s += linea([[clinica.x + 40, clinica.y + clinica.h], [clinica.x + 40, canalY], [servicio.x + 120, canalY], [servicio.x + 120, servicio.y]]);
  s += texto(clinica.x + 48, clinica.y + clinica.h + 17, '1', k) + texto(servicio.x + 128, servicio.y - 7, 'N', k);
  // Clínica — Cita (1 : N)
  s += linea([[clinica.x + 120, clinica.y + clinica.h], [clinica.x + 120, cita.y]]);
  s += texto(clinica.x + 128, clinica.y + clinica.h + 17, '1', k) + texto(cita.x + 128, cita.y - 7, 'N', k);
  // Clínica — Usuario (1 : 0..N)
  s += linea([[clinica.x + 200, clinica.y + clinica.h], [clinica.x + 200, canalY], [usuario.x + 118, canalY], [usuario.x + 118, usuario.y]]);
  s += texto(clinica.x + 208, clinica.y + clinica.h + 17, '1', k) + texto(usuario.x + 126, usuario.y - 7, '0..N', k);
  // Servicio — Cita (1 : N)
  const ys1 = filaDe(servicio, 'id');
  const yc1 = filaDe(cita, 'servicioId');
  s += linea([[servicio.x + ER.ancho, ys1], [cita.x - 19, ys1], [cita.x - 19, yc1], [cita.x, yc1]]);
  s += texto(servicio.x + ER.ancho + 3, ys1 - 6, '1', k) + texto(cita.x - 4, yc1 - 6, 'N', { ...k, anchor: 'end' });
  // Usuario (veterinario) — Cita (1 : N)
  const yu = filaDe(usuario, 'id');
  const yc2 = filaDe(cita, 'veterinarioId');
  s += linea([[usuario.x, yu], [cita.x + ER.ancho + 17, yu], [cita.x + ER.ancho + 17, yc2], [cita.x + ER.ancho, yc2]]);
  s += texto(usuario.x - 3, yu - 6, '1', { ...k, anchor: 'end' }) + texto(cita.x + ER.ancho + 4, yc2 - 6, 'N', k);
  // Usuario (cliente) — Mascota (1 : N)
  s += linea([[usuario.x + 170, usuario.y + usuario.h], [usuario.x + 170, mascota.y]]);
  s += texto(usuario.x + 178, usuario.y + usuario.h + 17, '1', k) + texto(mascota.x + 178, mascota.y - 7, 'N', k);
  // Mascota — Cita (1 : N)
  const ym = filaDe(mascota, 'usuarioId') + 0;
  const yc3 = filaDe(cita, 'mascotaId');
  s += linea([[mascota.x, ym], [cita.x + ER.ancho + 30, ym], [cita.x + ER.ancho + 30, yc3], [cita.x + ER.ancho, yc3]]);
  s += texto(mascota.x - 4, ym + 17, '1', { ...k, anchor: 'end' }) + texto(cita.x + ER.ancho + 4, yc3 - 6, 'N', k);
  // Cita — HistoriaClinica (1 : 0..1)
  s += linea([[cita.x + 120, cita.y + cita.h], [cita.x + 120, historia.y]]);
  s += texto(cita.x + 128, cita.y + cita.h + 17, '1', k) + texto(historia.x + 128, historia.y - 7, '0..1', k);

  if (despues) {
    const { archivo, especialidad } = E;
    // Clínica — ClinicaEspecialidad (1 : N)
    const ye1 = filaDe(clinica, 'id');
    const ye2 = filaDe(especialidad, 'clinicaId');
    s += linea([[clinica.x + ER.ancho, ye1], [especialidad.x - 19, ye1], [especialidad.x - 19, ye2], [especialidad.x, ye2]]);
    s += texto(clinica.x + ER.ancho + 3, ye1 - 6, '1', k) + texto(especialidad.x - 4, ye2 - 6, 'N', { ...k, anchor: 'end' });
    // Archivo ··· Clínica: referencia lógica por clave (sin clave foránea)
    const ya = filaDe(archivo, 'clave');
    const yl = filaDe(clinica, 'logoClave?');
    s += flecha([[archivo.x + ER.ancho, ya], [archivo.x + ER.ancho + 19, ya], [archivo.x + ER.ancho + 19, yl], [clinica.x, yl]], {
      fin: false, color: C.nuevo, dash: '5,4', grosor: 2,
    });
  }

  // Leyenda
  const lx = ER.colX[0];
  const ly = yFilaR[2];
  s += rect(lx, ly, ER.ancho, despues ? 176 : 150, { fill: '#FAFCFC', stroke: C.borde, sw: 1.2, rx: 8 });
  s += texto(lx + 12, ly + 22, 'Leyenda', { size: FS + 0.5, peso: 'bold', fill: C.oscuro });
  const l = (i, marca, color, t) => texto(lx + 12, ly + 44 + i * 18, marca, { size: 13, peso: 'bold', fill: color }) + texto(lx + 42, ly + 44 + i * 18, t, { size: 14 });
  s += l(0, 'PK', C.ambar, 'clave primaria (UUID)');
  s += l(1, 'FK', C.azul, 'clave foránea (Restrict)');
  s += l(2, 'UK', C.violeta, 'restricción de unicidad');
  s += l(3, '?', C.gris, 'campo opcional (admite NULL)');
  if (despues) {
    s += `<rect x="${lx + 12}" y="${ly + 116}" width="22" height="13" fill="${C.nuevoFila}" stroke="${C.nuevo}"/>` + texto(lx + 42, ly + 128, 'atributo nuevo', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });
    s += `<rect x="${lx + 12}" y="${ly + 134}" width="22" height="13" fill="${C.nuevo}"/>` + texto(lx + 42, ly + 146, 'entidad nueva', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });
    s += `<line x1="${lx + 12}" y1="${ly + 159}" x2="${lx + 34}" y2="${ly + 159}" stroke="${C.nuevo}" stroke-width="2" stroke-dasharray="5,3"/>` + texto(lx + 42, ly + 164, 'referencia lógica (sin FK)', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });
  } else {
    s += texto(lx + 12, ly + 124, '1 · N · 0..N · 0..1 cardinalidad', { size: 14 });
    s += texto(lx + 12, ly + 142, 'Se omiten createdAt y updatedAt', { size: 13.5, fill: C.gris, italica: true });
  }
  if (despues) s += texto(ER.colX[1] + 4, H - 4, '', {});
  return svgBase(W, H, s);
}

// --- ER «antes» en dos filas (compacto) --------------------------------------------------------------------

function figuraERAntes() {
  const pos = { servicio: [0, 0], clinica: [1, 0], usuario: [2, 0], historia: [0, 1], cita: [1, 1], mascota: [2, 1] };
  const E = {};
  Object.entries(pos).forEach(([k]) => {
    const def = ENTIDADES[k];
    E[k] = { ...def, campos: def.campos.filter((c) => !c.nuevo) };
    E[k].h = altoEntidad(E[k]);
  });
  const alto0 = Math.max(E.servicio.h, E.clinica.h, E.usuario.h);
  const alto1 = Math.max(E.historia.h, E.cita.h, E.mascota.h);
  const y0 = ER.margen;
  const y1 = y0 + alto0 + 50;
  Object.entries(E).forEach(([k, e]) => {
    e.x = ER.colX[pos[k][0]];
    e.y = pos[k][1] === 0 ? y0 : y1;
  });
  const W = 780;
  const H = y1 + alto1 + 16 + 52;
  const fila = (e, nombre) => yFila(e, e.campos.findIndex((c) => c.t === nombre));
  let s = Object.values(E).map(dibujarEntidad).join('');
  const k = { size: FS, peso: 'bold', fill: C.primario };
  const linea = (pts) => flecha(pts, { fin: false, color: C.primario, grosor: 2 });
  const { servicio, clinica, usuario, historia, cita, mascota } = E;
  const canal = y0 + alto0 + 25;

  // Servicio — Clínica (N : 1)
  const a1 = fila(servicio, 'clinicaId');
  const a2 = fila(clinica, 'id');
  s += linea([[servicio.x + ER.ancho, a1], [servicio.x + ER.ancho + 19, a1], [servicio.x + ER.ancho + 19, a2], [clinica.x, a2]]);
  s += texto(servicio.x + ER.ancho + 3, a1 - 6, 'N', k) + texto(clinica.x - 3, a2 - 6, '1', { ...k, anchor: 'end' });
  // Clínica — Usuario (1 : 0..N)
  const b2 = fila(usuario, 'clinicaId?');
  s += linea([[clinica.x + ER.ancho, a2], [usuario.x - 19, a2], [usuario.x - 19, b2], [usuario.x, b2]]);
  s += texto(clinica.x + ER.ancho + 3, a2 - 6, '1', k) + texto(usuario.x - 3, b2 + 17, '0..N', { ...k, anchor: 'end' });
  // Clínica — Cita (1 : N)
  s += linea([[clinica.x + 120, clinica.y + clinica.h], [clinica.x + 120, cita.y]]);
  s += texto(clinica.x + 128, clinica.y + clinica.h + 17, '1', k) + texto(cita.x + 128, cita.y - 7, 'N', k);
  // Servicio — Cita (1 : N): por el canal entre filas
  s += linea([[servicio.x + 120, servicio.y + servicio.h], [servicio.x + 120, canal], [cita.x + 40, canal], [cita.x + 40, cita.y]]);
  s += texto(servicio.x + 128, servicio.y + servicio.h + 17, '1', k) + texto(cita.x + 48, cita.y - 7, 'N', k);
  // Usuario (veterinario) — Cita (1 : N)
  s += linea([[usuario.x + 60, usuario.y + usuario.h], [usuario.x + 60, canal], [cita.x + 200, canal], [cita.x + 200, cita.y]]);
  s += texto(usuario.x + 68, usuario.y + usuario.h + 17, '1', k) + texto(cita.x + 208, cita.y - 7, 'N', k);
  // Usuario (cliente) — Mascota (1 : N)
  s += linea([[usuario.x + 170, usuario.y + usuario.h], [usuario.x + 170, mascota.y]]);
  s += texto(usuario.x + 178, usuario.y + usuario.h + 17, '1', k) + texto(mascota.x + 178, mascota.y - 7, 'N', k);
  // Mascota — Cita (1 : N)
  const c1 = fila(mascota, 'usuarioId');
  const c2 = fila(cita, 'mascotaId');
  s += linea([[mascota.x, c1], [mascota.x - 19, c1], [mascota.x - 19, c2], [cita.x + ER.ancho, c2]]);
  s += texto(mascota.x - 3, c1 - 6, '1', { ...k, anchor: 'end' }) + texto(cita.x + ER.ancho + 3, c2 - 6, 'N', k);
  // Cita — HistoriaClinica (1 : 0..1)
  const d1 = fila(cita, 'id');
  const d2 = fila(historia, 'citaId (único)');
  s += linea([[cita.x, d1], [cita.x - 19, d1], [cita.x - 19, d2], [historia.x + ER.ancho, d2]]);
  s += texto(cita.x - 3, d1 - 6, '1', { ...k, anchor: 'end' }) + texto(historia.x + ER.ancho + 3, d2 + 17, '0..1', k);

  // Leyenda en una franja inferior
  const ly = H - 46;
  s += rect(10, ly, 760, 40, { fill: '#FAFCFC', stroke: C.borde, sw: 1.2, rx: 8 });
  const li = (x, marca, color, t) => texto(x, ly + 17, marca, { size: 13, peso: 'bold', fill: color }) + texto(x + 28, ly + 17, t, { size: 14 });
  s += li(22, 'PK', C.ambar, 'clave primaria') + li(190, 'FK', C.azul, 'clave foránea') + li(350, 'UK', C.violeta, 'única') + li(450, '?', C.gris, 'opcional');
  s += texto(540, ly + 17, '1 · N · 0..N · 0..1 cardinalidad', { size: 14 });
  s += texto(22, ly + 34, 'Se omiten createdAt y updatedAt de cada entidad.', { size: 13.5, fill: C.gris, italica: true });
  return svgBase(W, H, s);
}

// --- Arquitectura propuesta -------------------------------------------------------------------------------

function figuraArquitectura() {
  const W = 780;
  const H = 706;
  let s = '';

  // Navegador
  s += contenedor({ x: 10, y: 10, w: 760, h: 124, rotulo: 'Navegador — SPA React 18 (Vite, Tailwind)' });
  s += caja({ x: 22, y: 38, w: 170, h: 86, titulo: 'Páginas por rol', detalle: ['Público · Cliente', 'Personal · Super admin', { t: '+ Solicitudes, Buscador', nuevo: true }] });
  s += caja({ x: 202, y: 38, w: 170, h: 86, titulo: 'Capa de servicios', detalle: ['Axios + token JWT', 'un servicio por recurso', { t: '+ pacienteService', nuevo: true }] });
  s += cajaNueva({ x: 382, y: 38, w: 190, h: 86, titulo: 'SolicitudesProvider', detalle: ['sondeo cada 60 s', 'pausa si la pestaña', 'está oculta'] });
  s += caja({ x: 582, y: 38, w: 176, h: 86, titulo: 'Widget de chat', detalle: ['socket.io-client', 'respaldo REST'] });

  // Flechas navegador -> API
  s += flecha([[287, 134], [287, 180]], { doble: true, color: C.primario });
  s += texto(297, 162, 'REST / JSON + JWT', { size: 14, fill: C.primario, italica: true });
  s += flecha([[477, 134], [477, 180]], { color: C.nuevo, dash: '6,3', grosor: 2.2 });
  s += texto(487, 152, 'GET /citas/solicitudes', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });
  s += texto(487, 168, '/resumen', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });
  s += flecha([[670, 134], [670, 180]], { doble: true, color: C.primario, dash: '6,3' });
  s += texto(678, 162, 'WebSocket', { size: 14, fill: C.primario, italica: true });

  // API
  s += contenedor({ x: 10, y: 180, w: 760, h: 330, rotulo: 'API REST — Node.js + Express 4 (CommonJS)' });
  // Fila de middlewares
  s += caja({ x: 22, y: 208, w: 170, h: 58, titulo: 'Seguridad', detalle: ['authenticate · authorize', 'tenantScope'] });
  s += caja({ x: 202, y: 208, w: 170, h: 58, titulo: 'validate (Zod)', detalle: ['body, params y query', '.strict()'] });
  s += cajaNueva({ x: 382, y: 208, w: 190, h: 58, titulo: 'subirArchivo', detalle: ['multer en memoria', '1 MiB · magic bytes'] });
  s += caja({ x: 582, y: 208, w: 176, h: 58, titulo: 'errorHandler', detalle: ['sobre estándar', { t: '+ 413 y 415', nuevo: true }] });
  // Fila de capas
  s += caja({ x: 22, y: 280, w: 150, h: 50, titulo: 'routes', detalle: ['método y middlewares'], fill: C.fondo });
  s += caja({ x: 218, y: 280, w: 150, h: 50, titulo: 'controller', detalle: ['solo HTTP'], fill: C.fondo });
  s += caja({ x: 414, y: 280, w: 150, h: 50, titulo: 'service', detalle: ['reglas y Prisma'], fill: C.fondo });
  s += caja({ x: 610, y: 280, w: 148, h: 50, titulo: 'rules · schema', detalle: ['funciones puras · Zod'], fill: C.fondo });
  s += flecha([[172, 305], [218, 305]]) + flecha([[368, 305], [414, 305]]) + flecha([[564, 305], [610, 305]], { doble: true });
  // Módulos
  s += caja({ x: 22, y: 344, w: 230, h: 74, titulo: 'Módulos existentes (8)', detalle: ['auth · clinicas · veterinarios', 'servicios · mascotas · citas', 'historias · chatbot'] });
  s += cajaNueva({ x: 275, y: 344, w: 230, h: 74, titulo: 'Módulos ampliados', detalle: ['citas: solicitudes y estados', 'clinicas: búsqueda y logo', 'servicios: etiqueta'] });
  s += cajaNueva({ x: 528, y: 344, w: 230, h: 74, titulo: 'pacientes (módulo nuevo)', detalle: ['listar y buscar pacientes', 'email enmascarado'] });
  // Infraestructura nueva
  s += cajaNueva({ x: 22, y: 432, w: 230, h: 66, titulo: 'etiquetas y búsqueda', detalle: ['constants/etiquetas.js', 'busqueda.rules.js (pura)'] });
  s += cajaNueva({ x: 275, y: 432, w: 483, h: 66, titulo: 'storage (almacenamiento intercambiable)', detalle: ['guardar · leer · eliminar por clave', 'drivers: local  |  bd  |  memoria (pruebas)'] });

  // Datos
  s += flecha([[100, 510], [100, 566]], { doble: true });
  s += texto(110, 544, 'service → Prisma', { size: 14, fill: C.gris, italica: true });
  s += caja({ x: 10, y: 566, w: 190, h: 94, titulo: 'Prisma Client 6', detalle: ['consultas y transacciones', 'candado por veterinario', { t: '+ 2.ª migración', nuevo: true }], fill: C.fondo, stroke: C.primario, sw: 2 });
  s += caja({ x: 255, y: 566, w: 300, h: 94, titulo: 'PostgreSQL', detalle: ['6 tablas actuales', { t: '+ clinica_especialidades', nuevo: true }, { t: '+ archivos (bytea)', nuevo: true }, { t: '+ columnas en clinicas, servicios, citas', nuevo: true }], fill: C.fondo, stroke: C.primario, sw: 2, paso: 17 });
  s += cajaNueva({ x: 610, y: 566, w: 160, h: 94, titulo: 'Disco: uploads', detalle: ['driver local', '(volumen Docker)'] });
  s += flecha([[200, 613], [255, 613]], { doble: true, color: C.primario });
  s += flecha([[430, 498], [430, 566]], { color: C.nuevo, dash: '6,3', grosor: 2.2 });
  s += texto(440, 540, 'driver bd', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });
  s += flecha([[690, 498], [690, 566]], { color: C.nuevo, dash: '6,3', grosor: 2.2 });
  s += texto(700, 540, 'driver local', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });

  // Leyenda
  s += rect(10, 680, 18, 14, { fill: C.blanco, stroke: C.borde });
  s += texto(36, 692, 'Existente (código actual)', { size: 14 });
  s += rect(250, 680, 18, 14, { fill: C.nuevoFondo, stroke: C.nuevo, sw: 2 });
  s += texto(276, 692, 'Propuesto (diseño, no implementado)', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });
  return svgBase(W, H, s);
}

// --- Diagrama de estados de la cita (propuesto) -----------------------------------------------------------

function figuraEstados() {
  const W = 780;
  const H = 536;
  let s = '';
  const bw = 140;
  const bh = 56;
  const col = [15, 220, 425, 630];
  const y1 = 100;
  const y2 = 280;
  const estado = (x, y, nombre, sub, { fill, stroke, sw = 2, nuevo = false }) =>
    rect(x, y, bw, bh, { fill, stroke, sw, rx: 10 }) +
    texto(x + bw / 2, y + 24, nombre, { size: FS + 0.5, peso: 'bold', fill: nuevo ? C.nuevoOscuro : C.oscuro, anchor: 'middle' }) +
    texto(x + bw / 2, y + 43, sub, { size: 14, fill: C.gris, anchor: 'middle' });
  const BLOQ = { fill: '#DCEFEC', stroke: C.primario };
  const NOBLOQ = { fill: C.externo, stroke: C.externoBorde };
  const FINAL = { fill: '#F3F4F6', stroke: C.grisClaro };

  s += estado(col[0], y1, 'PENDIENTE', 'no ocupa horario', NOBLOQ);
  s += estado(col[1], y1, 'CONFIRMADA', 'ocupa horario', BLOQ);
  s += estado(col[2], y1, 'EN_CURSO', 'ocupa horario', BLOQ);
  s += estado(col[3], y1, 'COMPLETADA', 'estado final', FINAL);
  s += estado(col[0], y2, 'RECHAZADA', 'final · nuevo', { fill: C.nuevoFondo, stroke: C.nuevo, sw: 2.6, nuevo: true });
  s += estado(col[1], y2, 'CANCELADA', 'estado final', FINAL);
  s += estado(col[2], y2, 'NO_ASISTIO', 'estado final', FINAL);

  // Entradas
  s += `<circle cx="85" cy="40" r="7" fill="${C.nuevo}"/>` + flecha([[85, 47], [85, y1]], { color: C.nuevo });
  s += insignia(85, 74, 'A', { fill: C.nuevo });
  s += `<circle cx="290" cy="40" r="7" fill="${C.nuevo}"/>` + flecha([[290, 47], [290, y1]], { color: C.nuevo });
  s += insignia(290, 74, 'B', { fill: C.nuevo });

  const cy = y1 + bh / 2;
  const T = (pts, n, bx, by, color = C.gris, fill = C.primario) => flecha(pts, { color, grosor: 2 }) + insignia(bx, by, n, { fill });
  s += T([[col[0] + bw, cy], [col[1], cy]], '1', 187, cy, C.nuevo, C.nuevo);
  s += T([[col[1] + bw, cy], [col[2], cy]], '5', 392, cy);
  s += T([[col[2] + bw, cy], [col[3], cy]], '7', 597, cy);
  s += T([[60, y1 + bh], [60, y2]], '2', 60, 218, C.nuevo, C.nuevo);
  s += T([[120, y1 + bh], [120, 218], [240, 218], [240, y2]], '3', 180, 218, C.nuevo, C.nuevo);
  s += T([[300, y1 + bh], [300, y2]], '4', 300, 218);
  s += T([[345, y1 + bh], [345, 248], [495, 248], [495, y2]], '6', 420, 248);

  // Leyenda de transiciones
  s += rect(10, 366, 760, 172, { fill: '#FAFCFC', stroke: C.borde, sw: 1.2, rx: 8 });
  const item = (x, y, n, fill, t) => insignia(x + 12, y - 5, n, { fill, r: 11 }) + texto(x + 30, y, t, { size: 14 });
  const G = C.nuevo;
  const T0 = C.primario;
  s += item(22, 392, 'A', G, 'El CLIENTE solicita: origen CLIENTE, estado PENDIENTE');
  s += item(22, 418, 'B', G, 'ADMIN o VET programa: origen CLINICA, CONFIRMADA');
  s += item(22, 444, '1', G, 'Aceptar: ADMIN o VET asignado; revalida el horario');
  s += item(22, 470, '2', G, 'Rechazar: ADMIN o VET asignado; motivo obligatorio');
  s += item(22, 496, '3', G, 'Cancelar la solicitud: solo CLIENTE, antes de la hora');
  s += item(395, 392, '4', T0, 'Cancelar: CLIENTE, ADMIN o VET, antes de la hora');
  s += item(395, 418, '5', T0, 'Iniciar: VET; presencial (virtual: iniciar-virtual)');
  s += item(395, 444, '6', T0, 'No asistió: ADMIN o VET, desde la hora de la cita');
  s += item(395, 470, '7', T0, 'Completar: VET asignado');
  s += texto(395, 506, 'Verde: nuevo o modificado respecto al sistema actual.', { size: 14, fill: C.nuevoOscuro, peso: 'bold' });
  s += texto(395, 526, 'Azul: sin cambios. Ámbar: la solicitud no bloquea.', { size: 14, fill: C.gris });
  return svgBase(W, H - 30, '<g transform="translate(0,-34)">' + s + '</g>');
}

// --- Diagrama de secuencia: dos solicitudes para el mismo hueco -------------------------------------------

function figuraSecuencia() {
  const W = 780;
  const X = { A: 70, B: 215, API: 395, BD: 585, V: 712 };
  const nombres = [['A', 'Cliente A'], ['B', 'Cliente B'], ['API', 'API'], ['BD', 'Base de datos'], ['V', 'Veterinario']];
  let cuerpo = '';
  let y = 62;
  let paso = 0;
  const marcas = []; // fragmentos de las líneas de vida (se dibujan primero)

  const msg = (de, a, lineas, { ret = false, nuevo = false, extra = 0 } = {}) => {
    const x1 = X[de];
    const x2 = X[a];
    const arr = Array.isArray(lineas) ? lineas : [lineas];
    const alto = 20 + (arr.length - 1) * 17 + extra;
    y += alto;
    paso += 1;
    const color = nuevo ? C.nuevo : C.gris;
    const xm = (x1 + x2) / 2;
    cuerpo += flecha([[x1, y], [x2, y]], { color, dash: ret ? '6,4' : undefined, grosor: 2 });
    arr.forEach((l, i) => {
      cuerpo += texto(xm, y - 7 - (arr.length - 1 - i) * 17, l, { halo: true, size: FS, anchor: 'middle', fill: nuevo ? C.nuevoOscuro : C.texto, peso: ret ? 'normal' : 'bold' });
    });
    cuerpo += insignia(14, y, paso, { fill: C.primario, r: 10 }).replace('font-size="14"', 'font-size="13"');
    y += 3;
  };
  const nota = (x, w, lineas, ancho = 0) => {
    const arr = Array.isArray(lineas) ? lineas : [lineas];
    const h = 14 + arr.length * 18;
    y += 12;
    cuerpo += rect(x, y, w, h, { fill: C.nuevoFondo, stroke: C.nuevo, sw: 1.5, rx: 6 });
    arr.forEach((l, i) => {
      cuerpo += texto(x + w / 2, y + 20 + i * 18, l, { size: 14, anchor: 'middle', fill: C.nuevoOscuro });
    });
    y += h + 6;
  };

  const inicio = y;
  msg('A', 'API', ['POST /citas · veterinario V, 10:00–10:30', '→ 201 PENDIENTE (no ocupa horario)']);
  msg('B', 'API', ['POST /citas · mismo veterinario y hueco', '→ 201 PENDIENTE (ambas se crean)']);
  msg('V', 'API', ['PATCH /citas/A/estado', '{ estado: CONFIRMADA }'], { nuevo: true });
  msg('API', 'BD', 'tx: candado + revalidar', { nuevo: true });
  msg('BD', 'API', 'libre; UPDATE A; COMMIT', { ret: true, nuevo: true });
  msg('API', 'V', '200 A queda CONFIRMADA', { ret: true });
  msg('V', 'API', ['PATCH /citas/B/estado', '{ estado: CONFIRMADA }'], { nuevo: true });
  msg('API', 'BD', 'tx: candado + revalidar', { nuevo: true });
  msg('BD', 'API', 'choca con A (CONFIRMADA)', { ret: true, nuevo: true });
  msg('API', 'V', ['409 HORARIO_NO_DISPONIBLE', 'B sigue PENDIENTE, «En conflicto»'], { ret: true, nuevo: true });
  msg('V', 'API', ['PATCH /citas/B/estado', '{ RECHAZADA, motivoRechazo } → 200']);
  const H = y + 14;

  // Cabeceras y líneas de vida
  let s = '';
  nombres.forEach(([k, t]) => {
    s += `<line x1="${X[k]}" y1="50" x2="${X[k]}" y2="${H - 10}" stroke="${C.grisClaro}" stroke-width="1.5" stroke-dasharray="4,4"/>`;
  });
  nombres.forEach(([k, t]) => {
    const ancho = 120;
    const esBD = k === 'BD';
    s += rect(X[k] - ancho / 2, 10, ancho, 40, { fill: esBD ? C.fondo : C.fondo, stroke: C.primario, sw: 2, rx: 8 });
    s += texto(X[k], 36, t, { size: FS + 0.5, peso: 'bold', fill: C.oscuro, anchor: 'middle' });
  });
  void inicio;
  void marcas;
  return svgBase(W, H, s + cuerpo);
}

// --- Bocetos de las tres plantillas de ficha ---------------------------------------------------------------

function figuraWireframes() {
  const W = 780;
  const H = 408;
  let s = '';
  const GR = '#E5E7EB';
  const GRB = '#9CA3AF';
  const OSC = '#6B7280';
  const bloque = (x, y, w, h, t, { fill = GR, tf = '#374151', peso = 'normal', size = 14, familia } = {}) =>
    rect(x, y, w, h, { fill, stroke: GRB, sw: 1.2, rx: 4 }) +
    (t ? texto(x + w / 2, y + h / 2 + 5, t, { size, fill: tf, anchor: 'middle', peso, familia }) : '');
  const barra = (x, y, w, h = 8) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${GRB}"/>`;

  const paneles = [
    { x: 10, titulo: 'CLASICA · «Consultorio»' },
    { x: 270, titulo: 'EDITORIAL · «Cercana»' },
    { x: 530, titulo: 'MOSAICO · «Panel»' },
  ];
  const PW = 240;
  const y0 = 40;
  const PH = 358;
  paneles.forEach((p) => {
    s += texto(p.x + PW / 2, 26, p.titulo, { size: FS + 0.5, peso: 'bold', fill: C.oscuro, anchor: 'middle' });
    s += rect(p.x, y0, PW, PH, { fill: '#FFFFFF', stroke: C.borde, sw: 2, rx: 10 });
  });

  // CLASICA: una columna, densidad media
  let x = 10 + 10;
  s += bloque(x, y0 + 10, 220, 50, 'Logo · nombre · contacto');
  s += bloque(x, y0 + 70, 220, 34, 'Especialidades (insignias)');
  s += bloque(x, y0 + 114, 220, 26, 'Servicios', { fill: '#D1D5DB', peso: 'bold' });
  for (let i = 0; i < 4; i += 1) {
    s += bloque(x, y0 + 144 + i * 30, 220, 26, '');
    s += `<rect x="${x + 8}" y="${y0 + 151 + i * 30}" width="12" height="12" rx="3" fill="${OSC}"/>` + barra(x + 28, y0 + 154 + i * 30, 110) + barra(x + 176, y0 + 154 + i * 30, 36);
  }
  s += bloque(x, y0 + 270, 220, 36, 'Reservar cita', { fill: OSC, tf: '#FFFFFF', peso: 'bold' });
  s += bloque(x, y0 + 314, 220, 34, 'Cómo llegar (mapa)');

  // EDITORIAL: cabecera a todo ancho, titulares serif, aire
  x = 270 + 10;
  s += rect(270 + 1, y0 + 1, PW - 2, 106, { fill: OSC, stroke: OSC, sw: 1, rx: 9 });
  s += rect(x + 6, y0 + 14, 54, 54, { fill: '#D1D5DB', stroke: '#FFFFFF', sw: 1.5, rx: 27 });
  s += texto(x + 33, y0 + 47, 'Logo', { size: 14, anchor: 'middle', fill: '#374151' });
  s += texto(x + 72, y0 + 38, 'Aa', { size: 30, fill: '#FFFFFF', familia: "Georgia, 'Times New Roman', serif" });
  s += texto(x + 72, y0 + 62, 'titular serif', { size: 14, fill: '#E5E7EB', italica: true });
  s += texto(x + 6, y0 + 92, 'Color de marca a todo ancho', { size: 14, fill: '#F3F4F6' });
  s += texto(x + 4, y0 + 134, 'En qué nos especializamos', { size: FS, peso: 'bold', fill: '#374151', familia: "Georgia, 'Times New Roman', serif" });
  s += barra(x + 4, y0 + 148, 200) + barra(x + 4, y0 + 162, 150);
  s += texto(x + 4, y0 + 196, 'Servicios (lista narrativa)', { size: FS, peso: 'bold', fill: '#374151', familia: "Georgia, 'Times New Roman', serif" });
  for (let i = 0; i < 3; i += 1) {
    s += barra(x + 4, y0 + 208 + i * 30, 130, 9) + barra(x + 4, y0 + 222 + i * 30, 196, 7);
  }
  s += bloque(270 + 1, y0 + PH - 54, PW - 2, 53, 'Reservar (barra fija en móvil)', { fill: OSC, tf: '#FFFFFF', peso: 'bold', size: 14 });

  // MOSAICO: bento + columna lateral fija
  x = 530 + 10;
  s += bloque(x, y0 + 10, 130, 56, 'Contacto');
  s += bloque(x, y0 + 74, 130, 78, 'Cómo llegar');
  s += bloque(x, y0 + 160, 130, 62, 'Especialidades');
  s += bloque(x, y0 + 230, 130, 118, '');
  s += texto(x + 65, y0 + 256, 'Servicios', { size: 14, anchor: 'middle', peso: 'bold', fill: '#374151' });
  s += texto(x + 65, y0 + 274, 'por etiqueta', { size: 14, anchor: 'middle', fill: '#374151' });
  s += barra(x + 12, y0 + 292, 106) + barra(x + 12, y0 + 308, 80) + barra(x + 12, y0 + 324, 94);
  s += bloque(x + 138, y0 + 10, 82, 82, 'Cifras', { size: 14 });
  s += texto(x + 179, y0 + 82, '00 · 00', { size: 13, anchor: 'middle', fill: OSC, familia: "Consolas, 'Courier New', monospace" });
  s += bloque(x + 138, y0 + 100, 82, 248, '', { fill: OSC });
  s += texto(x + 179, y0 + 210, 'Reserva', { size: 14, anchor: 'middle', peso: 'bold', fill: '#FFFFFF' });
  s += texto(x + 179, y0 + 228, '(columna', { size: 14, anchor: 'middle', fill: '#F3F4F6' });
  s += texto(x + 179, y0 + 246, 'fija)', { size: 14, anchor: 'middle', fill: '#F3F4F6' });
  return svgBase(W, H, s);
}

// --- Generación -------------------------------------------------------------------------------------------

const FIGURAS = {
  'er-antes': figuraERAntes,
  'er-despues': () => figuraER(true),
  'arquitectura-propuesta': figuraArquitectura,
  'estados-cita': figuraEstados,
  'secuencia-solicitudes': figuraSecuencia,
  wireframes: figuraWireframes,
};

const rutaPng = (clave) => path.join(CARPETA, `${clave}.png`);

/** Escribe los .svg y .png (2x) de todas las figuras y devuelve { clave: ruta del png }. */
function generarFiguras2() {
  const salida = {};
  Object.entries(FIGURAS).forEach(([clave, fn]) => {
    salida[clave] = guardar(clave, fn());
  });
  return salida;
}

module.exports = { generarFiguras2, rutaPng, FIGURAS };

if (require.main === module) {
  const r = generarFiguras2();
  console.log('Figuras de la sesión 2 generadas:');
  Object.values(r).forEach((p) => console.log(' -', p));
}
