'use strict';

const { z } = require('zod');
const { contieneHtml } = require('./ficha.rules');

const DESCRIPCION_MAX = 600;
const URL_MAX = 255;
const HORARIO_MAX = 150;

// Opcional y vaciable: "" o null borran el campo (null); ausente también (PUT reemplaza la ficha completa).
const opcional = (esquema) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), esquema.nullable().optional().transform((v) => v ?? null));

// Texto plano: sin etiquetas HTML (la interfaz además lo escapa).
const textoPlano = (max) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !contieneHtml(v), 'El texto no admite etiquetas HTML');

// Solo http(s): `.url()` acepta cualquier esquema (p. ej. javascript:), el regex lo bloquea.
const enlace = z
  .string()
  .trim()
  .url()
  .max(URL_MAX)
  .regex(/^https?:\/\//i, 'La URL debe empezar por http:// o https://');

// PUT /clinicas/:id/ficha-informativa. .strict(): un campo desconocido (o un clinicaId) responde 400.
const guardarFichaSchema = z
  .object({
    descripcion: opcional(textoPlano(DESCRIPCION_MAX)),
    sitioWeb: opcional(enlace),
    facebook: opcional(enlace),
    instagram: opcional(enlace),
    horarioTexto: opcional(textoPlano(HORARIO_MAX)),
  })
  .strict();

const clinicaIdParamsSchema = z.object({ clinicaId: z.string().uuid() });
const idParamsSchema = z.object({ id: z.string().uuid() });

module.exports = { DESCRIPCION_MAX, URL_MAX, HORARIO_MAX, guardarFichaSchema, clinicaIdParamsSchema, idParamsSchema };
