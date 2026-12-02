'use strict';

// Reglas puras del módulo solicitudes de adopción (sin acceso a BD ni a Express): máquina de estados, «en conflicto» y
// serialización (el contacto del cliente solo para el personal de la clínica de la mascota).

const { ROLES } = require('../../constants/roles');
const { ESPECIES_ADOPCION } = require('../../constants/especies');
const { ESTADO_ADOPCION, ESTADO_SOLICITUD_ADOPCION, DIAS_SOLICITUD_ADOPCION_VENCIDA } = require('../../constants/tienda');
const { superaDias } = require('../../utils/vencimiento');
const { portadaUrl } = require('../adopciones/adopcion.rules');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;
const PERSONAL = [ADMIN_CLINICA, VETERINARIO];

const MOTIVO_MIN = 5;
const MOTIVO_MAX = 500;

const permitir = () => ({ permitido: true });
const denegar = (status, code, mensaje, detalles) => ({ permitido: false, status, code, mensaje, detalles });

/**
 * Transiciones permitidas: estado actual -> nuevo estado -> roles que pueden hacerla.
 *  PENDIENTE -> APROBADA (personal: la mascota pasa a ADOPTADA) · RECHAZADA (personal, con motivo) · CANCELADA (CLIENTE, la suya)
 * Finales: APROBADA, RECHAZADA, CANCELADA.
 */
const TRANSICIONES = Object.freeze({
  [ESTADO_SOLICITUD_ADOPCION.PENDIENTE]: Object.freeze({
    [ESTADO_SOLICITUD_ADOPCION.APROBADA]: PERSONAL,
    [ESTADO_SOLICITUD_ADOPCION.RECHAZADA]: PERSONAL,
    [ESTADO_SOLICITUD_ADOPCION.CANCELADA]: [CLIENTE],
  }),
  [ESTADO_SOLICITUD_ADOPCION.APROBADA]: Object.freeze({}),
  [ESTADO_SOLICITUD_ADOPCION.RECHAZADA]: Object.freeze({}),
  [ESTADO_SOLICITUD_ADOPCION.CANCELADA]: Object.freeze({}),
});

/** Roles que pueden hacer la transición, o null si no existe. */
const rolesDeTransicion = (actual, nuevo) => (TRANSICIONES[actual] && TRANSICIONES[actual][nuevo]) || null;

/**
 * ¿Puede este usuario hacer este cambio de estado? Orden: transición existente (422) -> rol (403) -> motivo (400).
 * Se asume que la solicitud ya es visible para el usuario (si no, el servicio responde 404 antes).
 * RECHAZADA exige `motivoRechazo` (5-500; ya lo garantiza Zod, se repite por seguridad).
 */
function puedeTransicionar({ solicitud, nuevoEstado, user, motivoRechazo }) {
  const roles = rolesDeTransicion(solicitud.estado, nuevoEstado);
  if (!roles) {
    return denegar(422, 'TRANSICION_INVALIDA', `No se puede pasar una solicitud de ${solicitud.estado} a ${nuevoEstado}`);
  }
  if (!roles.includes(user.rol)) {
    return denegar(403, 'ROL_NO_PERMITIDO', 'Tu rol no puede realizar este cambio de estado');
  }
  if (nuevoEstado === ESTADO_SOLICITUD_ADOPCION.RECHAZADA && !motivoRechazo) {
    return denegar(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
      { campo: 'motivoRechazo', mensaje: 'Indica el motivo del rechazo' },
    ]);
  }
  return permitir();
}

/**
 * «En conflicto»: una solicitud PENDIENTE sobre una mascota que otra solicitud ya dejó ADOPTADA. No se rechaza sola: el
 * personal la rechaza con un motivo (o la deja como historial). Se calcula, no se guarda.
 */
const estaEnConflicto = (solicitud, mascota) =>
  solicitud.estado === ESTADO_SOLICITUD_ADOPCION.PENDIENTE && mascota.estado === ESTADO_ADOPCION.ADOPTADA;

/**
 * «Vencida» (mejora C2): una solicitud PENDIENTE sin respuesta pasados DIAS_SOLICITUD_ADOPCION_VENCIDA días. Se calcula, no
 * se guarda; el personal la cierra rechazándola (con el motivo automático) o la deja como historial.
 */
const estaVencida = (solicitud, ahora = new Date()) =>
  solicitud.estado === ESTADO_SOLICITUD_ADOPCION.PENDIENTE && superaDias(solicitud.createdAt, DIAS_SOLICITUD_ADOPCION_VENCIDA, ahora);

/**
 * Fecha de nacimiento APROXIMADA (mejora C3) de la mascota que se crea al aprobar la adopción: hoy menos `edadMeses` meses,
 * en UTC y como solo fecha (la columna es `@db.Date`). Si el día no existe en el mes resultante (31 de marzo - 1 mes) se
 * usa el último día de ese mes.
 */
function fechaNacimientoAproximada(edadMeses, ahora = new Date()) {
  const meses = Math.max(0, Math.floor(Number(edadMeses) || 0));
  const total = ahora.getUTCFullYear() * 12 + ahora.getUTCMonth() - meses;
  const anio = Math.floor(total / 12);
  const mes = total - anio * 12;
  const ultimoDia = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return new Date(Date.UTC(anio, mes, Math.min(ahora.getUTCDate(), ultimoDia)));
}

/**
 * Datos de la `Mascota` del adoptante (mejora C3), copiados de la ficha de adopción: nombre, especie con su nombre legible
 * («PERRO» -> «Perro», como las mascotas que registra el cliente), raza y fecha de nacimiento aproximada.
 */
const datosMascotaAdoptada = (mascotaAdopcion, ahora = new Date()) => ({
  nombre: mascotaAdopcion.nombre,
  especie: ESPECIES_ADOPCION[mascotaAdopcion.especie] ?? mascotaAdopcion.especie,
  raza: mascotaAdopcion.raza ?? null,
  fechaNacimiento: fechaNacimientoAproximada(mascotaAdopcion.edadMeses, ahora),
});

function mascotaDeSolicitud(mascota, fotos) {
  return {
    id: mascota.id,
    nombre: mascota.nombre,
    especie: mascota.especie,
    especieNombre: ESPECIES_ADOPCION[mascota.especie] ?? mascota.especie,
    estado: mascota.estado,
    portadaUrl: portadaUrl(mascota.id, fotos),
    clinica: mascota.clinica ? { id: mascota.clinica.id, nombre: mascota.clinica.nombre, slug: mascota.clinica.slug } : undefined,
  };
}

/**
 * Solicitud tal como se devuelve. `solicitud.mascotaAdopcion` (con su clínica) y `fotos` (las de esa mascota) se leen aparte.
 * Vista del CLIENTE: la suya, con su propio teléfono de contacto. Vista del PERSONAL (`paraPersonal`): añade `leida`,
 * `enConflicto`, `vencida` y los datos de contacto del cliente (nombre, correo y teléfono de su cuenta): solo el personal de esa clínica.
 */
function serializarSolicitud(solicitud, fotos, { paraPersonal = false, ahora = new Date() } = {}) {
  const mascota = solicitud.mascotaAdopcion;
  const base = {
    id: solicitud.id,
    estado: solicitud.estado,
    mensaje: solicitud.mensaje,
    telefonoContacto: solicitud.telefonoContacto,
    motivoRechazo: solicitud.motivoRechazo,
    respondidaEn: solicitud.respondidaEn,
    createdAt: solicitud.createdAt,
    updatedAt: solicitud.updatedAt,
    mascota: mascotaDeSolicitud(mascota, fotos),
  };
  if (!paraPersonal) return base;
  return {
    ...base,
    leida: solicitud.leidaEn !== null,
    enConflicto: estaEnConflicto(solicitud, mascota),
    vencida: estaVencida(solicitud, ahora),
    cliente: solicitud.cliente
      ? { id: solicitud.cliente.id, nombre: solicitud.cliente.nombre, email: solicitud.cliente.email, telefono: solicitud.cliente.telefono }
      : undefined,
  };
}

module.exports = {
  MOTIVO_MIN,
  MOTIVO_MAX,
  TRANSICIONES,
  rolesDeTransicion,
  puedeTransicionar,
  estaEnConflicto,
  estaVencida,
  fechaNacimientoAproximada,
  datosMascotaAdoptada,
  serializarSolicitud,
};
