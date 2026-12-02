'use strict';

/**
 * capturar.js — Sesión 3. Captura con Chrome (headless, protocolo CDP, sin dependencias) las pantallas que sirven de
 * evidencia: respuestas de la API en el navegador, Swagger UI y la página pública del repositorio en GitHub.
 * Requiere `npm run dev` en backend/ (puerto 3000). Se ejecuta desde la raíz del proyecto:
 *
 *   node docs/informe/sesion03/capturar.js
 *
 * Deja los PNG en sesion03/capturas/. Solo visita localhost y la página pública del repositorio.
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SALIDA = path.join(__dirname, 'capturas');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PERFIL = path.join(process.env.TEMP, 'chrome-sesion03-perfil');
const PUERTO = 9334;

const CAPTURAS = [
  { archivo: '01-bienvenida.png', url: 'http://localhost:3000/', ancho: 1000, alto: 110 },
  { archivo: '02-salud.png', url: 'http://localhost:3000/api/health', ancho: 1000, alto: 110 },
  { archivo: '03-ruta-publica-etiquetas.png', url: 'http://localhost:3000/api/public/etiquetas', ancho: 1000, alto: 430, formatear: true },
  { archivo: '04-ruta-protegida-401.png', url: 'http://localhost:3000/api/productos', ancho: 1000, alto: 110 },
  { archivo: '05-ruta-inexistente-404.png', url: 'http://localhost:3000/api/nope', ancho: 1000, alto: 110 },
  { archivo: '06-swagger.png', url: 'http://localhost:3000/api/docs', ancho: 1280, alto: 800, espera: 3500 },
  { archivo: '07-github.png', url: 'https://github.com/DiegoCoaguilaArenas/veterinaria', ancho: 1280, alto: 1000, espera: 4500 },
];

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pend = new Map();
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && this.pend.has(m.id)) {
        const { ok, ko } = this.pend.get(m.id);
        this.pend.delete(m.id);
        m.error ? ko(new Error(m.error.message)) : ok(m.result);
      }
    };
  }
  enviar(metodo, params = {}) {
    const id = ++this.id;
    return new Promise((ok, ko) => {
      this.pend.set(id, { ok, ko });
      this.ws.send(JSON.stringify({ id, method: metodo, params }));
    });
  }
}

async function conectar() {
  for (let i = 0; i < 40; i++) {
    try {
      const lista = await (await fetch(`http://127.0.0.1:${PUERTO}/json/list`)).json();
      const pag = lista.find((t) => t.type === 'page');
      if (pag) {
        const ws = new WebSocket(pag.webSocketDebuggerUrl);
        await new Promise((ok, ko) => {
          ws.onopen = ok;
          ws.onerror = ko;
        });
        return new Cdp(ws);
      }
    } catch {
      /* aún no arranca */
    }
    await dormir(500);
  }
  throw new Error('Chrome no respondió');
}

(async () => {
  fs.mkdirSync(SALIDA, { recursive: true });
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${PERFIL}`, '--hide-scrollbars',
    '--no-first-run', '--disable-gpu', '--force-device-scale-factor=1', 'about:blank',
  ], { stdio: 'ignore' });

  const cdp = await conectar();
  await cdp.enviar('Page.enable');
  let n = 0;
  for (const c of CAPTURAS) {
    await cdp.enviar('Emulation.setDeviceMetricsOverride', { width: c.ancho, height: c.alto, deviceScaleFactor: 1, mobile: false });
    await cdp.enviar('Page.navigate', { url: c.url });
    await dormir(c.espera || 1800);
    if (c.formatear) {
      // El navegador muestra el JSON en una sola línea; se muestra con sangría (JSON.stringify), sin cambiar su contenido.
      await cdp.enviar('Runtime.evaluate', {
        expression: `(() => { const pre = document.querySelector('pre'); if (pre) { try { pre.textContent = JSON.stringify(JSON.parse(pre.textContent), null, 2).split('\\n').slice(0, 24).join('\\n') + '\\n  ...'; } catch (e) {} } })()`,
      });
    }
    const img = await cdp.enviar('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SALIDA, c.archivo), Buffer.from(img.data, 'base64'));
    n++;
    console.log('ok', c.archivo);
  }
  try {
    await cdp.enviar('Browser.close');
  } catch {
    /* ya cerrado */
  }
  chrome.kill();
  console.log(`capturas: ${n}`);
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
