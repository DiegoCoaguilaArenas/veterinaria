'use strict';

/**
 * capturar-s5.js — Sesión 5. Capturas de Prisma Studio (lista de modelos y tabla de productos) con Chrome headless (CDP).
 * Requiere `npx prisma studio --browser none --port 5555` en backend/. Uso desde la raíz:
 *   node docs/informe/sesion05/capturar-s5.js
 * Solo abre el modelo Producto (nunca el de usuarios).
 */

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SALIDA = path.join(__dirname, 'capturas');
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PERFIL = path.join(process.env.TEMP, 'chrome-sesion05-perfil');
const PUERTO = 9337;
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
  const evaluar = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  const foto = async (archivo) => {
    const img = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SALIDA, archivo), Buffer.from(img.data, 'base64'));
    console.log('ok', archivo);
  };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://localhost:5555/' });
  await dormir(7000);
  await foto('studio-modelos.png');

  // Abre el modelo Producto: busca el elemento cuyo texto es exactamente «Producto» y hace clic en él.
  const clic = await evaluar(`(() => {
    const els = [...document.querySelectorAll('body *')].filter((e) => e.children.length === 0 && e.textContent.trim() === 'Producto');
    if (!els.length) return 'no encontrado';
    const r = els[0].getBoundingClientRect();
    return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
  })()`);
  console.log('modelo Producto:', clic);
  if (clic !== 'no encontrado') {
    const { x, y } = JSON.parse(clic);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    await dormir(6000);
    await foto('studio-productos.png');
  }
  try { await send('Browser.close'); } catch { /* ya cerrado */ }
  chrome.kill();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
