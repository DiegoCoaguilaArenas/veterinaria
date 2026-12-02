'use strict';

/**
 * capturar-pantallas.js — captura todas las pantallas del frontend con Chrome (headless, protocolo CDP, sin dependencias).
 * Requiere la API simulada (puerto 3100) y `npm run dev:fake` del frontend (puerto 5173), con los datos de ejemplo cargados.
 * Se ejecuta desde la RAÍZ del proyecto. BORRA y recrea docs/capturas-frontend/{publico,cliente,admin,veterinario,superadmin}.
 * Deja _indice.json, que lee generar-leeme.js. Usa solo cuentas de demostración de la API simulada, en localhost.
 */

// Captura las pantallas del frontend (modo fake) con Chrome headless y el protocolo CDP (sin dependencias).
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const FRONT = 'http://localhost:5173';
const API = 'http://localhost:3100/api';
const SALIDA = path.resolve('docs/capturas-frontend');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PERFIL = path.join(process.env.TEMP, 'chrome-capturas-perfil');
const PUERTO = 9333;
const PASS = 'Demo1234';

const VISTAS = [
  { nombre: 'escritorio', ancho: 1440, alto: 900, movil: false },
  { nombre: 'movil', ancho: 390, alto: 844, movil: true },
];

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(ruta, { metodo = 'GET', token, cuerpo } = {}) {
  const r = await fetch(API + ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  const j = await r.json();
  if (!j.success) throw new Error(`${metodo} ${ruta}: ${JSON.stringify(j).slice(0, 200)}`);
  return j.data;
}

async function sesion(email) {
  const d = await api('/auth/login', { metodo: 'POST', cuerpo: { email, password: PASS } });
  return { token: d.token, usuario: d.usuario };
}

class Cdp {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pend = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pend.has(m.id)) { const { ok, ko } = this.pend.get(m.id); this.pend.delete(m.id); m.error ? ko(new Error(m.error.message)) : ok(m.result); }
    };
  }
  enviar(metodo, params = {}) {
    const id = ++this.id;
    return new Promise((ok, ko) => { this.pend.set(id, { ok, ko }); this.ws.send(JSON.stringify({ id, method: metodo, params })); });
  }
}

async function conectar() {
  for (let i = 0; i < 40; i++) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${PUERTO}/json/list`)).json();
      const pag = lista.find((t) => t.type === 'page');
      if (pag) {
        const ws = new WebSocket(pag.webSocketDebuggerUrl);
        await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
        return new Cdp(ws);
      }
    } catch { /* aún no arranca */ }
    await dormir(500);
  }
  throw new Error('Chrome no respondió');
}

async function main() {
  fs.rmSync(SALIDA, { recursive: true, force: true });
  fs.mkdirSync(SALIDA, { recursive: true });

  // Sesiones (cuentas de demostración de la API simulada, solo en localhost)
  const S = {
    publico: null,
    cliente: await sesion('cliente@vetsaas.test'),
    admin: await sesion('admin.patitas@vetsaas.test'),
    veterinario: await sesion('vet1.patitas@vetsaas.test'),
    superadmin: await sesion('superadmin@vetsaas.test'),
  };

  // Identificadores reales para las rutas con parámetros
  const adop = await api('/public/adopciones').catch(() => null);
  const idAdopcion = adop && (adop.items || adop)[0] ? (adop.items || adop)[0].id : null;
  const masc = await api('/mascotas', { token: S.cliente.token }).catch(() => null);
  const idMascota = masc && (masc.items || masc)[0] ? (masc.items || masc)[0].id : null;

  const rutas = {
    publico: [
      ['buscador', '/'], ['adopcion-catalogo', '/adopcion'], ...(idAdopcion ? [['adopcion-detalle', `/adopcion/${idAdopcion}`]] : []),
      ['login', '/login'], ['registro', '/registro'],
      ['ficha-clasica-info', '/c/patitas-felices'], ['ficha-clasica-tienda', '/c/patitas-felices/tienda'],
      ['ficha-clasica-adopcion', '/c/patitas-felices/adopcion'], ['ficha-clasica-consejos', '/c/patitas-felices/consejos'],
      ['ficha-editorial-info', '/c/wasi-mascotas'], ['ficha-editorial-tienda', '/c/wasi-mascotas/tienda'],
      ['ficha-editorial-adopcion', '/c/wasi-mascotas/adopcion'], ['ficha-editorial-consejos', '/c/wasi-mascotas/consejos'],
      ['no-encontrado', '/esta-ruta-no-existe'],
    ],
    cliente: [
      ['reservar', '/c/patitas-felices/reservar'],
      ['mis-citas', '/cuenta/citas'], ['mis-mascotas', '/cuenta/mascotas'],
      ...(idMascota ? [['historial-mascota', `/cuenta/mascotas/${idMascota}/historial`]] : []),
      ['mis-pedidos', '/cuenta/pedidos'], ['mis-solicitudes-adopcion', '/cuenta/adopciones'],
      ['favoritos', '/cuenta/favoritos'], ['cambiar-password', '/cuenta/password'],
    ],
    admin: [
      ['dashboard', '/panel'], ['agenda', '/panel/agenda'], ['horario', '/panel/horario'], ['recomendaciones', '/panel/recomendaciones'],
      ['solicitudes-cita', '/panel/solicitudes'], ['citas', '/panel/citas'], ['servicios', '/panel/servicios'],
      ['productos', '/panel/productos'], ['pedidos', '/panel/pedidos'], ['adopciones', '/panel/adopciones'],
      ['solicitudes-adopcion', '/panel/solicitudes-adopcion'], ['equipo', '/panel/equipo'], ['marca', '/panel/marca'],
      ['cambiar-password', '/panel/password'],
    ],
    veterinario: [
      ['dashboard', '/panel'], ['agenda', '/panel/agenda'], ['horario', '/panel/horario'], ['recomendaciones', '/panel/recomendaciones'],
      ['solicitudes-cita', '/panel/solicitudes'],
    ],
    superadmin: [['clinicas', '/superadmin/clinicas']],
  };

  fs.rmSync(PERFIL, { recursive: true, force: true });
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${PERFIL}`, '--hide-scrollbars',
    '--no-first-run', '--disable-gpu', '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: 'ignore' });

  const cdp = await conectar();
  await cdp.enviar('Page.enable');
  await cdp.enviar('Network.enable');
  let scriptId = null;
  let total = 0;
  const fallos = [];
  const indice = [];

  async function capturar(rol, orden, nombre, ruta, vista) {
    await cdp.enviar('Emulation.setDeviceMetricsOverride', { width: vista.ancho, height: vista.alto, deviceScaleFactor: 1, mobile: vista.movil });
    await cdp.enviar('Page.navigate', { url: FRONT + ruta });
    await dormir(2800);
    // espera a que no haya indicadores de carga visibles (hasta 6 s)
    for (let i = 0; i < 12; i++) {
      const r = await cdp.enviar('Runtime.evaluate', { expression: `document.querySelectorAll('[role="status"], .animate-spin, [aria-busy="true"]').length`, returnByValue: true });
      if (!r.result.value) break;
      await dormir(500);
    }
    const alto = await cdp.enviar('Runtime.evaluate', { expression: 'Math.max(document.documentElement.scrollHeight, document.body.scrollHeight)', returnByValue: true });
    const h = Math.min(Math.max(alto.result.value, vista.alto), 6000);
    await cdp.enviar('Emulation.setDeviceMetricsOverride', { width: vista.ancho, height: h, deviceScaleFactor: 1, mobile: vista.movil });
    await dormir(400);
    const ubic = await cdp.enviar('Runtime.evaluate', { expression: 'location.pathname', returnByValue: true });
    const img = await cdp.enviar('Page.captureScreenshot', { format: 'png' });
    const dir = path.join(SALIDA, rol, vista.nombre);
    fs.mkdirSync(dir, { recursive: true });
    const archivo = `${String(orden).padStart(2, '0')}-${nombre}.png`;
    fs.writeFileSync(path.join(dir, archivo), Buffer.from(img.data, 'base64'));
    total++;
    if (ubic.result.value !== ruta.split('?')[0]) fallos.push(`${rol}/${vista.nombre}/${archivo}: pidió ${ruta} y terminó en ${ubic.result.value}`);
    return { rol, vista: vista.nombre, ruta, archivo: `${rol}/${vista.nombre}/${archivo}`, final: ubic.result.value };
  }

  for (const rol of Object.keys(rutas)) {
    if (scriptId) await cdp.enviar('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId });
    const s = S[rol];
    const fuente = s
      ? `try{localStorage.setItem('vetsaas_token',${JSON.stringify(s.token)});localStorage.setItem('vetsaas_usuario',${JSON.stringify(JSON.stringify(s.usuario))});}catch(e){}`
      : `try{localStorage.clear();}catch(e){}`;
    scriptId = (await cdp.enviar('Page.addScriptToEvaluateOnNewDocument', { source: fuente })).identifier;
    let orden = 0;
    for (const [nombre, ruta] of rutas[rol]) {
      orden++;
      for (const vista of VISTAS) {
        try { indice.push(await capturar(rol, orden, nombre, ruta, vista)); }
        catch (e) { fallos.push(`${rol}/${nombre}/${vista.nombre}: ${e.message}`); }
      }
    }
    console.log(`rol ${rol}: listo`);
  }

  // Plantilla MOSAICO: la API simulada no la trae; se cambia la marca de la clínica de prueba y se restaura.
  try {
    const marca0 = await api('/clinicas/mia', { token: S.admin.token });
    await api('/clinicas/mia/marca', { metodo: 'PUT', token: S.admin.token, cuerpo: { plantilla: 'MOSAICO' } });
    await cdp.enviar('Page.removeScriptToEvaluateOnNewDocument', { identifier: scriptId });
    scriptId = (await cdp.enviar('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.clear();}catch(e){}` })).identifier;
    let o = 0;
    for (const [n, r] of [['ficha-mosaico-info', '/c/patitas-felices'], ['ficha-mosaico-tienda', '/c/patitas-felices/tienda'], ['ficha-mosaico-adopcion', '/c/patitas-felices/adopcion'], ['ficha-mosaico-consejos', '/c/patitas-felices/consejos']]) {
      o++;
      for (const vista of VISTAS) indice.push(await capturar('publico', 20 + o, n, r, vista));
    }
    await api('/clinicas/mia/marca', { metodo: 'PUT', token: S.admin.token, cuerpo: { plantilla: marca0.plantilla || 'CLASICA' } });
  } catch (e) { fallos.push('MOSAICO: ' + e.message); }

  fs.writeFileSync(path.join(SALIDA, '_indice.json'), JSON.stringify(indice, null, 1));
  console.log(`capturas: ${total}; fallos: ${fallos.length}`);
  fallos.forEach((f) => console.log('  ' + f));
  try { await cdp.enviar('Browser.close'); } catch { /* ya cerrado */ }
  chrome.kill();
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
