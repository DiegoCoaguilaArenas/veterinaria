'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CLINICA, ESTADOS_BLOQUEANTES } = require('../../constants/estados');
const { ZONA_HORARIA } = require('../../constants/horario');
const { partesLocales, rangoDiaUTC, minutosDesdeInicioDia } = require('../../utils/zonaHoraria');
const rules = require('./disponibilidad.rules');
const { aInterno } = require('./disponibilidad.schema');

const vetNoEncontrado = () => new AppError(404, 'VETERINARIO_NO_ENCONTRADO', 'El veterinario no existe en tu clínica');

// Candado propio del horario de un veterinario: serializa dos guardados simultáneos (si no, ambos borrarían las
// filas del otro y se mezclarían). Es distinto del candado de citas (por id) para no frenar las reservas.
const bloquearHorario = (tx, veterinarioId) =>
  tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`horario:${veterinarioId}`}, 0))`;

const fechaAIso = (fecha) => fecha.toISOString().slice(0, 10);
const aFechaBd = (iso) => new Date(`${iso}T00:00:00.000Z`);

/** Horario guardado del veterinario como { semana, excepciones } con las horas en minutos (lo que usan las reglas). */
async function cargarHorario(clinicaId, veterinarioId) {
  const filas = await prisma.horarioVeterinario.findMany({
    where: { clinicaId, veterinarioId },
    orderBy: [{ fecha: 'asc' }, { diaSemana: 'asc' }, { inicioMin: 'asc' }],
  });
  return {
    semana: filas
      .filter((f) => f.diaSemana !== null)
      .map((f) => ({ diaSemana: f.diaSemana, inicioMin: f.inicioMin, finMin: f.finMin })),
    excepciones: filas
      .filter((f) => f.fecha !== null)
      .map((f) => ({ fecha: fechaAIso(f.fecha), libre: f.libre, inicioMin: f.inicioMin, finMin: f.finMin })),
  };
}

/** Horario como lo devuelve la API: semana ordenada por día y excepciones agrupadas por fecha (solo desde `desdeFecha`). */
function aRespuesta(veterinarioId, horario, desdeFecha) {
  const semana = [...horario.semana]
    .sort((a, b) => a.diaSemana - b.diaSemana || a.inicioMin - b.inicioMin)
    .map((b) => ({ diaSemana: b.diaSemana, ...rules.bloqueAApi(b) }));

  const porFecha = new Map();
  for (const e of horario.excepciones) {
    if (desdeFecha && e.fecha < desdeFecha) continue;
    if (!porFecha.has(e.fecha)) porFecha.set(e.fecha, { fecha: e.fecha, libre: false, bloques: [] });
    const dia = porFecha.get(e.fecha);
    if (e.libre) dia.libre = true;
    else dia.bloques.push(e);
  }
  const excepciones = [...porFecha.values()]
    .sort((a, b) => (a.fecha < b.fecha ? -1 : 1))
    .map((d) => ({ fecha: d.fecha, libre: d.libre, bloques: rules.ordenar(d.bloques).map(rules.bloqueAApi) }));

  return {
    veterinarioId,
    zonaHoraria: ZONA_HORARIA,
    definido: semana.length > 0 || excepciones.length > 0,
    semana,
    excepciones,
  };
}

/**
 * El ADMIN_CLINICA gestiona el horario de cualquier veterinario de SU clínica; el VETERINARIO solo el suyo
 * (otro id -> 403 HORARIO_AJENO). Un id de otra clínica, de un no veterinario o inexistente -> 404.
 */
async function resolverVeterinario(user, veterinarioId) {
  assertTenant(user.clinicaId);
  if (user.rol === ROLES.VETERINARIO && veterinarioId !== user.id) {
    throw new AppError(403, 'HORARIO_AJENO', 'Solo puedes gestionar tu propio horario');
  }
  const veterinario = await prisma.usuario.findFirst({
    where: { id: veterinarioId, clinicaId: user.clinicaId, rol: ROLES.VETERINARIO },
    select: { id: true },
  });
  if (!veterinario) throw vetNoEncontrado();
  return veterinario.id;
}

/** GET /api/disponibilidad/veterinarios/:id — semana tipo y excepciones desde hoy (las pasadas ya no importan). */
async function obtener(user, veterinarioId) {
  const id = await resolverVeterinario(user, veterinarioId);
  const horario = await cargarHorario(user.clinicaId, id);
  return aRespuesta(id, horario, partesLocales(new Date(), ZONA_HORARIA).fecha);
}

/**
 * PUT /api/disponibilidad/veterinarios/:id — REEMPLAZA el horario completo (semana tipo y excepciones) en una
 * transacción bajo el candado del veterinario. Las excepciones no pueden ser de una fecha pasada. Las citas ya
 * existentes fuera del nuevo horario NO se cancelan ni se tocan.
 */
async function guardar(user, veterinarioId, body) {
  const id = await resolverVeterinario(user, veterinarioId);

  const hoy = partesLocales(new Date(), ZONA_HORARIA).fecha;
  const pasadas = body.excepciones
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.fecha < hoy)
    .map(({ i }) => ({ campo: `excepciones.${i}.fecha`, mensaje: 'La fecha no puede ser anterior a hoy' }));
  if (pasadas.length > 0) throw new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', pasadas);

  const clinicaId = user.clinicaId;
  const filas = [
    ...body.semana.map((b) => ({ clinicaId, veterinarioId: id, diaSemana: b.diaSemana, ...aInterno(b) })),
    ...body.excepciones.flatMap((e) =>
      e.libre
        ? [{ clinicaId, veterinarioId: id, fecha: aFechaBd(e.fecha), libre: true }]
        : e.bloques.map((b) => ({ clinicaId, veterinarioId: id, fecha: aFechaBd(e.fecha), ...aInterno(b) }))
    ),
  ];

  await prisma.$transaction(
    async (tx) => {
      await bloquearHorario(tx, id);
      await tx.horarioVeterinario.deleteMany({ where: { clinicaId, veterinarioId: id } });
      for (const data of filas) await tx.horarioVeterinario.create({ data });
    },
    { maxWait: 5000, timeout: 15000 }
  );

  const horario = await cargarHorario(clinicaId, id);
  return aRespuesta(id, horario, hoy);
}

/** Bloques aplicables a la fecha local (null = sin restricción), cargando el horario guardado. */
async function bloquesDeLaFecha(clinicaId, veterinarioId, fecha, diaSemana) {
  const horario = await cargarHorario(clinicaId, veterinarioId);
  return rules.horarioDelDia(horario, fecha, diaSemana);
}

/**
 * ¿La cita [fechaHora, fechaFin) cae dentro del horario del veterinario? Sin horario definido para ese día,
 * siempre true. La usa la creación de citas para decidir (solo el CLIENTE queda sujeto al horario).
 */
async function estaDentroDeHorario(clinicaId, veterinarioId, fechaHora, fechaFin) {
  const { fecha, minutos, diaSemana } = partesLocales(fechaHora, ZONA_HORARIA);
  const bloques = await bloquesDeLaFecha(clinicaId, veterinarioId, fecha, diaSemana);
  const duracionMin = Math.round((new Date(fechaFin).getTime() - new Date(fechaHora).getTime()) / 60000);
  return rules.citaDentroDeHorario(bloques, minutos, duracionMin);
}

/**
 * GET /api/public/clinicas/:clinicaId/veterinarios/:id/disponibilidad?fecha= (sin autenticación).
 * Devuelve para ese día local: si hay restricción, los bloques de atención y los tramos ya ocupados por citas
 * CONFIRMADA / EN_CURSO (una solicitud PENDIENTE no ocupa). Clínica suspendida/inexistente y veterinario
 * inactivo o ajeno -> 404; no revela nada del paciente ni de la cita.
 */
async function disponibilidadPublica(clinicaId, veterinarioId, fecha) {
  const clinica = await prisma.clinica.findFirst({
    where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA },
    select: { id: true },
  });
  if (!clinica) throw new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');

  const veterinario = await prisma.usuario.findFirst({
    where: { id: veterinarioId, clinicaId, rol: ROLES.VETERINARIO, activo: true },
    select: { id: true },
  });
  if (!veterinario) throw vetNoEncontrado();

  const diaSemana = new Date(`${fecha}T00:00:00.000Z`).getUTCDay();
  const bloques = await bloquesDeLaFecha(clinicaId, veterinarioId, fecha, diaSemana);

  const { desde, hasta } = rangoDiaUTC(fecha, ZONA_HORARIA);
  const citas = await prisma.cita.findMany({
    where: {
      clinicaId,
      veterinarioId,
      estado: { in: [...ESTADOS_BLOQUEANTES] },
      fechaHora: { lt: hasta },
      fechaFin: { gt: desde },
    },
    select: { fechaHora: true, fechaFin: true },
    orderBy: { fechaHora: 'asc' },
  });
  const ocupados = citas.map((c) =>
    rules.bloqueAApi({
      inicioMin: Math.max(0, minutosDesdeInicioDia(c.fechaHora, fecha, ZONA_HORARIA)),
      finMin: Math.min(24 * 60, minutosDesdeInicioDia(c.fechaFin, fecha, ZONA_HORARIA)),
    })
  );

  return {
    fecha,
    zonaHoraria: ZONA_HORARIA,
    restringido: bloques !== null,
    bloques: (bloques ?? []).map(rules.bloqueAApi),
    ocupados,
  };
}

module.exports = { obtener, guardar, disponibilidadPublica, estaDentroDeHorario, cargarHorario };
