import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Solicitudes de adopción. Contrato real: backend/src/docs/openapi/rutas/solicitudesAdopcion.js.
 * `config` permite pasar `{ signal }`. Los listados devuelven `{ data, meta }`.
 *
 * SolicitudAdopcion: { id, estado (PENDIENTE|APROBADA|RECHAZADA|CANCELADA), mensaje, telefonoContacto, motivoRechazo,
 *   respondidaEn, createdAt, updatedAt, mascota: { id, nombre, especie, especieNombre, estado, portadaUrl, clinica } }
 *   El PERSONAL recibe además `leida`, `enConflicto` y `cliente: { id, nombre, email, telefono }` (el CLIENTE nunca).
 */

/**
 * El CLIENTE solicita adoptar. payload: { mensaje (10–1000), telefonoContacto? (6–30: dígitos, espacios, +, -, paréntesis) }.
 * La mascota va en la ruta. Errores: 409 SOLICITUD_ADOPCION_DUPLICADA, 409 MASCOTA_NO_DISPONIBLE, 409 LIMITE_SOLICITUDES_PENDIENTES.
 */
export const crearSolicitudAdopcion = (mascotaId, payload) => api.post(`/adopciones/${mascotaId}/solicitudes`, payload).then(unwrap);

/** CLIENTE: las suyas. ADMIN_CLINICA y VETERINARIO: la bandeja de su clínica. params: { estado, pagina, limite }. */
export const listarSolicitudesAdopcion = (params = {}, config = {}) =>
  api.get('/solicitudes-adopcion', { ...config, params }).then(unwrapConMeta);

/** Personal: contadores de la insignia. @returns {Promise<{ pendientes: number, noLeidas: number }>} */
export const resumenSolicitudesAdopcion = (config = {}) => api.get('/solicitudes-adopcion/resumen', config).then(unwrap);

/** Personal: marca la solicitud como vista (idempotente). Devuelve la solicitud con `leida: true`. */
export const marcarSolicitudAdopcionLeida = (id) => api.patch(`/solicitudes-adopcion/${id}/leida`).then(unwrap);

/**
 * Cambio de estado. Cuerpo: { estado, motivoRechazo? }.
 *  - Personal: APROBADA (la mascota pasa a ADOPTADA; solo una gana) o RECHAZADA (motivoRechazo 5–500).
 *  - CLIENTE: solo CANCELADA de la suya PENDIENTE.
 */
export const cambiarEstadoSolicitudAdopcion = (id, cuerpo) => api.patch(`/solicitudes-adopcion/${id}/estado`, cuerpo).then(unwrap);

export const aprobarSolicitudAdopcion = (id) => cambiarEstadoSolicitudAdopcion(id, { estado: 'APROBADA' });
export const rechazarSolicitudAdopcion = (id, motivoRechazo) => cambiarEstadoSolicitudAdopcion(id, { estado: 'RECHAZADA', motivoRechazo });
export const cancelarSolicitudAdopcion = (id) => cambiarEstadoSolicitudAdopcion(id, { estado: 'CANCELADA' });
