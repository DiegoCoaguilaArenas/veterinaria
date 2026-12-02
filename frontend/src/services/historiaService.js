import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Historia clínica. `config` permite pasar `{ signal }` para cancelar.
 * Historia: { id, citaId, diagnostico, receta, observaciones, createdAt, updatedAt, editableHasta }.
 * Entrada del historial: Historia + cita { id, fechaHora, estado, clinica, servicio, veterinario }.
 */

/**
 * GET /citas/:id/historia -> Historia.
 * 404 HISTORIA_NO_ENCONTRADA significa «sin historia» (no es un fallo): quien llama debe tratarlo como vacío.
 */
export const obtenerHistoria = (citaId, config = {}) => api.get(`/citas/${citaId}/historia`, config).then(unwrap);

/**
 * POST /citas/:id/historia (solo el veterinario asignado) -> Historia (201).
 * payload: { diagnostico (3-5000), receta?, observaciones? }.
 * Errores: 403 NO_ES_VETERINARIO_ASIGNADO, 422 HISTORIA_NO_PERMITIDA, 409 HISTORIA_YA_EXISTE.
 */
export const crearHistoria = (citaId, payload) => api.post(`/citas/${citaId}/historia`, payload).then(unwrap);

/**
 * PUT /citas/:id/historia: reemplazo (receta y observaciones omitidas quedan en null).
 * Errores: 422 HISTORIA_NO_EDITABLE (pasadas 72 h), 403 NO_ES_VETERINARIO_ASIGNADO, 404 HISTORIA_NO_ENCONTRADA.
 */
export const actualizarHistoria = (citaId, payload) => api.put(`/citas/${citaId}/historia`, payload).then(unwrap);

/** GET /mascotas/:id/historial -> { data: Entrada[], meta: { total } } (más reciente primero). */
export const historialMascota = (mascotaId, config = {}) =>
  api.get(`/mascotas/${mascotaId}/historial`, config).then(unwrapConMeta);
