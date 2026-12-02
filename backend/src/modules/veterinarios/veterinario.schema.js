'use strict';

const { z } = require('zod');
const { email } = require('../auth/auth.schema');

// --- Piezas reutilizables ---------------------------------------------------

const nombre = z.string().trim().min(2).max(100);
// bcrypt solo considera los primeros 72 bytes: se limita a 72 caracteres.
const password = z.string().min(8).max(72);
const telefono = z.string().trim().min(6).max(30).nullable().optional();

// --- Esquemas ---------------------------------------------------------------

// .strict(): `rol` y `clinicaId` en el body responden 400 (el rol es siempre VETERINARIO y la
// clínica sale del JWT). Sin .refine a nivel de objeto (el generador de la spec y los tests de
// paridad necesitan `schema.shape`).
const crearVeterinarioSchema = z
  .object({
    nombre,
    email,
    password,
    telefono,
  })
  .strict();

// PUT = reemplazo: `nombre` y `email` obligatorios, `telefono` omitido -> null. Excepción: `password`
// es opcional; si viene, restablece la contraseña; si se omite, no cambia.
const actualizarVeterinarioSchema = z
  .object({
    nombre,
    email,
    telefono,
    password: password.optional(),
  })
  .strict();

const estadoVeterinarioSchema = z.object({ activo: z.boolean() }).strict();

const idParamsSchema = z.object({ id: z.string().uuid() });

module.exports = {
  crearVeterinarioSchema,
  actualizarVeterinarioSchema,
  estadoVeterinarioSchema,
  idParamsSchema,
};
