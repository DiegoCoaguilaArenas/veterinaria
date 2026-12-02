/*
 * Acciones que la interfaz ofrece sobre una cita según su estado, el rol y la hora actual.
 * Es un espejo de la máquina de estados del backend (backend/src/modules/citas/cita.rules.js):
 *
 *   PENDIENTE  -> CONFIRMADA   Admin, Vet          (aceptar; solo antes de la hora: si no, 422 SOLICITUD_VENCIDA)
 *   PENDIENTE  -> RECHAZADA    Admin, Vet          (rechazar; exige motivo de 5 a 500 caracteres)
 *   PENDIENTE  -> CANCELADA    Cliente             (cancelar su solicitud; antes de la hora. El personal ya NO cancela: rechaza)
 *   CONFIRMADA -> CANCELADA    Cliente, Admin, Vet (antes de la hora)
 *   CONFIRMADA -> EN_CURSO     Vet   (solo presencial; las virtuales usan iniciar-virtual)
 *   CONFIRMADA -> NO_ASISTIO   Admin, Vet   (desde la hora de la cita)
 *   EN_CURSO   -> COMPLETADA   Vet
 *   Estados finales (sin salida): COMPLETADA, CANCELADA, NO_ASISTIO, RECHAZADA.
 *
 * El servidor es quien decide; esta función solo evita mostrar botones que seguro fallarían.
 * Para el VETERINARIO, además, el backend exige que sea el asignado a la cita (403 NO_ES_VETERINARIO_ASIGNADO):
 * esta función NO lo comprueba (no conoce al usuario); el llamador puede ocultar las acciones si
 * `cita.veterinarioId !== usuario.id`.
 * "Iniciar videoconsulta" se ofrece siempre que la cita virtual esté CONFIRMADA: la ventana de
 * 15 min la valida el backend (422 FUERA_DE_VENTANA) y la interfaz muestra su mensaje.
 */

import { ROLES } from './roles';

/** Valor de `estadoDestino` para la acción que llama a POST /citas/:id/iniciar-virtual. */
export const INICIAR_VIRTUAL = 'INICIAR_VIRTUAL';

/** Estados sin transiciones de salida. */
export const ESTADOS_CITA_FINALES = Object.freeze(['COMPLETADA', 'CANCELADA', 'NO_ASISTIO', 'RECHAZADA']);

const aMs = (valor) => (valor instanceof Date ? valor.getTime() : new Date(valor).getTime());

/** ¿El estado es final (la cita ya no admite acciones)? */
export const esEstadoFinal = (estado) => ESTADOS_CITA_FINALES.includes(estado);

/**
 * ¿Es una solicitud pendiente cuya hora ya pasó? (el backend la marca `vencida`; solo se puede rechazar,
 * aceptarla da 422 SOLICITUD_VENCIDA). Sirve para citas del cliente, que no traen el campo `vencida`.
 */
export const esSolicitudVencida = (cita, ahora = new Date()) =>
  cita?.estado === 'PENDIENTE' && aMs(ahora) >= aMs(cita.fechaHora);

/**
 * @param {object} cita  { estado, fechaHora, modalidad }
 * @param {string} rol   'CLIENTE' | 'VETERINARIO' | 'ADMIN_CLINICA' | 'SUPER_ADMIN'
 * @param {Date|number} [ahora]
 * @returns {{ clave: string, etiqueta: string, estadoDestino: string, peligro: boolean }[]}
 *   Claves posibles: 'aceptar' («Aceptar», CONFIRMADA), 'rechazar' («Rechazar», RECHAZADA, peligro; pide motivo y
 *   se envía con `rechazarSolicitud`), 'cancelar' (CANCELADA, peligro; «Cancelar solicitud» sobre una PENDIENTE del
 *   cliente y «Cancelar cita» sobre una CONFIRMADA), 'iniciar', 'iniciarVirtual', 'noAsistio', 'completar'.
 *   `estadoDestino` es un estado de cita (para PATCH /citas/:id/estado) o 'INICIAR_VIRTUAL'
 *   (para POST /citas/:id/iniciar-virtual).
 */
export function accionesDisponibles(cita, rol, ahora = new Date()) {
  if (!cita) return [];
  const { estado, modalidad } = cita;
  const esVet = rol === ROLES.VETERINARIO;
  const esAdmin = rol === ROLES.ADMIN_CLINICA;
  const esCliente = rol === ROLES.CLIENTE;
  const esPersonal = esAdmin || esVet;
  const inicio = aMs(cita.fechaHora);
  const ahoraMs = aMs(ahora);
  const antesDeLaHora = ahoraMs < inicio;
  const desdeLaHora = ahoraMs >= inicio;
  const esVirtual = modalidad === 'VIRTUAL';

  const acciones = [];
  const agregar = (clave, etiqueta, estadoDestino, peligro = false) =>
    acciones.push({ clave, etiqueta, estadoDestino, peligro });

  if (estado === 'PENDIENTE') {
    // Aceptar solo antes de la hora (una solicitud vencida solo se puede rechazar).
    if (esPersonal && antesDeLaHora) agregar('aceptar', 'Aceptar', 'CONFIRMADA');
    if (esPersonal) agregar('rechazar', 'Rechazar', 'RECHAZADA', true);
    // Solo el cliente retira su solicitud; el personal la rechaza.
    if (esCliente && antesDeLaHora) agregar('cancelar', 'Cancelar solicitud', 'CANCELADA', true);
  }

  if (estado === 'CONFIRMADA') {
    if (esVet && !esVirtual) agregar('iniciar', 'Iniciar consulta', 'EN_CURSO');
    if (esVet && esVirtual) agregar('iniciarVirtual', 'Iniciar videoconsulta', INICIAR_VIRTUAL);
    if (esPersonal && desdeLaHora) agregar('noAsistio', 'Marcar como no asistió', 'NO_ASISTIO', true);
    if ((esCliente || esPersonal) && antesDeLaHora) agregar('cancelar', 'Cancelar cita', 'CANCELADA', true);
  }

  if (estado === 'EN_CURSO' && esVet) {
    agregar('completar', 'Completar consulta', 'COMPLETADA');
  }

  return acciones;
}
