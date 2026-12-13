'use strict';

const { z } = require('zod');
const {
  ESTILO_BANNER,
  BANNER_TITULO_MAX,
  BANNER_TEXTO_MAX,
  BANNER_BOTON_MAX,
  BANNER_ENLACE_MAX,
  BANNER_ORDEN_MAX,
  DESTACADAS_MAX,
} = require('../../constants/inicio');
const { contieneHtml } = require('../recomendaciones/recomendacion.rules');
const { esEnlacePermitido } = require('./inicio.rules');

const MENSAJE_HTML = 'El texto no admite etiquetas HTML';
const MENSAJE_ENLACE = 'El enlace debe ser una ruta interna (/clinicas) o una URL http(s)';

// Texto plano: sin etiquetas HTML (la interfaz además lo escapa).
const textoPlano = (max, min = 1) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine((v) => !contieneHtml(v), MENSAJE_HTML);
const enlace = z.string().trim().max(BANNER_ENLACE_MAX).refine(esEnlacePermitido, MENSAJE_ENLACE);
const estilo = z.enum(Object.values(ESTILO_BANNER));
const orden = z.number().int().min(0).max(BANNER_ORDEN_MAX);

// "" o null vacían un campo opcional (null en la BD).
const vaciable = (esquema) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), esquema.nullable());

const crearBannerSchema = z
  .object({
    titulo: textoPlano(BANNER_TITULO_MAX, 3),
    texto: vaciable(textoPlano(BANNER_TEXTO_MAX)).optional(),
    etiquetaBoton: vaciable(textoPlano(BANNER_BOTON_MAX)).optional(),
    enlace: vaciable(enlace).optional(),
    estilo: estilo.default(ESTILO_BANNER.PRIMARIO),
    orden: orden.optional(),
    activo: z.boolean().default(true),
  })
  .strict();

const actualizarBannerSchema = z
  .object({
    titulo: textoPlano(BANNER_TITULO_MAX, 3).optional(),
    texto: vaciable(textoPlano(BANNER_TEXTO_MAX)).optional(),
    etiquetaBoton: vaciable(textoPlano(BANNER_BOTON_MAX)).optional(),
    enlace: vaciable(enlace).optional(),
    estilo: estilo.optional(),
    orden: orden.optional(),
    activo: z.boolean().optional(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (Object.values(valor).every((v) => v === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Envía al menos un campo para modificar' });
    }
  });

// PUT /destacados/clinicas: la lista COMPLETA y ordenada (vacía = volver a la selección automática).
const destacadasSchema = z
  .object({
    clinicaIds: z
      .array(z.string().uuid())
      .max(DESTACADAS_MAX)
      .refine((ids) => new Set(ids).size === ids.length, 'No puede haber clínicas repetidas'),
  })
  .strict();

// GET /public/clinicas/destacadas
const destacadasPublicasQuerySchema = z
  .object({ limite: z.coerce.number().int().min(1).max(DESTACADAS_MAX).optional() })
  .strict();

const idParamsSchema = z.object({ id: z.string().uuid() });

module.exports = {
  MENSAJE_HTML,
  MENSAJE_ENLACE,
  crearBannerSchema,
  actualizarBannerSchema,
  destacadasSchema,
  destacadasPublicasQuerySchema,
  idParamsSchema,
};
