'use strict';

const { z } = require('zod');

// POST|DELETE /api/favoritos/:clinicaId — la clínica va en la ruta; el cliente sale SIEMPRE del token.
const clinicaIdParamsSchema = z.object({ clinicaId: z.string().uuid() });

module.exports = { clinicaIdParamsSchema };
