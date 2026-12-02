import api, { unwrap } from './api';

/*
 * Endpoints de Mascotas (rol CLIENTE; ver backend/src/modules/mascotas).
 * Todas devuelven el `data` del envelope. `config` permite pasar `{ signal }` para cancelar.
 * Una mascota: { id, nombre, especie, raza, fechaNacimiento ('YYYY-MM-DD' | null) }.
 */

export const listarMascotas = (config = {}) => api.get('/mascotas', config).then(unwrap);

export const obtenerMascota = (id, config = {}) => api.get(`/mascotas/${id}`, config).then(unwrap);

/** payload: { nombre, especie, raza?, fechaNacimiento? ('YYYY-MM-DD', no futura) }. El dueño sale del token. */
export const crearMascota = (payload) => api.post('/mascotas', payload).then(unwrap);

/**
 * PUT = reemplazo completo: enviar SIEMPRE todos los campos (`raza` y `fechaNacimiento` en `null`
 * si están vacíos); los opcionales omitidos quedarían en null.
 */
export const actualizarMascota = (id, payload) => api.put(`/mascotas/${id}`, payload).then(unwrap);

/** 204 si no tiene citas; 409 MASCOTA_CON_CITAS en caso contrario. */
export const eliminarMascota = (id) => api.delete(`/mascotas/${id}`).then(unwrap);
