'use strict';

const { z } = require('zod');
const { email } = require('../auth/auth.schema');
const { MAX_BUSQUEDA } = require('./paciente.rules');

// GET /api/pacientes?q= — texto libre (nombre del cliente), máximo 80 caracteres.
const listarPacientesQuerySchema = z
  .object({
    q: z.string().trim().max(MAX_BUSQUEDA).optional(),
  })
  .strict();

// GET /api/pacientes/buscar?email= — correo EXACTO (se recorta y pasa a minúsculas, como en el login).
const buscarPacienteQuerySchema = z.object({ email }).strict();

module.exports = { listarPacientesQuerySchema, buscarPacienteQuerySchema };
