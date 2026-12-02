'use strict';

const { z } = require('zod');
const { SOLO_FECHA, esDiaReal, hoyUTC } = require('../../utils/time');

// --- Piezas reutilizables ---------------------------------------------------

const nombre = z.string().trim().min(1).max(80);
// Texto libre (no hay catálogo de especies): columna VarChar(40).
const especie = z.string().trim().min(2).max(40);
const raza = z.string().trim().max(80).nullable().optional();
// 'YYYY-MM-DD' de un día real y no futuro (comparado en UTC); null/omitida = sin fecha.
const fechaNacimiento = z
  .string()
  .regex(SOLO_FECHA)
  .refine(esDiaReal, 'La fecha indicada no existe')
  .refine((v) => v <= hoyUTC(), 'La fecha de nacimiento no puede ser futura')
  .nullable()
  .optional();

// --- Esquemas ---------------------------------------------------------------

// .strict(): cualquier campo extra (p. ej. un usuarioId en el body) responde 400.
// El dueño sale del JWT, nunca del cliente. Sin .refine a nivel de objeto (el generador de la
// spec y los tests de paridad necesitan `schema.shape`).
const crearMascotaSchema = z
  .object({
    nombre,
    especie,
    raza,
    fechaNacimiento,
  })
  .strict();

// PUT = reemplazo completo: mismo esquema que el alta.
const actualizarMascotaSchema = z
  .object({
    nombre,
    especie,
    raza,
    fechaNacimiento,
  })
  .strict();

const idParamsSchema = z.object({ id: z.string().uuid() });

module.exports = { crearMascotaSchema, actualizarMascotaSchema, idParamsSchema };
