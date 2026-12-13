import api, { unwrap, unwrapConMeta } from './api';

/*
 * Reseñas de las clínicas. Contrato real: backend/src/docs/openapi/rutas/resenas.js.
 *
 * ResenaPropia (vista del cliente): { id, citaId, calificacion (1-5), comentario|null, clinica: { id, nombre, slug }, createdAt, updatedAt }
 * ResenasClinica (pública): { resumen: { promedio, total, distribucion: { 1..5 } }, resenas: [{ id, calificacion, comentario|null, autor, createdAt, updatedAt }] }
 *   — el autor viene abreviado («María Q.») y nunca hay ids del cliente.
 */

/** CLIENTE: califica una de SUS citas COMPLETADAS (una reseña por cita: 409 RESENA_DUPLICADA; 422 CITA_NO_COMPLETADA). */
export const crearResena = (payload) => api.post('/resenas', payload).then(unwrap);

/** CLIENTE: sus reseñas (con su cita y su clínica), las más recientes primero. */
export const listarMisResenas = (config = {}) => api.get('/resenas/mias', config).then(unwrap);

/** CLIENTE: PATCH parcial (calificacion y/o comentario; `null` quita el comentario). */
export const actualizarResena = (id, cambios) => api.patch(`/resenas/${id}`, cambios).then(unwrap);

/** CLIENTE: 204. La cita puede volver a calificarse. */
export const eliminarResena = (id) => api.delete(`/resenas/${id}`).then(unwrap);

/** Público: resumen + página de reseñas de una clínica ACTIVA -> { data: ResenasClinica, meta }. params: { pagina, limite }. */
export const listarResenasPublicas = (clinicaId, params = {}, config = {}) =>
  api.get(`/public/clinicas/${clinicaId}/resenas`, { ...config, params }).then(unwrapConMeta);
