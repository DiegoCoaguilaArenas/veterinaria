/*
 * Estados, métodos de pago y acciones de los pedidos de la tienda (lógica pura, sin React).
 * Los nombres coinciden con los del backend (backend/src/constants/tienda.js y modules/pedidos/pedido.rules.js).
 */

import { ROLES } from './roles';

export const ESTADOS_PEDIDO = Object.freeze({
  PENDIENTE: { etiqueta: 'Pendiente', tono: 'aviso', descripcion: 'La clínica aún no responde. No se descuenta stock.' },
  CONFIRMADO: { etiqueta: 'Confirmado', tono: 'info', descripcion: 'La clínica lo confirmó y está reservando tus productos.' },
  LISTO: { etiqueta: 'Listo para recoger', tono: 'exito', descripcion: 'Ya puedes pasar a recogerlo y pagarlo en la clínica.' },
  ENTREGADO: { etiqueta: 'Entregado', tono: 'neutro', descripcion: 'Pedido entregado.' },
  CANCELADO: { etiqueta: 'Cancelado', tono: 'neutro', descripcion: 'Pedido cancelado.' },
  RECHAZADO: { etiqueta: 'Rechazado', tono: 'peligro', descripcion: 'La clínica no pudo atender este pedido.' },
});

/** Mejora C2: pasados estos días sin respuesta un pedido PENDIENTE se marca «vencido» (lo calcula el servidor) y se cierra con este motivo. */
export const DIAS_PEDIDO_VENCIDO = 7;
export const MOTIVO_CIERRE_PEDIDO = 'Sin respuesta de la clínica';

export const ORDEN_ESTADOS = Object.freeze(['PENDIENTE', 'CONFIRMADO', 'LISTO', 'ENTREGADO', 'CANCELADO', 'RECHAZADO']);

/** Etiqueta y tono de un estado; un estado desconocido se muestra tal cual en tono neutro. */
export const infoEstado = (estado) => ESTADOS_PEDIDO[estado] ?? { etiqueta: String(estado ?? ''), tono: 'neutro', descripcion: '' };

/** Métodos de pago preferidos (solo informativos: la tienda no procesa pagos). */
export const METODOS_PAGO = Object.freeze([
  { valor: 'EFECTIVO', etiqueta: 'Efectivo' },
  { valor: 'YAPE_PLIN', etiqueta: 'Yape o Plin' },
  { valor: 'TARJETA_EN_TIENDA', etiqueta: 'Tarjeta en la clínica' },
]);

export const etiquetaMetodoPago = (valor) => METODOS_PAGO.find((m) => m.valor === valor)?.etiqueta ?? '';

/** Categorías de producto (clave del backend -> nombre legible). */
export const CATEGORIAS = Object.freeze([
  { valor: 'ALIMENTO', etiqueta: 'Alimento' },
  { valor: 'ACCESORIO', etiqueta: 'Accesorios' },
  { valor: 'HIGIENE', etiqueta: 'Higiene' },
  { valor: 'MEDICAMENTO_VENTA_LIBRE', etiqueta: 'Medicamentos de venta libre' },
  { valor: 'OTRO', etiqueta: 'Otros' },
]);

export const etiquetaCategoria = (valor) => CATEGORIAS.find((c) => c.valor === valor)?.etiqueta ?? '';

/**
 * Acciones que `rol` puede aplicar a un pedido en `estado`. Cada una: { clave, etiqueta, estadoNuevo, pideMotivo, peligro }.
 *  - ADMIN_CLINICA: PENDIENTE -> confirmar (descuenta stock) o rechazar (con motivo); CONFIRMADO -> listo o cancelar (con motivo,
 *    devuelve el stock); LISTO -> entregado o cancelar (con motivo).
 *    Un PENDIENTE «vencido» (`vencido: true`, solo lo ve el personal) añade «Cerrar sin respuesta»: es un rechazo con el motivo
 *    automático MOTIVO_CIERRE_PEDIDO (mejora C2) y no pide escribirlo.
 *  - CLIENTE: solo cancelar su pedido PENDIENTE.
 *  - VETERINARIO y los demás: ninguna (solo consultan).
 */
export function accionesDePedido(estado, rol, { vencido = false } = {}) {
  if (rol === ROLES.CLIENTE) {
    return estado === 'PENDIENTE'
      ? [{ clave: 'cancelar', etiqueta: 'Cancelar pedido', estadoNuevo: 'CANCELADO', pideMotivo: false, peligro: true }]
      : [];
  }
  if (rol !== ROLES.ADMIN_CLINICA) return [];
  const confirmar = { clave: 'confirmar', etiqueta: 'Confirmar', estadoNuevo: 'CONFIRMADO', pideMotivo: false, peligro: false };
  const rechazar = { clave: 'rechazar', etiqueta: 'Rechazar', estadoNuevo: 'RECHAZADO', pideMotivo: true, peligro: true };
  const listo = { clave: 'listo', etiqueta: 'Marcar listo', estadoNuevo: 'LISTO', pideMotivo: false, peligro: false };
  const entregar = { clave: 'entregar', etiqueta: 'Marcar entregado', estadoNuevo: 'ENTREGADO', pideMotivo: false, peligro: false };
  const cancelar = { clave: 'cancelar', etiqueta: 'Cancelar', estadoNuevo: 'CANCELADO', pideMotivo: true, peligro: true };
  const cerrar = { clave: 'cerrar', etiqueta: 'Cerrar sin respuesta', estadoNuevo: 'RECHAZADO', pideMotivo: false, peligro: true };
  switch (estado) {
    case 'PENDIENTE':
      return vencido ? [confirmar, rechazar, cerrar] : [confirmar, rechazar];
    case 'CONFIRMADO':
      return [listo, cancelar];
    case 'LISTO':
      return [entregar, cancelar];
    default:
      return [];
  }
}

/** Mensaje legible de un error del backend al cambiar el estado de un pedido o al crearlo. */
export function describirErrorPedido(error) {
  switch (error?.codigo) {
    case 'STOCK_INSUFICIENTE': {
      const lista = Array.isArray(error.detalles) ? error.detalles : [];
      const partes = lista.map((d) => `«${d.nombre ?? 'Producto'}» (pides ${d.solicitado}, hay ${d.disponible})`);
      return partes.length > 0
        ? `No hay stock suficiente: ${partes.join(', ')}.`
        : 'No hay stock suficiente para uno o más productos.';
    }
    case 'PRODUCTO_NO_DISPONIBLE':
      return 'Uno o más productos ya no están disponibles. Los quitamos de tu pedido: revísalo.';
    case 'PEDIDO_MULTICLINICA':
      return 'Un pedido solo puede tener productos de una clínica.';
    case 'LIMITE_PEDIDOS_PENDIENTES':
      return 'Ya tienes 5 pedidos pendientes. Espera la respuesta de la clínica o cancela alguno.';
    case 'CONFLICTO_ESTADO':
      return 'El pedido cambió mientras lo modificabas. Se recargó la lista.';
    case 'TRANSICION_INVALIDA':
      return 'Ese cambio ya no es posible: el pedido está en otro estado. Se recargó la lista.';
    case 'PEDIDO_NO_ENCONTRADO':
      return 'El pedido ya no existe.';
    default:
      return error?.mensaje ?? 'Ocurrió un error inesperado.';
  }
}

/** ¿El error indica que lo que se ve en pantalla está desactualizado y conviene recargar? */
export const requiereRecarga = (error) => ['CONFLICTO_ESTADO', 'TRANSICION_INVALIDA', 'PEDIDO_NO_ENCONTRADO', 'STOCK_INSUFICIENTE'].includes(error?.codigo);

/**
 * URL absoluta de una imagen servida por la API (`imagenUrl` es una ruta relativa como `/public/...`). Solo admite rutas internas
 * que empiecen por una sola `/`; cualquier otra cosa (null, `//otro.dominio`, `javascript:`) devuelve null.
 */
export function urlDeImagen(ruta, baseApi = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api') {
  if (typeof ruta !== 'string' || !ruta.startsWith('/') || ruta.startsWith('//')) return null;
  const base = String(baseApi || 'http://localhost:3000/api').replace(/\/+$/, '');
  try {
    const origen = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
    const url = new URL(base + ruta, origen);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
