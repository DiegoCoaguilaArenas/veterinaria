/*
 * Reglas de la historia clínica en la interfaz (espejo de backend/src/modules/historias/historia.rules.js).
 * El servidor decide; estas funciones solo evitan mostrar botones que seguro fallarían.
 *
 *  - Solo el veterinario asignado a la cita registra y edita la historia.
 *  - La cita debe estar EN_CURSO o COMPLETADA.
 *  - Se puede editar hasta `historia.editableHasta` (72 h desde su creación).
 *  - Admin y veterinarios ven la historia de la cita; el cliente solo la ve con la cita COMPLETADA.
 */

import { ROLES, ROLES_STAFF } from './roles';

/** Estados de cita que admiten historia clínica. */
export const ESTADOS_CON_HISTORIA = Object.freeze(['EN_CURSO', 'COMPLETADA']);

const tieneEstadoValido = (cita) => ESTADOS_CON_HISTORIA.includes(cita?.estado);

/** Personal (admin o veterinario) con la cita EN_CURSO o COMPLETADA: se muestra la sección «Historia clínica». */
export function puedeVerSeccionHistoria(cita, rol) {
  return ROLES_STAFF.includes(rol) && tieneEstadoValido(cita);
}

/** VETERINARIO asignado a la cita (`cita.veterinario.id`) y con la cita en un estado válido. */
export function puedeRegistrarHistoria(cita, usuario) {
  return (
    usuario?.rol === ROLES.VETERINARIO &&
    Boolean(usuario.id) &&
    cita?.veterinario?.id === usuario.id &&
    tieneEstadoValido(cita)
  );
}

/** Lo anterior y, además, que `ahora` sea anterior a `historia.editableHasta`. */
export function puedeEditarHistoria(historia, cita, usuario, ahora = new Date()) {
  if (!historia?.editableHasta || !puedeRegistrarHistoria(cita, usuario)) return false;
  const limite = new Date(historia.editableHasta).getTime();
  const actual = (ahora instanceof Date ? ahora : new Date(ahora)).getTime();
  return actual < limite; // con fechas inválidas (NaN) la comparación es false
}
