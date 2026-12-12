import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Recomendaciones por especie. Contrato real: backend/src/docs/openapi/rutas/recomendaciones.js.
 * `config` permite pasar `{ signal }` para cancelar. Los listados devuelven `{ data, meta }` con
 * `meta = { total, pagina, limite, paginas }`; el resto devuelve el `data` del envelope.
 *
 * Recomendacion (vista del PERSONAL): { id, especie, especieNombre, categoria, categoriaNombre, titulo, contenido, activa,
 *   autor: { id, nombre } | null, esMia, puedeModificar, createdAt, updatedAt }
 *   - `especie`: PERRO | GATO | CONEJO | AVE | OTRO. `categoria`: LIMPIEZA | CUIDADO | ALIMENTACION | COMPORTAMIENTO.
 *   - `puedeModificar`: su autor (VETERINARIO) o el ADMIN_CLINICA; el servidor lo vuelve a comprobar (403 RECOMENDACION_AJENA).
 * RecomendacionPublica (ficha pública): { id, especie, especieNombre, categoria, categoriaNombre, titulo, contenido, updatedAt }
 *   — sin autor, sin estado y sin la clínica.
 */

/** Recomendaciones de la clínica del usuario. params: { especie, categoria, activa (boolean), mias (boolean), pagina, limite }. */
export const listarRecomendaciones = (params = {}, config = {}) =>
  api.get('/recomendaciones', { ...config, params }).then(unwrapConMeta);

/** payload: { especie, categoria, titulo, contenido, activa? } (sin clinicaId ni autorId: salen del token). */
export const crearRecomendacion = (payload) => api.post('/recomendaciones', payload).then(unwrap);

/** PATCH parcial: solo se envía lo que cambia (al menos un campo). 403 RECOMENDACION_AJENA si no es suya (y no eres admin). */
export const actualizarRecomendacion = (id, cambios) => api.patch(`/recomendaciones/${id}`, cambios).then(unwrap);

/** 204. 403 RECOMENDACION_AJENA si no es suya (y no eres admin); 404 si no existe o es de otra clínica. */
export const eliminarRecomendacion = (id) => api.delete(`/recomendaciones/${id}`).then(unwrap);

/**
 * Público (sin token): consejos ACTIVOS de TODAS las clínicas activas, los más recientes primero. params: { especie, categoria, pagina, limite }.
 * Cada uno trae la `clinica` que lo publicó: { id, nombre, slug } (nunca el autor). Devuelve `{ data, meta }`.
 */
export const listarRecomendacionesGenerales = (params = {}, config = {}) =>
  api.get('/public/recomendaciones', { ...config, params }).then(unwrapConMeta);

/** Público (sin token): recomendaciones ACTIVAS de una clínica activa. params: { especie, categoria, pagina, limite }. */
export const listarRecomendacionesPublicas = (clinicaId, params = {}, config = {}) =>
  api.get(`/public/clinicas/${clinicaId}/recomendaciones`, { ...config, params }).then(unwrapConMeta);
