'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CITA } = require('../../constants/estados');
const { alcanceCitas, exigir } = require('../citas/cita.service');
const rules = require('./historia.rules');

const { serializeHistoria, serializeEntradaHistorial } = rules;

// Reglas del módulo:
//  - La historia pertenece a una cita (citaId único). No tiene clinicaId: su tenant es el de la cita.
//  - Escritura (POST/PUT): solo el veterinario asignado; la cita se busca SIEMPRE con
//    { id, clinicaId: tenantId }. Lectura: alcanceCitas(user) (el cliente solo con la cita COMPLETADA).
//  - Lo que el usuario no puede ver responde 404, no 403.

const citaNoEncontrada = () => new AppError(404, 'CITA_NO_ENCONTRADA', 'La cita no existe');
const historiaNoEncontrada = () => new AppError(404, 'HISTORIA_NO_ENCONTRADA', 'La cita no tiene historia clínica registrada');
const mascotaNoEncontrada = () => new AppError(404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe');
const yaExiste = () => new AppError(409, 'HISTORIA_YA_EXISTE', 'La cita ya tiene una historia clínica registrada');

/** Texto libre opcional: vacío o ausente -> null. */
const textoONull = (valor) => (valor && valor.length > 0 ? valor : null);

// Campos de la cita que necesitan las reglas.
const CITA_REGLAS = { id: true, veterinarioId: true, estado: true };

// Resumen de la cita que acompaña a cada entrada del historial.
const CITA_HISTORIAL = {
  select: {
    id: true,
    fechaHora: true,
    estado: true,
    clinica: { select: { id: true, nombre: true } },
    servicio: { select: { id: true, nombre: true, nombreIcono: true } },
    veterinario: { select: { id: true, nombre: true } },
  },
};

/** Cita de la clínica del veterinario (escritura): otra clínica o inexistente -> 404. */
async function citaDeLaClinica(tenantId, citaId) {
  const cita = await prisma.cita.findFirst({ where: { id: citaId, clinicaId: tenantId }, select: CITA_REGLAS });
  if (!cita) throw citaNoEncontrada();
  return cita;
}

/** Historia de la cita o 404. */
async function buscarHistoria(citaId) {
  const historia = await prisma.historiaClinica.findUnique({ where: { citaId } });
  if (!historia) throw historiaNoEncontrada();
  return historia;
}

/** GET /api/citas/:id/historia — alcance por rol; el CLIENTE solo la ve con la cita COMPLETADA. */
async function obtener(user, citaId) {
  const cita = await prisma.cita.findFirst({
    where: { AND: [{ id: citaId }, alcanceCitas(user)] },
    select: CITA_REGLAS,
  });
  if (!cita) throw citaNoEncontrada();
  if (!rules.puedeVerHistoria(user, cita)) throw historiaNoEncontrada();
  return serializeHistoria(await buscarHistoria(citaId));
}

/**
 * POST /api/citas/:id/historia. Orden del plan: cita de la clínica (404) -> rol (403) ->
 * veterinario asignado (403) -> estado EN_CURSO/COMPLETADA (422) -> ya existe (409).
 */
async function crear(tenantId, user, citaId, datos) {
  assertTenant(tenantId);
  const cita = await citaDeLaClinica(tenantId, citaId);
  exigir(rules.puedeRegistrarHistoria({ cita, user }));

  const existente = await prisma.historiaClinica.findUnique({ where: { citaId }, select: { id: true } });
  if (existente) throw yaExiste();

  try {
    const historia = await prisma.historiaClinica.create({
      data: {
        citaId,
        diagnostico: datos.diagnostico,
        receta: textoONull(datos.receta),
        observaciones: textoONull(datos.observaciones),
      },
    });
    return serializeHistoria(historia);
  } catch (err) {
    // Dos registros simultáneos: la restricción única de citaId deja pasar solo al primero.
    if (err.code === 'P2002') throw yaExiste();
    throw err;
  }
}

/**
 * PUT /api/citas/:id/historia (reemplazo: lo omitido o vacío queda en null). Mismas comprobaciones
 * que al crear; luego historia inexistente (404) y plazo de 72 h desde historia.createdAt (422).
 */
async function actualizar(tenantId, user, citaId, datos) {
  assertTenant(tenantId);
  const cita = await citaDeLaClinica(tenantId, citaId);
  const historia = await prisma.historiaClinica.findUnique({ where: { citaId } });
  exigir(rules.puedeEditarHistoria({ cita, historia, user, ahora: new Date() }));

  const { count } = await prisma.historiaClinica.updateMany({
    where: { id: historia.id, citaId },
    data: {
      diagnostico: datos.diagnostico,
      receta: textoONull(datos.receta),
      observaciones: textoONull(datos.observaciones),
    },
  });
  if (count === 0) throw historiaNoEncontrada();
  return serializeHistoria(await buscarHistoria(citaId));
}

/**
 * GET /api/mascotas/:id/historial — historias de la mascota, la más reciente primero.
 *  - CLIENTE: la mascota debe ser suya (si no 404) y solo ve las historias de citas COMPLETADA.
 *  - Personal: la mascota debe tener alguna cita en su clínica (si no 404, como GET /mascotas/:id) y
 *    ve todas las historias de las citas de SU clínica (también las de otros veterinarios).
 */
async function historialMascota(user, mascotaId) {
  let filtroCita;
  if (user.rol === ROLES.CLIENTE) {
    const mascota = await prisma.mascota.findFirst({
      where: { id: mascotaId, usuarioId: user.id },
      select: { id: true },
    });
    if (!mascota) throw mascotaNoEncontrada();
    filtroCita = { mascotaId, estado: ESTADO_CITA.COMPLETADA };
  } else {
    const tenantId = assertTenant(user.clinicaId);
    const cita = await prisma.cita.findFirst({
      where: { mascotaId, clinicaId: tenantId },
      select: { id: true },
    });
    if (!cita) throw mascotaNoEncontrada();
    filtroCita = { mascotaId, clinicaId: tenantId };
  }

  const historias = await prisma.historiaClinica.findMany({
    where: { cita: filtroCita },
    include: { cita: CITA_HISTORIAL },
  });
  // Orden por la fecha de la cita (descendente) en JavaScript: Prisma/el fake no ordenan por relación.
  historias.sort((a, b) => new Date(b.cita.fechaHora).getTime() - new Date(a.cita.fechaHora).getTime());
  return historias.map(serializeEntradaHistorial);
}

module.exports = { obtener, crear, actualizar, historialMascota };
