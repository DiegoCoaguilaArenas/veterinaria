import api, { unwrap } from './api';

/*
 * Endpoints de Servicios (ver docs/PLAN_DISENO.md, sección 7).
 * Todas devuelven el `data` del envelope. `config` permite pasar `{ signal }` para cancelar.
 */

/**
 * `PUT /servicios/:id` REEMPLAZA el registro completo: lo omitido queda en null. Por eso `etiqueta`
 * (clave del catálogo de `listarEtiquetas()` o null) se envía SIEMPRE, también al crear; así editar un
 * servicio sin tocar su etiqueta no la borra por accidente. Un valor vacío ('' o undefined) = sin etiqueta.
 */
const conEtiqueta = (payload) => ({ ...payload, etiqueta: payload?.etiqueta || null });

/** Servicios de la clínica del usuario (staff). `params.activo` (boolean) es opcional. */
export const listarServicios = (params = {}, config = {}) =>
  api.get('/servicios', { ...config, params }).then(unwrap);

export const obtenerServicio = (id, config = {}) => api.get(`/servicios/${id}`, config).then(unwrap);

/** Lista blanca de nombres de icono (lucide) que acepta el backend. */
export const listarIconos = (config = {}) => api.get('/servicios/iconos', config).then(unwrap);

/**
 * payload: { nombre, descripcion?, nombreIcono, etiqueta?, duracionMin?, precio?, activo? } (sin clinicaId).
 * `etiqueta` se envía siempre (clave o null).
 */
export const crearServicio = (payload) => api.post('/servicios', conEtiqueta(payload)).then(unwrap);

/** Reemplazo completo (mismo esquema que crear, sin `activo`). `etiqueta` se envía siempre (clave o null). */
export const actualizarServicio = (id, payload) => api.put(`/servicios/${id}`, conEtiqueta(payload)).then(unwrap);

export const cambiarEstadoServicio = (id, activo) =>
  api.patch(`/servicios/${id}/estado`, { activo }).then(unwrap);

/** 204 si no tiene citas; 409 SERVICIO_CON_CITAS en caso contrario. */
export const eliminarServicio = (id) => api.delete(`/servicios/${id}`).then(unwrap);

/** Catálogo público (solo activos) de una clínica ACTIVA, para el flujo de reserva del cliente. Incluye `etiqueta`. */
export const listarServiciosPublicos = (clinicaId, config = {}) =>
  api.get(`/public/clinicas/${clinicaId}/servicios`, config).then(unwrap);
