'use strict';

const { z } = require('zod');
const { ESTADO_PEDIDO, METODO_PAGO, MAX_ITEMS_PEDIDO, MAX_CANTIDAD_ITEM } = require('../../constants/tienda');
const { camposPaginacion } = require('../../utils/paginacion');
const { MOTIVO_MIN, MOTIVO_MAX } = require('./pedido.rules');

const uuid = z.string().uuid();

// Una línea del pedido: SOLO el producto y la cantidad. El precio, el nombre y el total los pone el servidor
// (nunca el cliente): un campo `precio` o `total` en el cuerpo responde 400.
const itemSchema = z
  .object({
    productoId: uuid,
    cantidad: z.number().int().min(1).max(MAX_CANTIDAD_ITEM),
  })
  .strict();

// POST /api/pedidos
// La clínica NO viaja en el cuerpo: sale de los productos (todos deben ser de una sola clínica).
const crearPedidoSchema = z
  .object({
    items: z
      .array(itemSchema)
      .min(1)
      .max(MAX_ITEMS_PEDIDO)
      .refine((items) => new Set(items.map((i) => i.productoId)).size === items.length, 'No repitas un producto: suma sus cantidades'),
    notaCliente: z.string().trim().max(500).nullish(),
    metodoPago: z.enum(Object.values(METODO_PAGO)).nullish(), // solo informativo: la tienda no procesa pagos
  })
  .strict();

// PATCH /api/pedidos/:id/estado
// RECHAZADO exige motivoRechazo (de 5 a 500 caracteres). La cancelación del ADMIN sobre un pedido confirmado exige
// motivoCancelacion, pero eso depende del estado actual y del rol: lo comprueba pedido.rules.
const cambiarEstadoPedidoSchema = z
  .object({
    estado: z.enum(Object.values(ESTADO_PEDIDO)),
    motivoRechazo: z.string().trim().min(MOTIVO_MIN).max(MOTIVO_MAX).optional(),
    motivoCancelacion: z.string().trim().min(MOTIVO_MIN).max(MOTIVO_MAX).optional(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (valor.estado === ESTADO_PEDIDO.RECHAZADO && valor.motivoRechazo === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['motivoRechazo'],
        message: `Indica el motivo del rechazo (de ${MOTIVO_MIN} a ${MOTIVO_MAX} caracteres)`,
      });
    }
  });

// GET /api/pedidos?estado&pagina&limite
const listarPedidosQuerySchema = z
  .object({
    estado: z.enum(Object.values(ESTADO_PEDIDO)).optional(),
    ...camposPaginacion(),
  })
  .strict();

const idParamsSchema = z.object({ id: uuid });

module.exports = { crearPedidoSchema, cambiarEstadoPedidoSchema, listarPedidosQuerySchema, idParamsSchema };
