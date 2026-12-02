'use strict';

const { z } = require('zod');
const { SLUG_RE } = require('../clinicas/clinica.rules');
const { MAX_TEXTO_CHAT } = require('./normalizar');

// Slug de clínica: se recorta y pasa a minúsculas ANTES de validar el formato (igual que
// `slugParamsSchema` de clinica.schema.js, así el mismo slug vale en la URL y en el chat).
const slugSchema = z.string().trim().toLowerCase().min(3).max(80).regex(SLUG_RE);

// POST /chatbot/mensajes (y base del mensaje por socket). `.strict()`: un campo extra responde 400.
// Sin `.refine` a nivel de objeto: se mantiene `shape` accesible (la documentación y sus tests lo leen).
const mensajeChatbotSchema = z
  .object({
    texto: z.string().trim().min(1).max(MAX_TEXTO_CHAT),
    clinicaSlug: slugSchema.optional(),
  })
  .strict();

// GET /chatbot/bienvenida?clinicaSlug=
const bienvenidaQuerySchema = z.object({ clinicaSlug: slugSchema.optional() }).strict();

// `chat:mensaje` del socket: el mensaje más un id de correlación elegido por el cliente.
const mensajeSocketSchema = mensajeChatbotSchema
  .extend({ id: z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/) })
  .strict();

module.exports = { slugSchema, mensajeChatbotSchema, bienvenidaQuerySchema, mensajeSocketSchema };
