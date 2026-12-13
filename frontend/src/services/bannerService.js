import api, { unwrap } from './api';

/*
 * Contenido del inicio: banners y clínicas destacadas a mano. Contrato real: backend/src/docs/openapi/rutas/inicio.js.
 * La administración (SUPER_ADMIN y EDITOR_CONTENIDO) los gestiona; el inicio público los lee sin token.
 *
 * Banner: { id, titulo, texto|null, etiquetaBoton|null, enlace|null, estilo: 'PRIMARIO'|'ACENTO'|'NEUTRO', orden, activo, createdAt, updatedAt }
 *   `enlace` es una ruta interna ("/clinicas") o una URL http(s).
 * ClinicaDestacadaAdmin: { orden, clinica: { id, nombre, slug }, estado: 'ACTIVA'|'SUSPENDIDA' }
 */

/** Público: banners ACTIVOS por orden (máx. 10). */
export const listarBannersPublicos = (config = {}) => api.get('/public/banners', config).then(unwrap);

/** Administración: todos los banners (activos e inactivos), por orden. */
export const listarBanners = (config = {}) => api.get('/banners', config).then(unwrap);

/** payload: { titulo, texto?, etiquetaBoton?, enlace?, estilo?, orden?, activo? }. Sin orden va al final. */
export const crearBanner = (payload) => api.post('/banners', payload).then(unwrap);

/** PATCH parcial (al menos un campo); `""` o `null` vacían texto, etiquetaBoton y enlace. */
export const actualizarBanner = (id, cambios) => api.patch(`/banners/${id}`, cambios).then(unwrap);

/** 204. */
export const eliminarBanner = (id) => api.delete(`/banners/${id}`).then(unwrap);

/** Administración: la lista MANUAL de clínicas destacadas (vacía = el inicio usa la selección automática). */
export const listarDestacadasAdmin = (config = {}) => api.get('/destacados/clinicas', config).then(unwrap);

/** REEMPLAZA la lista (máx. 8, sin repetidas, todas activas). El orden del arreglo es el orden en el inicio. */
export const guardarDestacadas = (clinicaIds) => api.put('/destacados/clinicas', { clinicaIds }).then(unwrap);
