'use strict';

const { z } = require('zod');

// Email: se recorta y pasa a minúsculas ANTES de validar el formato (el orden importa).
const email = z.string().trim().toLowerCase().email().max(254);

// bcrypt solo considera los primeros 72 bytes: se limita a 72 caracteres.
const registerSchema = z
  .object({
    nombre: z.string().trim().min(2).max(100),
    email,
    password: z.string().min(8).max(72),
    telefono: z.string().trim().min(6).max(30).optional(),
  })
  .strict();

const loginSchema = z
  .object({
    email,
    password: z.string().min(1).max(72),
  })
  .strict();

// Cambio de contraseña del usuario autenticado. La actual solo se compara (min 1); la nueva sigue
// las mismas reglas que el registro.
const cambiarPasswordSchema = z
  .object({
    passwordActual: z.string().min(1).max(72),
    passwordNueva: z.string().min(8).max(72),
  })
  .strict();

module.exports = { registerSchema, loginSchema, cambiarPasswordSchema, email };
