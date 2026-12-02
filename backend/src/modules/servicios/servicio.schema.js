'use strict';

const { z } = require('zod');
const { ICONOS } = require('../../constants/iconos');
const { CLAVES_ETIQUETAS } = require('../../constants/etiquetas');

// --- Piezas reutilizables ---------------------------------------------------

const nombre = z.string().trim().min(2).max(80);
const descripcion = z.string().trim().max(500).nullish();
const nombreIcono = z.enum(ICONOS);
// Etiqueta opcional del catálogo cerrado (constants/etiquetas.js): alimenta la búsqueda de clínicas por necesidad.
const etiqueta = z.enum(CLAVES_ETIQUETAS).nullish();
// Entero entre 5 y 480 minutos, múltiplo de 5 (por defecto 30).
const duracionMin = z.number().int().min(5).max(480).multipleOf(5).default(30);
// Mayor o igual a 0, con 2 decimales como máximo (columna Decimal(10,2)).
const precio = z.number().min(0).max(99999999.99).multipleOf(0.01).nullish();

// --- Esquemas ---------------------------------------------------------------

// .strict(): cualquier campo extra (p. ej. un clinicaId en el body) responde 400.
// El tenant sale del JWT, nunca del cliente.
const crearServicioSchema = z
  .object({
    nombre,
    descripcion,
    nombreIcono,
    etiqueta,
    duracionMin,
    precio,
    activo: z.boolean().default(true),
  })
  .strict();

// PUT = reemplazo completo: mismo esquema sin `activo` (eso va por PATCH /:id/estado).
const actualizarServicioSchema = z
  .object({
    nombre,
    descripcion,
    nombreIcono,
    etiqueta,
    duracionMin,
    precio,
  })
  .strict();

const estadoServicioSchema = z.object({ activo: z.boolean() }).strict();

const idParamsSchema = z.object({ id: z.string().uuid() });

// ?activo=true|false (z.coerce.boolean() NO sirve: "false" se convertiría en true).
const listarServiciosQuerySchema = z.object({
  activo: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

const clinicaIdParamsSchema = z.object({ clinicaId: z.string().uuid() });

module.exports = {
  crearServicioSchema,
  actualizarServicioSchema,
  estadoServicioSchema,
  idParamsSchema,
  listarServiciosQuerySchema,
  clinicaIdParamsSchema,
};
