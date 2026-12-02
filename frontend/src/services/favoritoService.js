import api, { unwrap } from './api';

/*
 * Endpoints de clínicas favoritas del CLIENTE (mejora C4). Contrato real: backend/src/docs/openapi/rutas/favoritos.js.
 * Los favoritos son del cliente autenticado (el servidor lo toma del token): nunca se envía un clienteId.
 *
 * Cada clínica favorita es la forma pública de la clínica: { id, nombre, slug, direccion, telefono, logoUrl, logoArchivoUrl,
 *   plantilla, colorPrimario, colorSecundario }. Una clínica suspendida deja de aparecer en el listado.
 */

/** Las clínicas favoritas ACTIVAS del cliente, la más reciente primero (máximo 100, sin paginación). */
export const listarFavoritos = (config = {}) => api.get('/favoritos', config).then(unwrap);

/** Marca la clínica como favorita (idempotente) y la devuelve. 404 CLINICA_NO_ENCONTRADA si no existe o está suspendida. */
export const agregarFavorito = (clinicaId) => api.post(`/favoritos/${clinicaId}`).then(unwrap);

/** Quita el favorito (idempotente: si no estaba, también 204). */
export const quitarFavorito = (clinicaId) => api.delete(`/favoritos/${clinicaId}`).then(unwrap);
