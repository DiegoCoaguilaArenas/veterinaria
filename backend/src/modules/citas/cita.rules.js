'use strict';

/**
 * Reglas de negocio PURAS de las citas (sin Prisma, sin Express, sin env): reciben datos y
 * devuelven datos, por lo que se pueden probar sin base de datos.
 *
 * Las funciones de decisión devuelven { permitido: true } o
 * { permitido: false, status, code, mensaje }; el servicio lo traduce a AppError.
 */

const crypto = require('crypto');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CITA, ESTADOS_BLOQUEANTES, MODALIDAD, ORIGEN_CITA } = require('../../constants/estados');
const { MS_POR_MIN, addMinutes, addDays, semanaActualUTC } = require('../../utils/time');

// --- Constantes de negocio ----------------------------------------------------

const ANTELACION_MINIMA_MIN = 15; // la cita debe empezar dentro de más de 15 min
const MAX_DIAS_ADELANTE = 90; // no se reserva con más de 90 días de anticipación
const VENTANA_INICIO_VIRTUAL_MIN = 15; // el vet puede iniciar la sala desde 15 min antes
const MAX_RANGO_LISTADO_DIAS = 366; // tope del rango desde/hasta del listado
const MOTIVO_RECHAZO_MIN = 5; // motivoRechazo obligatorio al rechazar: de 5 a 500 caracteres
const MOTIVO_RECHAZO_MAX = 500;
const LIMITE_SOLICITUDES = 200; // máximo de solicitudes que devuelve la bandeja
const TELEMED_BASE_POR_DEFECTO = 'https://meet.jit.si';

// Roles que siempre ven el enlace de la reunión (el CLIENTE solo cuando la cita está EN_CURSO).
const ROLES_CON_ACCESO_AL_LINK = Object.freeze([ROLES.SUPER_ADMIN, ROLES.ADMIN_CLINICA, ROLES.VETERINARIO]);

const aMs = (fecha) => (fecha instanceof Date ? fecha.getTime() : new Date(fecha).getTime());

const permitir = () => ({ permitido: true });
const denegar = (status, code, mensaje) => ({ permitido: false, status, code, mensaje });

// --- Duración y solape --------------------------------------------------------

/** fechaFin = fechaHora + duracionMin (minutos). */
function calcularFin(fechaHora, duracionMin) {
  return addMinutes(fechaHora, duracionMin);
}

/**
 * ¿Chocan dos citas? Intervalos SEMIABIERTOS [fechaHora, fechaFin):
 *   a.fechaHora < b.fechaFin  Y  a.fechaFin > b.fechaHora
 * Por eso 10:00–10:30 y 10:30–11:00 NO chocan (una termina justo cuando empieza la otra).
 * Es la misma condición que usa la consulta de la transacción de creación.
 */
function haySolape(a, b) {
  return aMs(a.fechaHora) < aMs(b.fechaFin) && aMs(a.fechaFin) > aMs(b.fechaHora);
}

/** ¿Este estado ocupa el horario del veterinario? (solo CONFIRMADA y EN_CURSO: una solicitud PENDIENTE no lo ocupa) */
function bloqueaHorario(estado) {
  return ESTADOS_BLOQUEANTES.includes(estado);
}

/**
 * ¿Pasar de `actual` a `nuevo` hace que la cita EMPIECE a ocupar el horario? (p. ej. PENDIENTE -> CONFIRMADA).
 * Solo en ese caso hay que revalidar el solape bajo candado.
 */
function entraEnBloqueo(actual, nuevo) {
  return !bloqueaHorario(actual) && bloqueaHorario(nuevo);
}

/**
 * Marca qué solicitudes están EN CONFLICTO: las que se solapan con una cita que ya ocupa horario
 * (`ocupadas`: CONFIRMADA / EN_CURSO) o con OTRA solicitud, siempre del MISMO veterinario.
 * Es solo un aviso para la bandeja: no cambia ningún estado.
 *
 * @param {{ id: string, veterinarioId: string, fechaHora: Date|string, fechaFin: Date|string }[]} solicitudes
 * @param {{ id: string, veterinarioId: string, fechaHora: Date|string, fechaFin: Date|string }[]} ocupadas
 * @returns {Set<string>} ids de las solicitudes en conflicto.
 */
function marcarConflictos(solicitudes, ocupadas) {
  const enConflicto = new Set();
  const mismoVet = (a, b) => a.veterinarioId === b.veterinarioId;
  for (const s of solicitudes) {
    const choca =
      ocupadas.some((o) => o.id !== s.id && mismoVet(o, s) && haySolape(o, s)) ||
      solicitudes.some((otra) => otra.id !== s.id && mismoVet(otra, s) && haySolape(otra, s));
    if (choca) enConflicto.add(s.id);
  }
  return enConflicto;
}

/** ¿La solicitud ya empezó (ahora >= fechaHora)? Una solicitud vencida no se puede aceptar. */
function estaVencida(cita, ahora = new Date()) {
  return aMs(ahora) >= aMs(cita.fechaHora);
}

/**
 * Estado y origen con que nace una cita según quién la crea: el CLIENTE envía una SOLICITUD
 * (PENDIENTE, no ocupa horario); el personal programa una cita ya CONFIRMADA (origen CLINICA).
 * @returns {{ estado: string, origen: string } | null} null si el rol no crea citas.
 */
function estadoInicialPorRol(rol) {
  if (rol === ROLES.CLIENTE) return { estado: ESTADO_CITA.PENDIENTE, origen: ORIGEN_CITA.CLIENTE };
  if (rol === ROLES.ADMIN_CLINICA || rol === ROLES.VETERINARIO) {
    return { estado: ESTADO_CITA.CONFIRMADA, origen: ORIGEN_CITA.CLINICA };
  }
  return null;
}

/**
 * Email enmascarado para el personal: conserva la primera letra y el dominio (`a***@correo.com`).
 * Un valor sin arroba (o con la arroba al inicio) se oculta por completo.
 */
function enmascararEmail(email) {
  const texto = String(email ?? '');
  const arroba = texto.lastIndexOf('@');
  if (arroba < 1) return '***';
  return `${texto[0]}***${texto.slice(arroba)}`;
}

// --- Fecha de reserva ---------------------------------------------------------

/**
 * Validación de la fecha al reservar: debe ser > ahora + 15 min y a lo sumo ahora + 90 días.
 * @returns {{ ok: boolean, mensaje?: string }}
 */
function evaluarFechaReserva(fechaHora, ahora = new Date()) {
  const inicio = aMs(fechaHora);
  const ahoraMs = aMs(ahora);
  if (Number.isNaN(inicio)) {
    return { ok: false, mensaje: 'La fecha y hora de la cita no es válida' };
  }
  if (inicio <= ahoraMs + ANTELACION_MINIMA_MIN * MS_POR_MIN) {
    return {
      ok: false,
      mensaje: `La cita debe reservarse con más de ${ANTELACION_MINIMA_MIN} minutos de anticipación`,
    };
  }
  if (inicio > aMs(addDays(ahora, MAX_DIAS_ADELANTE))) {
    return { ok: false, mensaje: `No se puede reservar con más de ${MAX_DIAS_ADELANTE} días de anticipación` };
  }
  return { ok: true };
}

// --- Telemedicina -------------------------------------------------------------

/** Enlace único e impredecible: <base>/vetsaas-<uuid v4>. */
function generarLinkReunion(baseUrl = TELEMED_BASE_POR_DEFECTO) {
  return `${String(baseUrl).replace(/\/+$/, '')}/vetsaas-${crypto.randomUUID()}`;
}

/** Solo las citas VIRTUAL llevan enlace; las PRESENCIALES llevan null. */
function linkParaModalidad(modalidad, baseUrl) {
  return modalidad === MODALIDAD.VIRTUAL ? generarLinkReunion(baseUrl) : null;
}

/** Ventana para iniciar una virtual: ahora ∈ [fechaHora − 15 min, fechaFin). */
function dentroDeVentanaVirtual(cita, ahora = new Date()) {
  const desde = aMs(addMinutes(cita.fechaHora, -VENTANA_INICIO_VIRTUAL_MIN));
  const ahoraMs = aMs(ahora);
  return ahoraMs >= desde && ahoraMs < aMs(cita.fechaFin);
}

/**
 * Decide si el veterinario puede iniciar la videollamada de una cita.
 * Orden del plan: vet asignado (403) -> es virtual (422) -> estado CONFIRMADA (422) -> ventana (422).
 */
function puedeIniciarVirtual({ cita, user, ahora = new Date() }) {
  if (user.rol !== ROLES.VETERINARIO) {
    return denegar(403, 'ROL_NO_PERMITIDO', 'Solo el veterinario asignado puede iniciar la videollamada');
  }
  if (cita.veterinarioId !== user.id) {
    return denegar(403, 'NO_ES_VETERINARIO_ASIGNADO', 'No eres el veterinario asignado a esta cita');
  }
  if (cita.modalidad !== MODALIDAD.VIRTUAL) {
    return denegar(422, 'NO_ES_VIRTUAL', 'La cita no es virtual');
  }
  if (cita.estado !== ESTADO_CITA.CONFIRMADA) {
    return denegar(422, 'TRANSICION_INVALIDA', 'Solo se puede iniciar una cita virtual que esté CONFIRMADA');
  }
  if (!dentroDeVentanaVirtual(cita, ahora)) {
    return denegar(
      422,
      'FUERA_DE_VENTANA',
      `Solo puedes iniciar la videollamada desde ${VENTANA_INICIO_VIRTUAL_MIN} minutos antes de la cita hasta que termine`
    );
  }
  return permitir();
}

// --- Máquina de estados -------------------------------------------------------

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;

// Momento en que se permite la transición respecto a fechaHora.
const ANTES_DE_INICIO = 'ANTES_DE_INICIO'; // now < fechaHora
const DESDE_INICIO = 'DESDE_INICIO'; //       now >= fechaHora

/**
 * Mapa de transiciones: TRANSICIONES[estadoActual][estadoNuevo] = regla.
 * Lo que no esté aquí es TRANSICION_INVALIDA (422). Los estados finales no tienen salida.
 *   roles           quién puede (el VETERINARIO además debe ser el asignado)
 *   momento         condición temporal respecto a fechaHora (opcional)
 *   soloPresencial  las virtuales pasan a EN_CURSO únicamente con iniciar-virtual
 *   noVencida       aceptar una solicitud exige que aún no haya empezado (si no: 422 SOLICITUD_VENCIDA)
 */
const TRANSICIONES = Object.freeze({
  // Una solicitud la responde el personal (aceptar o rechazar con motivo); solo el CLIENTE puede retirarla.
  [ESTADO_CITA.PENDIENTE]: Object.freeze({
    [ESTADO_CITA.CONFIRMADA]: Object.freeze({ roles: [ADMIN_CLINICA, VETERINARIO], noVencida: true }),
    [ESTADO_CITA.RECHAZADA]: Object.freeze({ roles: [ADMIN_CLINICA, VETERINARIO] }),
    [ESTADO_CITA.CANCELADA]: Object.freeze({ roles: [CLIENTE], momento: ANTES_DE_INICIO }),
  }),
  [ESTADO_CITA.CONFIRMADA]: Object.freeze({
    [ESTADO_CITA.CANCELADA]: Object.freeze({ roles: [CLIENTE, ADMIN_CLINICA, VETERINARIO], momento: ANTES_DE_INICIO }),
    [ESTADO_CITA.EN_CURSO]: Object.freeze({ roles: [VETERINARIO], soloPresencial: true }),
    [ESTADO_CITA.NO_ASISTIO]: Object.freeze({ roles: [ADMIN_CLINICA, VETERINARIO], momento: DESDE_INICIO }),
  }),
  [ESTADO_CITA.EN_CURSO]: Object.freeze({
    [ESTADO_CITA.COMPLETADA]: Object.freeze({ roles: [VETERINARIO] }),
  }),
  [ESTADO_CITA.COMPLETADA]: Object.freeze({}),
  [ESTADO_CITA.CANCELADA]: Object.freeze({}),
  [ESTADO_CITA.NO_ASISTIO]: Object.freeze({}),
  [ESTADO_CITA.RECHAZADA]: Object.freeze({}),
});

const tiene = (obj, clave) => Object.prototype.hasOwnProperty.call(obj, clave);

/** Regla de la transición o null si no existe. */
function reglaDeTransicion(estadoActual, estadoNuevo) {
  if (!tiene(TRANSICIONES, estadoActual)) return null;
  const destinos = TRANSICIONES[estadoActual];
  return tiene(destinos, estadoNuevo) ? destinos[estadoNuevo] : null;
}

/**
 * Decide si `user` puede llevar `cita` a `nuevoEstado` (PATCH /api/citas/:id/estado).
 * Orden: transición existente (422) -> rol (403) -> vet asignado (403) -> condiciones extra (422).
 * Se asume que la cita ya es visible para el usuario (si no, el servicio responde 404 antes).
 */
function puedeTransicionar({ cita, nuevoEstado, user, ahora = new Date() }) {
  const regla = reglaDeTransicion(cita.estado, nuevoEstado);
  if (!regla) {
    return denegar(422, 'TRANSICION_INVALIDA', `No se puede pasar una cita de ${cita.estado} a ${nuevoEstado}`);
  }
  if (!regla.roles.includes(user.rol)) {
    return denegar(403, 'ROL_NO_PERMITIDO', 'Tu rol no puede realizar este cambio de estado');
  }
  if (user.rol === VETERINARIO && cita.veterinarioId !== user.id) {
    return denegar(403, 'NO_ES_VETERINARIO_ASIGNADO', 'No eres el veterinario asignado a esta cita');
  }
  if (regla.soloPresencial && cita.modalidad === MODALIDAD.VIRTUAL) {
    return denegar(
      422,
      'TRANSICION_INVALIDA',
      'Las citas virtuales se inician con la acción "iniciar-virtual" (solo el veterinario asignado)'
    );
  }
  if (regla.noVencida && estaVencida(cita, ahora)) {
    return denegar(422, 'SOLICITUD_VENCIDA', 'La solicitud ya venció: la hora de la cita ya pasó, no se puede aceptar. Recházala o pide una nueva');
  }
  if (regla.momento === ANTES_DE_INICIO && aMs(ahora) >= aMs(cita.fechaHora)) {
    return denegar(422, 'TRANSICION_INVALIDA', 'Solo se puede cancelar antes de la hora de la cita');
  }
  if (regla.momento === DESDE_INICIO && aMs(ahora) < aMs(cita.fechaHora)) {
    return denegar(422, 'TRANSICION_INVALIDA', 'Solo se puede marcar inasistencia desde la hora de la cita');
  }
  return permitir();
}

// --- Listado ------------------------------------------------------------------

/**
 * Rango [desde, hasta) del listado. Por defecto la semana actual (UTC). Si solo llega un
 * extremo, el otro se completa con 7 días. Devuelve { desde, hasta } o { error }.
 */
function resolverRango({ desde, hasta } = {}, ahora = new Date()) {
  let d = desde;
  let h = hasta;
  if (!d && !h) return semanaActualUTC(ahora);
  if (d && !h) h = addDays(d, 7);
  if (!d && h) d = addDays(h, -7);

  if (aMs(d) >= aMs(h)) return { error: '"desde" debe ser anterior a "hasta"' };
  if (aMs(h) - aMs(d) > MAX_RANGO_LISTADO_DIAS * 24 * 60 * MS_POR_MIN) {
    return { error: `El rango consultado no puede superar ${MAX_RANGO_LISTADO_DIAS} días` };
  }
  return { desde: d, hasta: h };
}

// --- Serialización ------------------------------------------------------------

/**
 * ¿Puede este usuario ver el enlace de la reunión?
 *  - Personal (SUPER_ADMIN, ADMIN_CLINICA, VETERINARIO): siempre.
 *  - CLIENTE: solo cuando la cita está EN_CURSO (el vet ya inició la sala).
 */
function puedeVerLinkReunion(user, cita) {
  if (ROLES_CON_ACCESO_AL_LINK.includes(user.rol)) return true;
  return cita.estado === ESTADO_CITA.EN_CURSO;
}

/**
 * Punto ÚNICO de salida de una cita hacia el cliente HTTP: oculta linkReunion (null) cuando
 * el usuario no debe verlo todavía. Toda respuesta con citas debe pasar por aquí.
 */
function serializeCita(cita, user) {
  return {
    ...cita,
    linkReunion: puedeVerLinkReunion(user, cita) ? cita.linkReunion ?? null : null,
  };
}

module.exports = {
  // constantes
  ANTELACION_MINIMA_MIN,
  MAX_DIAS_ADELANTE,
  VENTANA_INICIO_VIRTUAL_MIN,
  MOTIVO_RECHAZO_MIN,
  MOTIVO_RECHAZO_MAX,
  LIMITE_SOLICITUDES,
  TRANSICIONES,
  // duración y solape
  calcularFin,
  haySolape,
  bloqueaHorario,
  entraEnBloqueo,
  marcarConflictos,
  estaVencida,
  // solicitudes y privacidad
  estadoInicialPorRol,
  enmascararEmail,
  // fecha
  evaluarFechaReserva,
  // telemedicina
  generarLinkReunion,
  linkParaModalidad,
  dentroDeVentanaVirtual,
  puedeIniciarVirtual,
  // estados
  reglaDeTransicion,
  puedeTransicionar,
  // listado
  resolverRango,
  // serialización
  puedeVerLinkReunion,
  serializeCita,
};
