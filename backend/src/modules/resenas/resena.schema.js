'use strict';

const { z } = require('zod');
const { CALIFICACION_MIN, CALIFICACION_MAX, COMENTARIO_MAX, POPULARES_MAX } = require('../../constants/resenas');
const { camposPaginacion } = require('../../utils/paginacion');
const { contieneHtml } = require('../recomendaciones/recomendacion.rules');

const calificacion = z.number().int().min(CALIFICACION_MIN).max(CALIFICACION_MAX);
// "" o null quitan el comentario; texto plano (sin etiquetas HTML).
const comentario = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z
    .string()
    .trim()
    .max(COMENTARIO_MAX)
    .refine((v) => !contieneHtml(v), 'El texto no admite etiquetas HTML')
    .nullable()
);

// POST /resenas. .strict(): un clinicaId o un clienteId en el cuerpo responde 400 (salen de la cita y del token).
const crearResenaSchema = z.object({ citaId: z.string().uuid(), calificacion, comentario: comentario.optional() }).strict();

// PATCH /resenas/:id — cambio parcial (al menos un campo).
const actualizarResenaSchema = z
  .object({ calificacion: calificacion.optional(), comentario: comentario.optional() })
  .strict()
  .superRefine((valor, ctx) => {
    if (Object.values(valor).every((v) => v === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Envía al menos un campo para modificar' });
    }
  });

// GET /public/clinicas/:clinicaId/resenas
const listarResenasQuerySchema = z.object({ ...camposPaginacion() }).strict();

// GET /public/clinicas/populares
const popularesQuerySchema = z.object({ limite: z.coerce.number().int().min(1).max(POPULARES_MAX).optional() }).strict();

const idParamsSchema = z.object({ id: z.string().uuid() });
const clinicaIdParamsSchema = z.object({ clinicaId: z.string().uuid() });

module.exports = {
  crearResenaSchema,
  actualizarResenaSchema,
  listarResenasQuerySchema,
  popularesQuerySchema,
  idParamsSchema,
  clinicaIdParamsSchema,
};
