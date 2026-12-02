import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Adopción de mascotas (catálogo público y gestión del personal). Contrato real:
 * backend/src/docs/openapi/rutas/adopciones.js. `config` permite pasar `{ signal }` para cancelar. Los listados devuelven
 * `{ data, meta }` con `meta = { total, pagina, limite, paginas }`; el resto devuelve el `data` del envelope.
 *
 * TarjetaAdopcion (listado público): { id, nombre, especie, especieNombre, raza, sexo, edadMeses, tamano, vacunado,
 *   esterilizado, estado (DISPONIBLE|EN_PROCESO), portadaUrl, clinica: { id, nombre, slug, direccion }, distanciaKm? }
 * DetalleAdopcion (público): lo anterior + { descripcion, estadoSalud, caracter, createdAt, fotos: [{ id, orden, url }],
 *   clinica: { ..., telefono } }
 * MascotaAdopcion (personal): ficha completa + { clinicaId, estado (incl. ADOPTADA), adoptadaEn, fotos, solicitudesPendientes }
 * Las fotos viajan como rutas relativas a la API (`/public/adopciones/:id/fotos/:fotoId?v=…`): se convierten con `urlDeImagen`.
 */

/** Catálogo público. params: { especie, tamano, sexo, clinicaId, lat, lng (juntos), pagina, limite }. Con lat/lng ordena por cercanía. */
export const listarAdopcionesPublicas = (params = {}, config = {}) =>
  api.get('/public/adopciones', { ...config, params }).then(unwrapConMeta);

/** Detalle público (404 si ya fue adoptada o la clínica está suspendida). */
export const obtenerAdopcionPublica = (id, config = {}) => api.get(`/public/adopciones/${id}`, config).then(unwrap);

/** Personal: las mascotas de MI clínica (incluye ADOPTADAS). params: { estado, especie, pagina, limite }. */
export const listarAdopciones = (params = {}, config = {}) => api.get('/adopciones', { ...config, params }).then(unwrapConMeta);

export const obtenerAdopcion = (id, config = {}) => api.get(`/adopciones/${id}`, config).then(unwrap);

/** Personal: publica una mascota (`DISPONIBLE`, sin fotos). Sin clinicaId, estado ni fotos en el cuerpo (400). */
export const crearAdopcion = (payload) => api.post('/adopciones', payload).then(unwrap);

/** PATCH parcial. `estado` solo DISPONIBLE ↔ EN_PROCESO. `raza`, `estadoSalud` y `caracter` en null los borran. */
export const actualizarAdopcion = (id, cambios) => api.patch(`/adopciones/${id}`, cambios).then(unwrap);

/** 204; 409 MASCOTA_CON_SOLICITUDES si tiene solicitudes (se conserva su historial). */
export const eliminarAdopcion = (id) => api.delete(`/adopciones/${id}`).then(unwrap);

/**
 * Sube UNA foto (multipart, campo `foto`; PNG, JPEG o WebP ≤ 1 MiB). Máximo 4 por mascota (409 LIMITE_FOTOS).
 * `config` admite `{ signal, onUploadProgress }`. Devuelve la MascotaAdopcion completa, con sus fotos.
 */
export function subirFotoAdopcion(id, archivo, config = {}) {
  const formulario = new FormData();
  formulario.append('foto', archivo);
  return api.post(`/adopciones/${id}/fotos`, formulario, config).then(unwrap);
}

/** Quita una foto (las demás se renumeran). Devuelve la MascotaAdopcion. */
export const eliminarFotoAdopcion = (id, fotoId) => api.delete(`/adopciones/${id}/fotos/${fotoId}`).then(unwrap);

/** Reordena la galería: la lista COMPLETA de ids sin repetir; el primero es la portada. Devuelve la MascotaAdopcion. */
export const ordenarFotosAdopcion = (id, fotoIds) => api.put(`/adopciones/${id}/fotos/orden`, { fotoIds }).then(unwrap);
