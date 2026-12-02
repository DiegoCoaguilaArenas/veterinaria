import api, { unwrap, unwrapConMeta } from './api';

/*
 * Endpoints de Pedidos (tienda de la clínica). Contrato real: backend/src/docs/openapi/rutas/pedidos.js.
 * `config` permite pasar `{ signal }` para cancelar. Los listados devuelven `{ data, meta }`.
 *
 * Pedido: { id, codigo, estado, total, metodoPago, notaCliente, motivoRechazo, motivoCancelacion, respondidoEn,
 *   createdAt, updatedAt, clinica: { id, nombre, slug }, items: [{ id, productoId, nombre, cantidad, precioUnitario, subtotal }] }
 *   El PERSONAL recibe además `leido` y `cliente: { id, nombre, email, telefono }` (el CLIENTE nunca).
 * Estados: PENDIENTE (no descuenta stock) · CONFIRMADO (descuenta) · LISTO · ENTREGADO · CANCELADO · RECHAZADO.
 */

/**
 * El CLIENTE hace un pedido. payload: { items: [{ productoId, cantidad }], notaCliente?, metodoPago? }.
 * El precio, el nombre y el total los calcula el servidor (no se envían) y la clínica sale de los productos.
 * Errores útiles: 409 STOCK_INSUFICIENTE (details: [{ productoId, nombre, solicitado, disponible }]),
 * 422 PRODUCTO_NO_DISPONIBLE (details: [{ productoId }]), 422 PEDIDO_MULTICLINICA, 409 LIMITE_PEDIDOS_PENDIENTES.
 */
export const crearPedido = (payload) => api.post('/pedidos', payload).then(unwrap);

/** CLIENTE: sus pedidos. ADMIN_CLINICA y VETERINARIO: los de su clínica. params: { estado, pagina, limite }. */
export const listarPedidos = (params = {}, config = {}) => api.get('/pedidos', { ...config, params }).then(unwrapConMeta);

export const obtenerPedido = (id, config = {}) => api.get(`/pedidos/${id}`, config).then(unwrap);

/** ADMIN_CLINICA: contadores de la insignia. @returns {Promise<{ pendientes: number, noLeidos: number }>} */
export const resumenPedidos = (config = {}) => api.get('/pedidos/resumen', config).then(unwrap);

/** ADMIN_CLINICA: marca el pedido como visto (idempotente). Devuelve el Pedido con `leido: true`. */
export const marcarPedidoLeido = (id) => api.patch(`/pedidos/${id}/leido`).then(unwrap);

/**
 * Cambio de estado. Cuerpo: { estado, motivoRechazo?, motivoCancelacion? }.
 *  - ADMIN_CLINICA: CONFIRMADO (descuenta stock), RECHAZADO (motivoRechazo 5-500), LISTO, ENTREGADO, CANCELADO de uno ya
 *    confirmado o listo (motivoCancelacion 5-500; devuelve el stock).
 *  - CLIENTE: solo CANCELADO de su pedido PENDIENTE.
 */
export const cambiarEstadoPedido = (id, cuerpo) => api.patch(`/pedidos/${id}/estado`, cuerpo).then(unwrap);

export const confirmarPedido = (id) => cambiarEstadoPedido(id, { estado: 'CONFIRMADO' });
export const rechazarPedido = (id, motivoRechazo) => cambiarEstadoPedido(id, { estado: 'RECHAZADO', motivoRechazo });
export const marcarPedidoListo = (id) => cambiarEstadoPedido(id, { estado: 'LISTO' });
export const entregarPedido = (id) => cambiarEstadoPedido(id, { estado: 'ENTREGADO' });
export const cancelarPedidoCliente = (id) => cambiarEstadoPedido(id, { estado: 'CANCELADO' });
export const cancelarPedidoClinica = (id, motivoCancelacion) => cambiarEstadoPedido(id, { estado: 'CANCELADO', motivoCancelacion });
