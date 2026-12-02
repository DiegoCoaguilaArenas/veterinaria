'use strict';

const { z } = require('zod');
const { CLAVES_ESPECIE } = require('../../constants/especies');
const {
  CATEGORIA_RECOMENDACION,
  TITULO_MIN,
  TITULO_MAX,
  CONTENIDO_MIN,
  CONTENIDO_MAX,
} = require('../../constants/recomendaciones');
const { camposPaginacion } = require('../../utils/paginacion');
const { contieneHtml } = require('./recomendacion.rules');

const MENSAJE_HTML = 'El texto no admite etiquetas HTML';

// Texto plano: sin etiquetas HTML (la interfaz además lo escapa).
const sinHtml = (esquema) => esquema.refine((v) => !contieneHtml(v), MENSAJE_HTML);

const especie = z.enum(CLAVES_ESPECIE);
const categoria = z.enum(Object.values(CATEGORIA_RECOMENDACION));
const titulo = sinHtml(z.string().trim().min(TITULO_MIN).max(TITULO_MAX));
const contenido = sinHtml(z.string().trim().min(CONTENIDO_MIN).max(CONTENIDO_MAX));

// ?activa=true|false (z.coerce.boolean() NO sirve: "false" se convertiría en true).
const booleanoQuery = z.enum(['true', 'false']).transform((v) => v === 'true');

// POST /recomendaciones. .strict(): un clinicaId o un autorId en el cuerpo responde 400 (salen del token).
const crearRecomendacionSchema = z
  .object({ especie, categoria, titulo, contenido, activa: z.boolean().default(true) })
  .strict();

// PATCH /recomendaciones/:id — cambio parcial (al menos un campo).
const actualizarRecomendacionSchema = z
  .object({
    especie: especie.optional(),
    categoria: categoria.optional(),
    titulo: titulo.optional(),
    contenido: contenido.optional(),
    activa: z.boolean().optional(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (Object.values(valor).every((v) => v === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Envía al menos un campo para modificar' });
    }
  });

// GET /recomendaciones (panel): filtros + paginación. `mias=true` deja solo las del usuario.
const listarRecomendacionesQuerySchema = z
  .object({
    especie: especie.optional(),
    categoria: categoria.optional(),
    activa: booleanoQuery.optional(),
    mias: booleanoQuery.optional(),
    ...camposPaginacion(),
  })
  .strict();

// GET /public/clinicas/:clinicaId/recomendaciones
const listarRecomendacionesPublicasQuerySchema = z
  .object({ especie: especie.optional(), categoria: categoria.optional(), ...camposPaginacion() })
  .strict();

const idParamsSchema = z.object({ id: z.string().uuid() });
const clinicaIdParamsSchema = z.object({ clinicaId: z.string().uuid() });

module.exports = {
  MENSAJE_HTML,
  crearRecomendacionSchema,
  actualizarRecomendacionSchema,
  listarRecomendacionesQuerySchema,
  listarRecomendacionesPublicasQuerySchema,
  idParamsSchema,
  clinicaIdParamsSchema,
};
