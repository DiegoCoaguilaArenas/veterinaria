'use strict';

// Reglas puras del módulo pedidos (sin acceso a BD ni a Express): total en céntimos, máquina de estados,
// validación de los productos pedidos y serialización (el contacto del cliente solo para el personal).

const { ROLES } = require('../../constants/roles');
const { ESTADO_CLINICA } = require('../../constants/estados');
const { ESTADO_PEDIDO, ESTADOS_PEDIDO_CON_STOCK, DIAS_PEDIDO_VENCIDO } = require('../../constants/tienda');
const { superaDias } = require('../../utils/vencimiento');

const { ADMIN_CLINICA, CLIENTE } = ROLES;

const MOTIVO_MIN = 5;
const MOTIVO_MAX = 500;

const permitir = () => ({ permitido: true });
const denegar = (status, code, mensaje, detalles) => ({ permitido: false, status, code, mensaje, detalles });

// --- Dinero -----------------------------------------------------------------

/** Precio (número con ≤ 2 decimales) -> céntimos enteros. Nunca se suman decimales flotantes. */
const aCentimos = (precio) => Math.round(Number(precio) * 100);

/** Total de las líneas { precioUnitario, cantidad } en céntimos enteros. */
const totalEnCentimos = (lineas) => lineas.reduce((acc, l) => acc + aCentimos(l.precioUnitario) * l.cantidad, 0);

/** Céntimos enteros -> número con 2 decimales (la columna es Decimal(10,2)). */
const centimosANumero = (centimos) => centimos / 100;

/** Código corto legible de un pedido (primeros 8 caracteres de su id, en mayúsculas). */
const codigoDePedido = (id) => id.slice(0, 8).toUpperCase();

// --- Máquina de estados -------------------------------------------------------

/**
 * Transiciones permitidas: estado actual -> nuevo estado -> roles que pueden hacerla.
 *  PENDIENTE  -> CONFIRMADO (ADMIN: descuenta stock) · RECHAZADO (ADMIN, con motivo) · CANCELADO (CLIENTE, el suyo)
 *  CONFIRMADO -> LISTO (ADMIN) · CANCELADO (ADMIN, con motivo: devuelve el stock)
 *  LISTO      -> ENTREGADO (ADMIN) · CANCELADO (ADMIN, con motivo: devuelve el stock)
 * Finales: ENTREGADO, CANCELADO, RECHAZADO.
 */
const TRANSICIONES = Object.freeze({
  [ESTADO_PEDIDO.PENDIENTE]: Object.freeze({
    [ESTADO_PEDIDO.CONFIRMADO]: [ADMIN_CLINICA],
    [ESTADO_PEDIDO.RECHAZADO]: [ADMIN_CLINICA],
    [ESTADO_PEDIDO.CANCELADO]: [CLIENTE],
  }),
  [ESTADO_PEDIDO.CONFIRMADO]: Object.freeze({
    [ESTADO_PEDIDO.LISTO]: [ADMIN_CLINICA],
    [ESTADO_PEDIDO.CANCELADO]: [ADMIN_CLINICA],
  }),
  [ESTADO_PEDIDO.LISTO]: Object.freeze({
    [ESTADO_PEDIDO.ENTREGADO]: [ADMIN_CLINICA],
    [ESTADO_PEDIDO.CANCELADO]: [ADMIN_CLINICA],
  }),
  [ESTADO_PEDIDO.ENTREGADO]: Object.freeze({}),
  [ESTADO_PEDIDO.CANCELADO]: Object.freeze({}),
  [ESTADO_PEDIDO.RECHAZADO]: Object.freeze({}),
});

/** Roles que pueden hacer la transición, o null si no existe. */
const rolesDeTransicion = (actual, nuevo) => (TRANSICIONES[actual] && TRANSICIONES[actual][nuevo]) || null;

/** Confirmar descuenta stock (PENDIENTE -> CONFIRMADO). */
const descuentaStock = (actual, nuevo) => actual === ESTADO_PEDIDO.PENDIENTE && nuevo === ESTADO_PEDIDO.CONFIRMADO;

/** Cancelar un pedido que ya descontó stock lo devuelve (CONFIRMADO o LISTO -> CANCELADO). */
const devuelveStock = (actual, nuevo) => nuevo === ESTADO_PEDIDO.CANCELADO && ESTADOS_PEDIDO_CON_STOCK.includes(actual);

/**
 * ¿Puede este usuario hacer este cambio de estado? Orden: transición existente (422) -> rol (403) -> motivo (400).
 * Se asume que el pedido ya es visible para el usuario (si no, el servicio responde 404 antes).
 *  - RECHAZADO exige `motivoRechazo` (5-500; ya lo garantiza el esquema Zod, aquí se repite por seguridad).
 *  - El ADMIN que cancela un pedido ya CONFIRMADO o LISTO exige `motivoCancelacion` (se lo explica al cliente).
 */
function puedeTransicionar({ pedido, nuevoEstado, user, motivoRechazo, motivoCancelacion }) {
  const roles = rolesDeTransicion(pedido.estado, nuevoEstado);
  if (!roles) {
    return denegar(422, 'TRANSICION_INVALIDA', `No se puede pasar un pedido de ${pedido.estado} a ${nuevoEstado}`);
  }
  if (!roles.includes(user.rol)) {
    return denegar(403, 'ROL_NO_PERMITIDO', 'Tu rol no puede realizar este cambio de estado');
  }
  if (nuevoEstado === ESTADO_PEDIDO.RECHAZADO && !motivoRechazo) {
    return denegar(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
      { campo: 'motivoRechazo', mensaje: 'Indica el motivo del rechazo' },
    ]);
  }
  if (devuelveStock(pedido.estado, nuevoEstado) && !motivoCancelacion) {
    return denegar(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
      { campo: 'motivoCancelacion', mensaje: 'Indica el motivo de la cancelación' },
    ]);
  }
  return permitir();
}

// --- Validación de lo pedido --------------------------------------------------

/**
 * Comprueba los ítems pedidos contra las filas de producto (con su clínica) leídas de la BD.
 *  - Cada producto debe existir, estar activo y ser de una clínica ACTIVA (si no: 422 PRODUCTO_NO_DISPONIBLE).
 *  - Todos deben ser de UNA sola clínica (422 PEDIDO_MULTICLINICA).
 *  - Cada cantidad debe caber en el stock actual (409 STOCK_INSUFICIENTE; el stock NO se descuenta al pedir).
 * Devuelve { permitido: true, clinicaId, lineas } con las líneas en el orden pedido, o la decisión de rechazo.
 *
 * @param {{ productoId: string, cantidad: number }[]} solicitados
 * @param {object[]} productos  Filas de producto con `clinica: { estado }` incluida.
 */
function validarItemsPedidos(solicitados, productos) {
  const porId = new Map(productos.map((p) => [p.id, p]));
  const lineas = [];
  const noDisponibles = [];

  for (const { productoId, cantidad } of solicitados) {
    const producto = porId.get(productoId);
    if (!producto || !producto.activo || producto.clinica.estado !== ESTADO_CLINICA.ACTIVA) {
      noDisponibles.push({ productoId, mensaje: 'El producto no existe o ya no está disponible' });
    } else {
      lineas.push({ producto, cantidad });
    }
  }
  if (noDisponibles.length > 0) {
    return denegar(422, 'PRODUCTO_NO_DISPONIBLE', 'Uno o más productos ya no están disponibles', noDisponibles);
  }

  const clinicas = new Set(lineas.map((l) => l.producto.clinicaId));
  if (clinicas.size > 1) {
    return denegar(422, 'PEDIDO_MULTICLINICA', 'Un pedido solo puede tener productos de una clínica');
  }

  const sinStock = lineas
    .filter((l) => l.cantidad > l.producto.stock)
    .map((l) => ({ productoId: l.producto.id, nombre: l.producto.nombre, solicitado: l.cantidad, disponible: l.producto.stock }));
  if (sinStock.length > 0) {
    return denegar(409, 'STOCK_INSUFICIENTE', 'No hay stock suficiente para uno o más productos', sinStock);
  }

  return { permitido: true, clinicaId: [...clinicas][0], lineas };
}

// --- Vencidos (mejora C2) ---------------------------------------------------------

/** Un pedido PENDIENTE sin respuesta pasados DIAS_PEDIDO_VENCIDO días está «vencido». Se calcula, no se guarda. */
const estaVencido = (pedido, ahora = new Date()) =>
  pedido.estado === ESTADO_PEDIDO.PENDIENTE && superaDias(pedido.createdAt, DIAS_PEDIDO_VENCIDO, ahora);

// --- Serialización --------------------------------------------------------------

function serializarItem(item) {
  const precioUnitario = Number(item.precioUnitario);
  return {
    id: item.id,
    productoId: item.productoId,
    nombre: item.nombreProducto,
    cantidad: item.cantidad,
    precioUnitario,
    subtotal: centimosANumero(aCentimos(precioUnitario) * item.cantidad),
  };
}

/**
 * Pedido tal como se devuelve. `items` son las filas de pedidoItem (se consultan aparte: sin relaciones a-muchos).
 * Vista del PERSONAL (`paraPersonal`): añade `leido`, `vencido` y los datos de contacto del cliente (nombre, correo
 * y teléfono: solo el personal de esa clínica los ve). Vista del CLIENTE: nada de eso.
 */
function serializarPedido(pedido, items, { paraPersonal = false, ahora = new Date() } = {}) {
  const base = {
    id: pedido.id,
    codigo: codigoDePedido(pedido.id),
    estado: pedido.estado,
    total: Number(pedido.total),
    metodoPago: pedido.metodoPago,
    notaCliente: pedido.notaCliente,
    motivoRechazo: pedido.motivoRechazo,
    motivoCancelacion: pedido.motivoCancelacion,
    respondidoEn: pedido.respondidoEn,
    createdAt: pedido.createdAt,
    updatedAt: pedido.updatedAt,
    clinica: pedido.clinica ? { id: pedido.clinica.id, nombre: pedido.clinica.nombre, slug: pedido.clinica.slug } : undefined,
    items: items.map(serializarItem),
  };
  if (!paraPersonal) return base;
  return {
    ...base,
    leido: pedido.leidoEn !== null,
    vencido: estaVencido(pedido, ahora),
    cliente: pedido.cliente
      ? { id: pedido.cliente.id, nombre: pedido.cliente.nombre, email: pedido.cliente.email, telefono: pedido.cliente.telefono }
      : undefined,
  };
}

module.exports = {
  MOTIVO_MIN,
  MOTIVO_MAX,
  TRANSICIONES,
  aCentimos,
  totalEnCentimos,
  centimosANumero,
  codigoDePedido,
  estaVencido,
  rolesDeTransicion,
  descuentaStock,
  devuelveStock,
  puedeTransicionar,
  validarItemsPedidos,
  serializarItem,
  serializarPedido,
};
