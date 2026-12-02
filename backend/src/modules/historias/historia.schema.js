'use strict';

const { z } = require('zod');
const { MAX_TEXTO_HISTORIA } = require('./historia.rules');

// Texto libre opcional: omitido o null -> null; la cadena vacía también se guarda como null (lo hace
// el servicio). PUT = reemplazo, por eso es el mismo esquema que el alta.
const textoOpcional = z.string().trim().max(MAX_TEXTO_HISTORIA).nullable().optional();

// .strict(): cualquier campo extra (p. ej. un citaId en el body) responde 400; la cita sale de la URL.
// Sin .refine a nivel de objeto (el generador de la spec y los tests de paridad necesitan `schema.shape`).
const historiaSchema = z
  .object({
    diagnostico: z.string().trim().min(3).max(MAX_TEXTO_HISTORIA),
    receta: textoOpcional,
    observaciones: textoOpcional,
  })
  .strict();

const idParamsSchema = z.object({ id: z.string().uuid() });

module.exports = { historiaSchema, idParamsSchema };
