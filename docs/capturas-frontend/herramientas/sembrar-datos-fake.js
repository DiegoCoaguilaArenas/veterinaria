'use strict';

/**
 * sembrar-datos-fake.js — carga datos de ejemplo en la API SIMULADA (memoria, puerto 3100): las 14 recomendaciones del seed,
 * el horario de los veterinarios de Patitas Felices y 2 solicitudes de cita del cliente. No toca ninguna base real.
 * Se ejecuta desde la RAÍZ del proyecto. Sus citas de ejemplo suelen fallar porque las fechas están en el pasado: usa
 * sembrar-citas-fake.js con fechas futuras.
 */

// Carga datos de ejemplo en la API SIMULADA (memoria, puerto 3100) para que las capturas no salgan vacías.
// No toca ninguna base real.
const { RECOMENDACIONES_POR_CLINICA } = require(require('path').resolve('backend/prisma/datos-recomendaciones.js'));
const A = 'http://localhost:3100/api';
const PASS = 'Demo1234';

async function j(ruta, { m = 'GET', t, b } = {}) {
  const r = await fetch(A + ruta, { method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: b ? JSON.stringify(b) : undefined });
  const x = await r.json();
  return { ok: x.success, data: x.data, err: x.error, msg: x.message };
}
const lista = (d) => (Array.isArray(d) ? d : d && (d.items || d.data) ? d.items || d.data : []);
async function login(email) { const r = await j('/auth/login', { m: 'POST', b: { email, password: PASS } }); if (!r.ok) throw new Error('login ' + email); return r.data; }

(async () => {
  let creadas = { reco: 0, citas: 0, horarios: 0, solicitudes: 0 };
  // --- recomendaciones (las mismas del seed) ---
  for (const [slug, lis] of Object.entries(RECOMENDACIONES_POR_CLINICA)) {
    const corto = slug === 'patitas-felices' ? 'patitas' : 'wasi';
    const vets = [await login(`vet1.${corto}@vetsaas.test`), await login(`vet2.${corto}@vetsaas.test`)];
    for (const r of lis) {
      const { autor, ...cuerpo } = r;
      const res = await j('/recomendaciones', { m: 'POST', t: vets[autor].token, b: cuerpo });
      if (res.ok) creadas.reco++; else console.log('reco', res.err && res.err.code, res.msg);
    }
  }

  // --- horarios + citas de la clínica Patitas ---
  const admin = await login('admin.patitas@vetsaas.test');
  const vets = lista((await j('/veterinarios', { t: admin.token })).data);
  const servicios = lista((await j('/servicios', { t: admin.token })).data);
  const pacientes = lista((await j('/pacientes', { t: admin.token })).data);
  console.log('vets', vets.length, 'servicios', servicios.length, 'pacientes', pacientes.length);
  const semana = [];
  for (const d of [1, 2, 3, 4, 5]) { semana.push({ diaSemana: d, inicio: '08:00', fin: '13:00' }, { diaSemana: d, inicio: '15:00', fin: '19:00' }); }
  semana.push({ diaSemana: 6, inicio: '09:00', fin: '13:00' });
  for (const v of vets) {
    const r = await j(`/disponibilidad/veterinarios/${v.id}`, { m: 'PUT', t: admin.token, b: { semana, excepciones: [{ fecha: '2026-12-08', libre: true, bloques: [] }] } });
    if (r.ok) creadas.horarios++; else console.log('horario', r.err && r.err.code, r.msg);
  }
  const plan = [
    ['2026-12-01T09:00:00-05:00', 0, 2], ['2026-12-01T10:30:00-05:00', 1, 0], ['2026-12-01T16:00:00-05:00', 0, 1],
    ['2026-12-02T08:30:00-05:00', 1, 3], ['2026-12-02T11:00:00-05:00', 0, 0], ['2026-12-03T09:30:00-05:00', 1, 4],
    ['2026-12-03T15:30:00-05:00', 0, 5 % servicios.length], ['2026-12-04T10:00:00-05:00', 1, 2], ['2026-12-05T09:30:00-05:00', 0, 1],
  ];
  const idsCitas = [];
  let k = 0;
  for (const [fh, iv, is] of plan) {
    const pac = pacientes[k % Math.max(pacientes.length, 1)];
    k++;
    if (!pac || !vets[iv % vets.length] || !servicios[is % servicios.length]) continue;
    const r = await j('/citas', { m: 'POST', t: admin.token, b: { veterinarioId: vets[iv % vets.length].id, mascotaId: pac.id, servicioId: servicios[is % servicios.length].id, fechaHora: fh, motivo: 'Control general' } });
    if (r.ok) { creadas.citas++; idsCitas.push(r.data.id); } else console.log('cita', r.err && r.err.code, r.msg);
  }
  // un par de estados distintos
  if (idsCitas[0]) console.log('cancelar', (await j(`/citas/${idsCitas[0]}/estado`, { m: 'PATCH', t: admin.token, b: { estado: 'CANCELADA', motivo: 'El cliente avisó que no podrá asistir' } })).err);

  // --- solicitudes del cliente (bandeja de solicitudes) ---
  const cliente = await login('cliente@vetsaas.test');
  const clin = (await j('/public/clinicas/patitas-felices')).data;
  const misMasc = lista((await j('/mascotas', { t: cliente.token })).data);
  const vetsPub = lista((await j(`/public/clinicas/${clin.id}/veterinarios`)).data);
  const sol = [['2026-12-02T16:00:00-05:00', 0, 1], ['2026-12-03T11:00:00-05:00', 1, 2]];
  for (const [fh, iv, is] of sol) {
    if (!misMasc[0] || !vetsPub[iv % vetsPub.length]) continue;
    const r = await j('/citas', { m: 'POST', t: cliente.token, b: { clinicaId: clin.id, veterinarioId: vetsPub[iv % vetsPub.length].id, mascotaId: misMasc[0].id, servicioId: servicios[is % servicios.length].id, fechaHora: fh, motivo: 'Mi mascota necesita revisión' } });
    if (r.ok) creadas.solicitudes++; else console.log('solicitud', r.err && r.err.code, r.msg);
  }
  console.log(JSON.stringify(creadas));
})().catch((e) => { console.error(e); process.exit(1); });
