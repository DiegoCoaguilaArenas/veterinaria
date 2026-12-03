'use strict';

/**
 * capturar-s4.js — Sesión 4. Capturas automáticas con Chrome (headless, CDP, sin dependencias): Swagger UI (recurso
 * Servicios) y la página pública del repositorio. Requiere la API en marcha. Uso (desde la raíz):
 *   node docs/informe/sesion04/capturar-s4.js http://localhost:3100/api
 * Las capturas de la APP de Postman las toma una persona (ver capturas/LEEME.md).
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SALIDA = path.join(__dirname, 'capturas');
const API = process.argv[2] || 'http://localhost:3100/api';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PERFIL = path.join(process.env.TEMP, 'chrome-sesion04-perfil');
const PUERTO = 9336;
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  fs.mkdirSync(SALIDA, { recursive: true });
  const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PUERTO}`, `--user-data-dir=${PERFIL}`, '--hide-scrollbars', '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
  let ws;
  for (let i = 0; i < 40; i++) {
    try {
      const l = await (await fetch(`http://127.0.0.1:${PUERTO}/json/list`)).json();
      const p = l.find((t) => t.type === 'page');
      if (p) {
        ws = new WebSocket(p.webSocketDebuggerUrl);
        await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
        break;
      }
    } catch { /* aún no arranca */ }
    await dormir(500);
  }
  let id = 0;
  const pend = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((ok) => { const i = ++id; pend.set(i, ok); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluar = (expression) => send('Runtime.evaluate', { expression, returnByValue: true });
  const foto = async (archivo) => {
    const img = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SALIDA, archivo), Buffer.from(img.data, 'base64'));
    console.log('ok', archivo);
  };
  await send('Page.enable');

  // Swagger UI, desplazado al recurso «Servicios»
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${API}/docs` });
  await dormir(4500);
  const r = await evaluar(`(() => { const t = [...document.querySelectorAll('.opblock-tag')].find((e) => /^Servicios/.test(e.textContent.trim())); if (!t) return 'sin etiqueta'; t.scrollIntoView(); window.scrollBy(0, -10); return t.textContent.slice(0, 60); })()`);
  console.log('sección:', r.result.value);
  await dormir(800);
  await foto('swagger-servicios.png');

  // Repositorio en GitHub
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'https://github.com/DiegoCoaguilaArenas/veterinaria' });
  await dormir(5000);
  await foto('github.png');

  try { await send('Browser.close'); } catch { /* ya cerrado */ }
  chrome.kill();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
