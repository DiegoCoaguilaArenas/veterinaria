import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Veterinarios (solo ADMIN_CLINICA; el tenant sale del token).
 * Un veterinario: { id, nombre, email, telefono, rol, clinicaId, activo, createdAt, updatedAt }.
 * `config` permite pasar `{ signal }` para cancelar.
 * Errores relevantes: 409 EMAIL_DUPLICADO, 400 VALIDATION_ERROR, 404 VETERINARIO_NO_ENCONTRADO,
 * 409 VETERINARIO_CON_CITAS_PENDIENTES (al desactivar; `details.citasPendientes`).
 */

/** GET /veterinarios -> { data: Veterinario[], meta: { total } } (activos e inactivos, orden por nombre). */
export const listarVeterinarios = (config = {}) => api.get('/veterinarios', config).then(unwrapConMeta);

export const obtenerVeterinario = (id, config = {}) => api.get(`/veterinarios/${id}`, config).then(unwrap);

/** payload: { nombre, email, password (8-72), telefono? }. 201. El rol y la clínica los fija el servidor. */
export const crearVeterinario = (payload) => api.post('/veterinarios', payload).then(unwrap);

/**
 * PUT = reemplazo: enviar siempre `nombre`, `email` y `telefono` (null si está vacío).
 * `password` es opcional: si viene, restablece la contraseña; si se omite, no cambia.
 */
export const actualizarVeterinario = (id, payload) => api.put(`/veterinarios/${id}`, payload).then(unwrap);

/** PATCH /veterinarios/:id/estado { activo }. Desactivar con citas pendientes -> 409 VETERINARIO_CON_CITAS_PENDIENTES. */
export const cambiarEstadoVeterinario = (id, activo) => api.patch(`/veterinarios/${id}/estado`, { activo }).then(unwrap);
