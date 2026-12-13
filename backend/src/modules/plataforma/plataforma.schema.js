'use strict';

const { z } = require('zod');
const { ROLES_PLATAFORMA, INVITACION_NOMBRE_MIN, NOMBRE_MAX, EMAIL_MAX } = require('../../constants/plataforma');
const { contieneHtml } = require('../recomendaciones/recomendacion.rules');

const nombre = z
  .string()
  .trim()
  .min(INVITACION_NOMBRE_MIN)
  .max(NOMBRE_MAX)
  .refine((v) => !contieneHtml(v), 'El texto no admite etiquetas HTML');
// Se guarda en minúsculas y sin espacios (igual que el registro).
const email = z.string().trim().toLowerCase().email().max(EMAIL_MAX);
const rol = z.enum(ROLES_PLATAFORMA);

// POST /plataforma/invitaciones. .strict(): campos desconocidos (clinicaId, password...) responden 400.
const crearInvitacionSchema = z.object({ nombre, email, rol }).strict();

// PATCH /plataforma/usuarios/:id/estado
const estadoUsuarioSchema = z.object({ activo: z.boolean() }).strict();

// POST /public/invitaciones/:token/aceptar — misma regla de contraseña que el registro.
const aceptarInvitacionSchema = z.object({ password: z.string().min(8).max(72) }).strict();

const idParamsSchema = z.object({ id: z.string().uuid() });
// El token son 43 caracteres base64url; se acota el largo para no procesar basura.
const tokenParamsSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{20,64}$/, 'El enlace de invitación no es válido') });

module.exports = { crearInvitacionSchema, estadoUsuarioSchema, aceptarInvitacionSchema, idParamsSchema, tokenParamsSchema };
