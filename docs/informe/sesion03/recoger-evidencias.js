'use strict';

/**
 * recoger-evidencias.js — Sesión 3 (configuración del backend). Recoge evidencia REAL del backend en marcha
 * (respuestas HTTP, recarga con `node --watch`, estado de git) y la guarda en sesion03/evidencias.json, que lee
 * el documento. Requiere `npm run dev` en backend/ (puerto 3000) y se ejecuta desde la raíz del proyecto:
 *
 *   node docs/informe/sesion03/recoger-evidencias.js <ruta-del-log-de-npm-run-dev>
 *
 * No lee ningún .env ni imprime secretos.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE = 'http://localhost:3000';
const LOG = process.argv[2];
const SALIDA = path.join(__dirname, 'evidencias.json');
const sinColor = (t) => t.replace(/\x1b\[[0-9;]*m/g, '');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (cmd) => execSync(cmd, { encoding: 'utf8' }).trim();

async function llamar(ruta, { origen } = {}) {
  const res = await fetch(BASE + ruta, { headers: origen ? { Origin: origen } : {} });
  const texto = await res.text();
  let cuerpo = texto;
  try {
    cuerpo = JSON.stringify(JSON.parse(texto), null, 2);
  } catch {
    /* no es JSON */
  }
  const lineas = cuerpo.split('\n');
  const recortado = lineas.length > 22 ? [...lineas.slice(0, 22), '  ...'].join('\n') : cuerpo;
  return {
    ruta,
    estado: `${res.status} ${res.statusText}`.trim(),
    tipo: res.headers.get('content-type'),
    cors: res.headers.get('access-control-allow-origin'),
    cuerpo: recortado,
  };
}

(async () => {
  const ev = { fecha: new Date().toISOString(), node: process.version, npm: sh('npm -v') };

  ev.rutas = [];
  for (const r of ['/', '/api/health', '/api/public/etiquetas', '/api/productos', '/api/nope']) ev.rutas.push(await llamar(r));
  ev.cors = await llamar('/api/health', { origen: 'http://localhost:5173' });

  // Recarga automática: se "guarda" app.js sin modificarlo (solo cambia su fecha) y se lee lo que imprime node --watch.
  if (LOG && fs.existsSync(LOG)) {
    const antes = sinColor(fs.readFileSync(LOG, 'utf8')).split('\n').length;
    const app = path.resolve('backend/src/app.js');
    const ahora = new Date();
    fs.utimesSync(app, ahora, ahora);
    await dormir(4000);
    const despues = sinColor(fs.readFileSync(LOG, 'utf8')).split('\n');
    ev.recarga = despues.slice(antes - 1).filter((l) => l.trim()).slice(0, 8);
  }

  ev.git = {
    remoto: sh('git remote -v').split('\n')[0],
    commits: sh('git log --oneline -5').split('\n'),
    archivos: Number(sh('git ls-files | wc -l')),
    ignorados: sh('git check-ignore -v .env backend/.env frontend/.env').split('\n'),
  };
  ev.git.version = sh('git --version');
  ev.dependencias = JSON.parse(fs.readFileSync('backend/package.json', 'utf8'));

  // Integración continua: ejecuciones reales del workflow en GitHub (API pública, sin credenciales).
  try {
    const api = 'https://api.github.com/repos/DiegoCoaguilaArenas/veterinaria';
    const runs = (await (await fetch(`${api}/actions/runs?per_page=5`)).json()).workflow_runs || [];
    ev.ci = [];
    for (const r of runs) {
      const jobs = (await (await fetch(`${api}/actions/runs/${r.id}/jobs`)).json()).jobs || [];
      ev.ci.push({
        numero: r.run_number,
        commit: r.head_sha.slice(0, 7),
        estado: `${r.status}/${r.conclusion}`,
        url: r.html_url,
        jobs: jobs.map((j) => ({ nombre: j.name, resultado: j.conclusion, segundos: Math.round((new Date(j.completed_at) - new Date(j.started_at)) / 1000) })),
      });
    }
  } catch (e) {
    ev.ci = null;
    console.warn('No se pudo leer el CI de GitHub:', e.message);
  }

  fs.writeFileSync(SALIDA, JSON.stringify(ev, null, 2));
  console.log('evidencias guardadas en', SALIDA);
  console.log('recarga:', ev.recarga);
  console.log('ignorados:', ev.git.ignorados);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
