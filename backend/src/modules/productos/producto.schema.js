'use strict';

const { z } = require('zod');
const { CATEGORIA_PRODUCTO } = require('../../constants/tienda');
const { camposPaginacion } = require('../../utils/paginacion');

// --- Piezas reutilizables ---------------------------------------------------

const CATEGORIAS = Object.values(CATEGORIA_PRODUCTO);

const nombre = z.string().trim().min(2).max(100);
const descripcion = z.string().trim().max(1000).nullish();
// Mayor o igual a 0, con 2 decimales como máximo (columna Decimal(10,2)).
const precio = z.number().min(0).max(99999999.99).multipleOf(0.01);
const stock = z.number().int().min(0).max(1000000);
const categoria = z.enum(CATEGORIAS);

const texto = z.string().trim().min(1).max(100);

// ?activo=true|false (z.coerce.boolean() NO sirve: "false" se convertiría en true).
const booleanoQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

// --- Cuerpos ----------------------------------------------------------------

// .strict(): cualquier campo extra (p. ej. un clinicaId o una imagenClave en el body) responde 400.
// El tenant sale del JWT, nunca del cliente.
const crearProductoSchema = z
  .object({
    nombre,
    descripcion,
    precio,
    stock: stock.default(0),
    categoria: categoria.default(CATEGORIA_PRODUCTO.OTRO),
    activo: z.boolean().default(true),
  })
  .strict();

// PUT = reemplazo: se envía el producto completo. Solo `descripcion` es opcional (ausente o vacía -> null); `stock`,
// `categoria` y `activo` son obligatorios para que un cuerpo incompleto no ponga el stock a 0 sin querer.
// La imagen no cambia aquí (va por /productos/:id/imagen).
const reemplazarProductoSchema = z.object({ nombre, descripcion, precio, stock, categoria, activo: z.boolean() }).strict();

// PATCH = cambio parcial: solo se modifica lo enviado (al menos un campo). La imagen va por /productos/:id/imagen.
const actualizarProductoSchema = z
  .object({
    nombre: nombre.optional(),
    descripcion,
    precio: precio.optional(),
    stock: stock.optional(),
    categoria: categoria.optional(),
    activo: z.boolean().optional(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (Object.values(valor).every((v) => v === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Envía al menos un campo para modificar' });
    }
  });

// --- Query y parámetros -----------------------------------------------------

// GET /productos (panel): filtros + paginación.
const listarProductosQuerySchema = z
  .object({
    q: texto.optional(),
    categoria: categoria.optional(),
    activo: booleanoQuery.optional(),
    bajoStock: booleanoQuery.optional(),
    ...camposPaginacion(),
  })
  .strict();

// GET /public/clinicas/:clinicaId/productos
const listarProductosPublicosQuerySchema = z
  .object({
    q: texto.optional(),
    categoria: categoria.optional(),
    ...camposPaginacion(),
  })
  .strict();

const idParamsSchema = z.object({ id: z.string().uuid() });
const clinicaIdParamsSchema = z.object({ clinicaId: z.string().uuid() });
const imagenPublicaParamsSchema = z.object({ clinicaId: z.string().uuid(), id: z.string().uuid() });

module.exports = {
  crearProductoSchema,
  reemplazarProductoSchema,
  actualizarProductoSchema,
  listarProductosQuerySchema,
  listarProductosPublicosQuerySchema,
  idParamsSchema,
  clinicaIdParamsSchema,
  imagenPublicaParamsSchema,
};
