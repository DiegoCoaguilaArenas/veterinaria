'use strict';

/**
 * Reglas de negocio PURAS de la historia clínica (sin Prisma, sin Express, sin env): reciben datos
 * y devuelven datos, por lo que se pueden probar sin base de datos.
 *
 * Las funciones de decisión devuelven { permitido: true } o
 * { permitido: false, status, code, mensaje }; el servicio lo traduce a AppError.
 */

const { ROLES } = require('../../constants/roles');
const { ESTADO_CITA } = require('../../constants/estados');
const { MS_POR_MIN } = require('../../utils/time');

// --- Constantes de negocio ----------------------------------------------------

// Estados de la cita en los que existe (o puede registrarse) una historia clínica.
const ESTADOS_CON_HISTORIA = Object.freeze([ESTADO_CITA.EN_CURSO, ESTADO_CITA.COMPLETADA]);
const VENTANA_EDICION_HORAS = 72; // la historia se puede editar durante 72 h desde que se registró
const MAX_TEXTO_HISTORIA = 5000; // tope de caracteres de diagnóstico, receta y observaciones

const MS_VENTANA_EDICION = VENTANA_EDICION_HORAS * 60 * MS_POR_MIN;

const aMs = (fecha) => (fecha instanceof Date ? fecha.getTime() : new Date(fecha).getTime());

const permitir = () => ({ permitido: true });
const denegar = (status, code, mensaje) => ({ permitido: false, status, code, mensaje });

// --- Plazo de edición ---------------------------------------------------------

/** Instante (ISO 8601) hasta el que se puede editar la historia: createdAt + 72 h (excluido). */
function editableHasta(historia) {
  return new Date(aMs(historia.createdAt) + MS_VENTANA_EDICION).toISOString();
}

// --- Decisiones ---------------------------------------------------------------

/**
 * ¿Puede `user` registrar la historia de `cita`? (la cita ya se verificó como de su clínica)
 * Orden del plan: rol (403) -> vet asignado (403) -> estado EN_CURSO/COMPLETADA (422).
 * La unicidad (409 HISTORIA_YA_EXISTE) la comprueba el servicio contra la BD.
 */
function puedeRegistrarHistoria({ cita, user }) {
  if (user.rol !== ROLES.VETERINARIO) {
    return denegar(403, 'ROL_NO_PERMITIDO', 'Solo el veterinario asignado puede registrar la historia clínica');
  }
  if (cita.veterinarioId !== user.id) {
    return denegar(403, 'NO_ES_VETERINARIO_ASIGNADO', 'No eres el veterinario asignado a esta cita');
  }
  if (!ESTADOS_CON_HISTORIA.includes(cita.estado)) {
    return denegar(
      422,
      'HISTORIA_NO_PERMITIDA',
      `La historia clínica solo se registra en citas ${ESTADOS_CON_HISTORIA.join(' o ')}`
    );
  }
  return permitir();
}

/**
 * ¿Puede `user` editar la historia de `cita`? Las mismas comprobaciones que al registrar, y luego:
 * sin historia (404) -> plazo: ahora >= historia.createdAt + 72 h (422). 72 h - 1 ms aún permite.
 */
function puedeEditarHistoria({ cita, historia, user, ahora = new Date() }) {
  const registro = puedeRegistrarHistoria({ cita, user });
  if (!registro.permitido) return registro;
  if (!historia) {
    return denegar(404, 'HISTORIA_NO_ENCONTRADA', 'La cita no tiene historia clínica registrada');
  }
  if (aMs(ahora) >= aMs(editableHasta(historia))) {
    return denegar(
      422,
      'HISTORIA_NO_EDITABLE',
      `La historia clínica solo se puede editar durante ${VENTANA_EDICION_HORAS} horas desde que se registró`
    );
  }
  return permitir();
}

/**
 * ¿Puede `user` ver la historia de `cita`? (el alcance por rol ya lo resolvió la consulta de la cita)
 *  - ADMIN_CLINICA y VETERINARIO: siempre.
 *  - CLIENTE: solo cuando la cita está COMPLETADA (antes es un borrador del veterinario).
 *  - SUPER_ADMIN (y cualquier otro rol): nunca, son datos sensibles.
 */
function puedeVerHistoria(user, cita) {
  switch (user.rol) {
    case ROLES.ADMIN_CLINICA:
    case ROLES.VETERINARIO:
      return true;
    case ROLES.CLIENTE:
      return cita.estado === ESTADO_CITA.COMPLETADA;
    default:
      return false;
  }
}

// --- Serialización ------------------------------------------------------------

/** Forma pública de una historia: exactamente estos 8 campos. */
function serializeHistoria(historia) {
  return {
    id: historia.id,
    citaId: historia.citaId,
    diagnostico: historia.diagnostico,
    receta: historia.receta,
    observaciones: historia.observaciones,
    createdAt: historia.createdAt,
    updatedAt: historia.updatedAt,
    editableHasta: editableHasta(historia),
  };
}

/** Entrada del historial de una mascota: la historia más un resumen de su cita. */
function serializeEntradaHistorial(historia) {
  const { cita } = historia;
  return {
    ...serializeHistoria(historia),
    cita: {
      id: cita.id,
      fechaHora: cita.fechaHora,
      estado: cita.estado,
      clinica: { id: cita.clinica.id, nombre: cita.clinica.nombre },
      servicio: { id: cita.servicio.id, nombre: cita.servicio.nombre, nombreIcono: cita.servicio.nombreIcono },
      veterinario: { id: cita.veterinario.id, nombre: cita.veterinario.nombre },
    },
  };
}

module.exports = {
  // constantes
  ESTADOS_CON_HISTORIA,
  VENTANA_EDICION_HORAS,
  MAX_TEXTO_HISTORIA,
  // plazo
  editableHasta,
  // decisiones
  puedeRegistrarHistoria,
  puedeEditarHistoria,
  puedeVerHistoria,
  // serialización
  serializeHistoria,
  serializeEntradaHistorial,
};
