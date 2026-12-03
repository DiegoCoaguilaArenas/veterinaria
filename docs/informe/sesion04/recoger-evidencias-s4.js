'use strict';

/**
 * recoger-evidencias-s4.js — Sesión 4. Ejecuta la colección de la sesión con Newman (el motor de Postman) y guarda los
 * resultados REALES (método, URL, estado, cuerpo, aserciones) y la matriz de endpoints del spec OpenAPI en
 * sesion04/evidencias.json. Requiere la API en marcha; desde la raíz del proyecto:
 *
 *   node docs/informe/sesion04/recoger-evidencias-s4.js http://localhost:3100/api     (API simulada: npm run postman:fake)
 *
 * Los tokens JWT se sustituyen por «…» antes de guardar.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const RAIZ = path.resolve(__dirname, '../../..');
const newman = require(path.join(RAIZ, 'backend/node_modules/newman'));
const BASE = process.argv[2] || 'http://localhost:3100/api';
const DIR = path.join(__dirname, 'postman');

const sinTokens = (t) => t.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '…');
const sh = (c) => execSync(c, { encoding: 'utf8', cwd: RAIZ }).trim();

function ejecutar() {
  return new Promise((resolve, reject) => {
    newman.run(
      {
        collection: path.join(DIR, 'Clinipet-Sesion4.postman_collection.json'),
        environment: path.join(DIR, 'Clinipet-Sesion4.postman_environment.json'),
        envVar: [{ key: 'baseUrl', value: BASE }],
        reporters: [],
      },
      (error, resumen) => (error ? reject(error) : resolve(resumen))
    );
  });
}

(async () => {
  const resumen = await ejecutar();
  const peticiones = resumen.run.executions.map((e) => {
    let cuerpo = e.response && e.response.stream ? e.response.stream.toString('utf8') : '';
    try {
      cuerpo = JSON.stringify(JSON.parse(cuerpo), null, 2);
    } catch {
      /* sin cuerpo o no es JSON */
    }
    return {
      nombre: e.item.name,
      metodo: e.request.method,
      ruta: e.request.url.toString().replace(BASE, ''),
      envio: e.request.body && e.request.body.raw ? sinTokens(e.request.body.raw) : null,
      estado: e.response ? e.response.code : null,
      textoEstado: e.response ? e.response.status : null,
      cuerpo: sinTokens(cuerpo),
      aserciones: (e.assertions || []).map((a) => ({ nombre: a.assertion, ok: !a.error })),
    };
  });

  const spec = await (await fetch(`${BASE}/docs.json`)).json();
  const endpoints = [];
  for (const [ruta, ops] of Object.entries(spec.paths)) {
    for (const [metodo, op] of Object.entries(ops)) {
      if (!['get', 'post', 'put', 'patch', 'delete'].includes(metodo)) continue;
      const publico = Array.isArray(op.security) && op.security.length === 0;
      endpoints.push({ etiqueta: (op.tags || ['Otros'])[0], metodo: metodo.toUpperCase(), ruta: `/api${ruta}`, resumen: op.summary || '', publico, roles: op['x-roles'] || null });
    }
  }

  const s = resumen.run.stats;
  const evidencias = {
    fecha: new Date().toISOString(),
    base: BASE,
    node: process.version,
    totales: { peticiones: s.requests.total, aserciones: s.assertions.total, fallidas: s.assertions.failed },
    peticiones,
    endpoints,
    etiquetas: (spec.tags || []).map((t) => ({ nombre: t.name, descripcion: t.description || '' })),
    git: { remoto: sh('git remote -v').split('\n')[0], commits: sh('git log --oneline -5').split('\n') },
  };
  fs.writeFileSync(path.join(__dirname, 'evidencias.json'), JSON.stringify(evidencias, null, 2));
  console.log('totales:', evidencias.totales, '| endpoints:', endpoints.length);
  for (const p of peticiones) console.log(`${p.aserciones.every((a) => a.ok) ? 'ok  ' : 'FALLA'} ${p.estado} ${p.metodo.padEnd(6)} ${p.nombre}`);
  if (s.assertions.failed) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
