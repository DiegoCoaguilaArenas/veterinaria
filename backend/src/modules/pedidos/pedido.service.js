'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { paginar, metaPaginacion } = require('../../utils/paginacion');
const { ROLES } = require('../../constants/roles');
const { ESTADO_PEDIDO, MAX_PEDIDOS_PENDIENTES_CLIENTE, DIAS_PEDIDO_VENCIDO } = require('../../constants/tienda');
const { limiteVencimiento } = require('../../utils/vencimiento');
const rules = require('./pedido.rules');

// Reglas del módulo:
//  - El CLIENTE solo ve y cancela SUS pedidos; el personal (ADMIN_CLINICA, VETERINARIO) ve los de su clínica, que
//    sale del token. Un pedido ajeno responde 404 (no se revela que existe).
//  - La clínica de un pedido sale de los PRODUCTOS (todos de una sola clínica), nunca del cuerpo.
//  - Un pedido PENDIENTE no descuenta stock. Al CONFIRMARLO se revalida el stock dentro de una transacción con un
//    candado por clínica (mismo criterio que aceptar una solicitud de reserva): si ya no alcanza, 409 y no cambia nada.
//    Cancelar un pedido CONFIRMADO o LISTO devuelve el stock en la misma transacción.
//  - El contacto del cliente (correo, teléfono) solo lo recibe el personal de esa clínica.

const INCLUDE_CLINICA = { clinica: { select: { id: true, nombre: true, slug: true } } };
const INCLUDE_PERSONAL = {
  ...INCLUDE_CLINICA,
  cliente: { select: { id: true, nombre: true, email: true, telefono: true } },
};

const pedidoNoEncontrado = () => new AppError(404, 'PEDIDO_NO_ENCONTRADO', 'El pedido no existe');

const conflictoEstado = () =>
  new AppError(409, 'CONFLICTO_ESTADO', 'El pedido cambió de estado mientras lo modificabas. Recárgalo e inténtalo de nuevo');

/** Convierte la decisión { permitido, status, code, mensaje, detalles } de las reglas en un AppError. */
function exigir(decision) {
  if (!decision.permitido) throw new AppError(decision.status, decision.code, decision.mensaje, decision.detalles);
}

// Candados de PostgreSQL por transacción (se liberan solos al terminar). `SELECT 1 FROM ...` evita el error de Prisma
// al deserializar el tipo `void` de la función. La clave lleva un prefijo para no compartir candado con otros módulos.
//  - por clínica: serializa confirmar y cancelar pedidos (el stock es de la clínica);
//  - por cliente: serializa el conteo de sus pedidos pendientes y la creación del nuevo.
const bloquearClinica = (tx, clinicaId) =>
  tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`pedidos:${clinicaId}`}, 0))`;
const bloquearCliente = (tx, clienteId) =>
  tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${`pedidos-cliente:${clienteId}`}, 0))`;

// ---------------------------------------------------------------------------
// Alcance por rol
// ---------------------------------------------------------------------------

/** Fragmento `where` con los pedidos visibles para el usuario. */
function alcancePedidos(user) {
  switch (user.rol) {
    case ROLES.CLIENTE:
      return { clienteId: user.id };
    case ROLES.ADMIN_CLINICA:
    case ROLES.VETERINARIO:
      assertTenant(user.clinicaId);
      return { clinicaId: user.clinicaId };
    default:
      throw new AppError(403, 'ROL_NO_PERMITIDO', 'Tu rol no tiene permiso para esta acción');
  }
}

const esPersonal = (user) => user.rol !== ROLES.CLIENTE;

/** Ítems de varios pedidos agrupados por pedido (una sola consulta; el fake y Prisma no necesitan relaciones a-muchos). */
async function itemsPorPedido(pedidoIds) {
  const filas = pedidoIds.length
    ? await prisma.pedidoItem.findMany({
        where: { pedidoId: { in: pedidoIds } },
        orderBy: [{ nombreProducto: 'asc' }, { id: 'asc' }],
      })
    : [];
  const mapa = new Map(pedidoIds.map((id) => [id, []]));
  for (const fila of filas) mapa.get(fila.pedidoId).push(fila);
  return mapa;
}

const incluirSegunRol = (user) => (esPersonal(user) ? INCLUDE_PERSONAL : INCLUDE_CLINICA);

async function serializarVarios(user, pedidos) {
  const items = await itemsPorPedido(pedidos.map((p) => p.id));
  return pedidos.map((p) => rules.serializarPedido(p, items.get(p.id), { paraPersonal: esPersonal(user) }));
}

// ---------------------------------------------------------------------------
// Crear (CLIENTE)
// ---------------------------------------------------------------------------

/**
 * POST /api/pedidos — crea un pedido PENDIENTE (no descuenta stock). La clínica se deduce de los productos; el total y
 * los precios los calcula el servidor. Máximo MAX_PEDIDOS_PENDIENTES_CLIENTE pedidos PENDIENTES por cliente.
 */
async function crear(user, { items, notaCliente, metodoPago }) {
  const productos = await prisma.producto.findMany({
    where: { id: { in: items.map((i) => i.productoId) } },
    include: { clinica: { select: { id: true, estado: true } } },
  });
  const validacion = rules.validarItemsPedidos(items, productos);
  exigir(validacion);

  const total = rules.centimosANumero(
    rules.totalEnCentimos(validacion.lineas.map(({ producto, cantidad }) => ({ precioUnitario: producto.precio, cantidad })))
  );

  const id = await prisma.$transaction(
    async (tx) => {
      await bloquearCliente(tx, user.id);
      const pendientes = await tx.pedido.count({ where: { clienteId: user.id, estado: ESTADO_PEDIDO.PENDIENTE } });
      if (pendientes >= MAX_PEDIDOS_PENDIENTES_CLIENTE) {
        throw new AppError(
          409,
          'LIMITE_PEDIDOS_PENDIENTES',
          `Ya tienes ${MAX_PEDIDOS_PENDIENTES_CLIENTE} pedidos pendientes. Espera la respuesta de la clínica o cancela alguno`
        );
      }
      const pedido = await tx.pedido.create({
        data: {
          clinicaId: validacion.clinicaId,
          clienteId: user.id,
          total,
          metodoPago: metodoPago ?? null,
          notaCliente: notaCliente && notaCliente.length > 0 ? notaCliente : null,
        },
      });
      for (const { producto, cantidad } of validacion.lineas) {
        await tx.pedidoItem.create({
          data: {
            pedidoId: pedido.id,
            productoId: producto.id,
            cantidad,
            precioUnitario: producto.precio, // se copia: el historial no cambia si el precio cambia después
            nombreProducto: producto.nombre,
          },
        });
      }
      return pedido.id;
    },
    { maxWait: 5000, timeout: 10000 }
  );

  return obtener(user, id);
}

// ---------------------------------------------------------------------------
// Consulta
// ---------------------------------------------------------------------------

/** GET /api/pedidos — { pedidos, meta }: los del cliente o los de la clínica, del más reciente al más antiguo. */
async function listar(user, { estado, pagina, limite }) {
  const where = { ...alcancePedidos(user), ...(estado ? { estado } : {}) };
  const [total, pedidos] = await Promise.all([
    prisma.pedido.count({ where }),
    prisma.pedido.findMany({
      where,
      include: incluirSegunRol(user),
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...paginar({ pagina, limite }),
    }),
  ]);
  return { pedidos: await serializarVarios(user, pedidos), meta: metaPaginacion(total, { pagina, limite }) };
}

/** GET /api/pedidos/:id */
async function obtener(user, id) {
  const pedido = await prisma.pedido.findFirst({
    where: { AND: [{ id }, alcancePedidos(user)] },
    include: incluirSegunRol(user),
  });
  if (!pedido) throw pedidoNoEncontrado();
  const [serializado] = await serializarVarios(user, [pedido]);
  return serializado;
}

/**
 * GET /api/pedidos/resumen — contadores de la insignia del personal: pendientes, pendientes aún no leídos y pendientes
 * «vencidos» (sin respuesta pasados DIAS_PEDIDO_VENCIDO días; mejora C2).
 */
async function resumen(tenantId, ahora = new Date()) {
  assertTenant(tenantId);
  const pendientes = { clinicaId: tenantId, estado: ESTADO_PEDIDO.PENDIENTE };
  const [total, noLeidos, vencidos] = await Promise.all([
    prisma.pedido.count({ where: pendientes }),
    prisma.pedido.count({ where: { ...pendientes, leidoEn: null } }),
    prisma.pedido.count({ where: { ...pendientes, createdAt: { lt: limiteVencimiento(DIAS_PEDIDO_VENCIDO, ahora) } } }),
  ]);
  return { pendientes: total, noLeidos, vencidos };
}

/**
 * PATCH /api/pedidos/:id/leido — el ADMIN_CLINICA marca el pedido como visto. Idempotente: repetirlo (o hacerlo sobre
 * un pedido ya respondido) no cambia nada y responde 200. Un pedido de otra clínica responde 404.
 */
async function marcarLeido(user, id) {
  assertTenant(user.clinicaId);
  const pedido = await prisma.pedido.findFirst({ where: { id, clinicaId: user.clinicaId } });
  if (!pedido) throw pedidoNoEncontrado();
  // Condicionado a "sin leer": nunca pisa una lectura previa.
  await prisma.pedido.updateMany({ where: { id, clinicaId: user.clinicaId, leidoEn: null }, data: { leidoEn: new Date() } });
  return obtener(user, id);
}

// ---------------------------------------------------------------------------
// Cambio de estado
// ---------------------------------------------------------------------------

/**
 * Descuenta (confirmar) o devuelve (cancelar un pedido ya confirmado) el stock de los ítems. Se ejecuta DENTRO de la
 * transacción con el candado de la clínica tomado. Al descontar: si algún producto ya no alcanza, 409 STOCK_INSUFICIENTE
 * (la transacción se revierte entera); el `updateMany` condicionado a `stock >= cantidad` es la segunda barrera.
 */
async function moverStock(tx, pedido, items, sentido) {
  const productos = await tx.producto.findMany({
    where: { id: { in: items.map((i) => i.productoId) }, clinicaId: pedido.clinicaId },
  });
  const porId = new Map(productos.map((p) => [p.id, p]));

  if (sentido === 'descontar') {
    const faltantes = items
      .filter((i) => !porId.has(i.productoId) || porId.get(i.productoId).stock < i.cantidad)
      .map((i) => ({
        productoId: i.productoId,
        nombre: i.nombreProducto,
        solicitado: i.cantidad,
        disponible: porId.has(i.productoId) ? porId.get(i.productoId).stock : 0,
      }));
    if (faltantes.length > 0) {
      throw new AppError(409, 'STOCK_INSUFICIENTE', 'No hay stock suficiente para confirmar el pedido', faltantes);
    }
  }

  for (const item of items) {
    const where = { id: item.productoId, clinicaId: pedido.clinicaId };
    if (sentido === 'descontar') {
      const { count } = await tx.producto.updateMany({
        where: { ...where, stock: { gte: item.cantidad } },
        data: { stock: { decrement: item.cantidad } },
      });
      if (count === 0) {
        throw new AppError(409, 'STOCK_INSUFICIENTE', 'No hay stock suficiente para confirmar el pedido', [
          { productoId: item.productoId, nombre: item.nombreProducto, solicitado: item.cantidad, disponible: 0 },
        ]);
      }
    } else {
      await tx.producto.updateMany({ where, data: { stock: { increment: item.cantidad } } });
    }
  }
}

/**
 * PATCH /api/pedidos/:id/estado — aplica el mapa TRANSICIONES de pedido.rules.js.
 * Lectura fuera de la transacción (404 / 422 / 403 / 400) y, si cambia el stock, escritura dentro de una
 * transacción con candado por clínica que relee el pedido: dos confirmaciones o una confirmación y una
 * cancelación a la vez se serializan y la segunda recibe 409 CONFLICTO_ESTADO.
 */
async function cambiarEstado(user, id, { estado, motivoRechazo, motivoCancelacion }) {
  const pedido = await prisma.pedido.findFirst({ where: { AND: [{ id }, alcancePedidos(user)] } });
  if (!pedido) throw pedidoNoEncontrado();
  exigir(rules.puedeTransicionar({ pedido, nuevoEstado: estado, user, motivoRechazo, motivoCancelacion }));

  const ahora = new Date();
  const data = { estado };
  if (estado === ESTADO_PEDIDO.RECHAZADO) data.motivoRechazo = motivoRechazo;
  if (estado === ESTADO_PEDIDO.CANCELADO && user.rol !== ROLES.CLIENTE) data.motivoCancelacion = motivoCancelacion;
  // Responder (confirmar o rechazar) un pedido PENDIENTE: se registra cuándo y se da por leído.
  if (pedido.estado === ESTADO_PEDIDO.PENDIENTE && estado !== ESTADO_PEDIDO.CANCELADO) {
    data.respondidoEn = ahora;
    data.leidoEn = pedido.leidoEn ?? ahora;
  }

  await prisma.$transaction(
    async (tx) => {
      await bloquearClinica(tx, pedido.clinicaId);
      const actual = await tx.pedido.findFirst({ where: { id, clinicaId: pedido.clinicaId } });
      if (!actual || actual.estado !== pedido.estado) throw conflictoEstado();

      if (rules.descuentaStock(pedido.estado, estado) || rules.devuelveStock(pedido.estado, estado)) {
        const items = await tx.pedidoItem.findMany({ where: { pedidoId: id } });
        await moverStock(tx, pedido, items, rules.descuentaStock(pedido.estado, estado) ? 'descontar' : 'devolver');
      }

      const { count } = await tx.pedido.updateMany({
        where: { id, clinicaId: pedido.clinicaId, estado: pedido.estado },
        data,
      });
      if (count === 0) throw conflictoEstado();
    },
    { maxWait: 5000, timeout: 10000 }
  );

  return obtener(user, id);
}

module.exports = { crear, listar, obtener, resumen, marcarLeido, cambiarEstado };
