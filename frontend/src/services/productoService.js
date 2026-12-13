import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Productos (tienda de la clínica). Contrato real: backend/src/docs/openapi/rutas/productos.js.
 * `config` permite pasar `{ signal }` para cancelar. Los listados devuelven `{ data, meta }` con
 * `meta = { total, pagina, limite, paginas }`; el resto devuelve el `data` del envelope.
 *
 * Producto (vista del personal): { id, clinicaId, nombre, descripcion, precio, stock, stockBajo, categoria,
 *   categoriaNombre, imagenUrl, activo, createdAt, updatedAt }
 * ProductoPublico (tienda pública): { id, nombre, descripcion, precio, stock, categoria, categoriaNombre, imagenUrl }
 *   `imagenUrl` es una ruta relativa a la API (`/public/clinicas/:clinicaId/productos/:id/imagen?v=…`) o null.
 */

/** Productos de la clínica del usuario. params: { q, categoria, activo (boolean), bajoStock (boolean), pagina, limite }. */
export const listarProductos = (params = {}, config = {}) =>
  api.get('/productos', { ...config, params }).then(unwrapConMeta);

/** Un producto de la clínica por id (ADMIN_CLINICA y VETERINARIO; otra clínica → 404). */
export const obtenerProducto = (id, config = {}) => api.get(`/productos/${id}`, config).then(unwrap);

/** payload: { nombre, descripcion?, precio, stock?, categoria?, activo? } (sin clinicaId ni imagen). */
export const crearProducto = (payload) => api.post('/productos', payload).then(unwrap);

/** PATCH parcial: solo se envía lo que cambia (al menos un campo). `descripcion: null` la borra. */
export const actualizarProducto = (id, cambios) => api.patch(`/productos/${id}`, cambios).then(unwrap);

/** 204 si nunca se pidió; 409 PRODUCTO_CON_PEDIDOS en caso contrario (hay que desactivarlo). */
export const eliminarProducto = (id) => api.delete(`/productos/${id}`).then(unwrap);

/**
 * Sube (o reemplaza) la imagen del producto: multipart con UN archivo en el campo `imagen` (PNG, JPEG o WebP, ≤ 1 MiB).
 * `config` admite `{ signal, onUploadProgress }`. Devuelve el Producto actualizado.
 */
export function subirImagenProducto(id, archivo, config = {}) {
  const formulario = new FormData();
  formulario.append('imagen', archivo);
  return api.post(`/productos/${id}/imagen`, formulario, config).then(unwrap);
}

/** Quita la imagen (idempotente). Devuelve el Producto con `imagenUrl: null`. */
export const eliminarImagenProducto = (id) => api.delete(`/productos/${id}/imagen`).then(unwrap);

/**
 * Tienda pública de una clínica ACTIVA (solo productos activos). params: { q, categoria, pagina, limite }.
 * Devuelve `{ data: ProductoPublico[], meta }`.
 */
export const listarProductosPublicos = (clinicaId, params = {}, config = {}) =>
  api.get(`/public/clinicas/${clinicaId}/productos`, { ...config, params }).then(unwrapConMeta);

/**
 * Tienda general: productos activos de TODAS las clínicas activas, los más recientes primero. params: { q, categoria, pagina, limite }.
 * Cada producto trae la `clinica` que lo vende: { id, nombre, slug }. Devuelve `{ data: ProductoGeneral[], meta }`.
 */
export const listarProductosGenerales = (params = {}, config = {}) =>
  api.get('/public/productos', { ...config, params }).then(unwrapConMeta);

/** Detalle público de un producto activo de una clínica activa (con su clínica). 404 PRODUCTO_NO_ENCONTRADO si no está a la venta. */
export const obtenerProductoPublico = (id, config = {}) => api.get(`/public/productos/${id}`, config).then(unwrap);
