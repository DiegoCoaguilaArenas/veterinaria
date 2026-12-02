import api, { unwrap } from './api';

/*
 * Endpoints de disponibilidad (horario) de los veterinarios.
 * Contrato real: backend/src/docs/openapi/rutas/disponibilidad.js. Todas devuelven el `data` del envelope.
 *
 * Formas
 * ------
 * Bloque:        { inicio: 'HH:MM', fin: 'HH:MM' }                 (24 h, el fin puede ser '24:00')
 * BloqueSemana:  { diaSemana: 0..6 (0 = domingo), inicio, fin }
 * Excepcion:     { fecha: 'YYYY-MM-DD', libre: boolean, bloques: Bloque[] }   (día libre o bloques que reemplazan la semana)
 * Horario (`obtenerHorario`, `guardarHorario`):
 *   { veterinarioId, zonaHoraria, definido: boolean, semana: BloqueSemana[], excepciones: Excepcion[] }
 *   `definido: false` = sin semana tipo ni excepciones: el veterinario no tiene restricciones.
 * Disponibilidad (`obtenerDisponibilidad`, pública):
 *   { fecha, zonaHoraria, restringido: boolean, bloques: Bloque[], ocupados: Bloque[] }
 *   `restringido: false` = sirve cualquier hora; `true` = solo valen los `bloques` (vacío = no atiende ese día).
 *   `ocupados`: tramos con una cita CONFIRMADA o EN_CURSO.
 */

/** ADMIN_CLINICA (cualquier veterinario de su clínica) y VETERINARIO (solo el suyo: otro id da 403 HORARIO_AJENO). */
export const obtenerHorario = (veterinarioId, config = {}) =>
  api.get(`/disponibilidad/veterinarios/${veterinarioId}`, config).then(unwrap);

/**
 * REEMPLAZA el horario completo. payload: { semana: BloqueSemana[], excepciones: { fecha, libre?, bloques? }[] }.
 * Máx. 2 bloques por día sin solaparse, horas múltiplos de 15 min, máx. 60 excepciones (ninguna anterior a hoy).
 * `{ semana: [], excepciones: [] }` quita todas las restricciones.
 */
export const guardarHorario = (veterinarioId, payload) =>
  api.put(`/disponibilidad/veterinarios/${veterinarioId}`, payload).then(unwrap);

/** Público (sin token): bloques de atención y tramos ocupados de un veterinario en una fecha 'YYYY-MM-DD'. */
export const obtenerDisponibilidad = (clinicaId, veterinarioId, fecha, config = {}) =>
  api
    .get(`/public/clinicas/${clinicaId}/veterinarios/${veterinarioId}/disponibilidad`, { ...config, params: { fecha } })
    .then(unwrap);
