'use strict';

const { z } = require('zod');
const { ESTADO_CITA, MODALIDAD } = require('../../constants/estados');
const { MOTIVO_RECHAZO_MIN, MOTIVO_RECHAZO_MAX } = require('./cita.rules');
const { SOLO_FECHA, esDiaReal } = require('../../utils/time');

const uuid = z.string().uuid();

// ISO 8601 con zona horaria (offset o Z). Se rechazan fechas inexistentes como 2026-02-31.
const fechaHoraIso = z
  .string()
  .datetime({ offset: true })
  .refine((v) => !Number.isNaN(Date.parse(v)), 'La fecha indicada no existe');

// Filtros del listado: ISO completo o solo fecha (YYYY-MM-DD, interpretada en UTC) -> Date.
// Una fecha inexistente (p. ej. 2030-02-31) produce "Invalid Date" y la rechaza el refine.
const fechaFiltro = z
  .union([
    z.string().datetime({ offset: true }),
    z.string().regex(SOLO_FECHA),
  ])
  .transform((v) => (SOLO_FECHA.test(v) && !esDiaReal(v) ? new Date(NaN) : new Date(v)))
  .refine((d) => !Number.isNaN(d.getTime()), 'Debe ser una fecha ISO 8601 válida (YYYY-MM-DD o con hora y zona)');

// POST /api/citas
// clinicaId: obligatorio para CLIENTE (lo comprueba el servicio, que conoce el rol);
// para el personal es opcional y, si viene, debe coincidir con la clínica del token.
// veterinarioId: obligatorio para CLIENTE y ADMIN_CLINICA (lo comprueba el servicio); el VETERINARIO
// usa el suyo por defecto y, si envía otro, recibe 403 NO_ES_VETERINARIO_ASIGNADO.
const crearCitaSchema = z
  .object({
    clinicaId: uuid.optional(),
    veterinarioId: uuid.optional(),
    mascotaId: uuid,
    servicioId: uuid,
    fechaHora: fechaHoraIso,
    modalidad: z.enum([MODALIDAD.PRESENCIAL, MODALIDAD.VIRTUAL]).default(MODALIDAD.PRESENCIAL),
    motivo: z.string().trim().max(500).optional(),
  })
  .strict();

// GET /api/citas?desde&hasta&estado&veterinarioId[&clinicaId]
const listarCitasQuerySchema = z.object({
  desde: fechaFiltro.optional(),
  hasta: fechaFiltro.optional(),
  estado: z.enum(Object.values(ESTADO_CITA)).optional(),
  veterinarioId: uuid.optional(),
  clinicaId: uuid.optional(), // solo lo aplican SUPER_ADMIN y CLIENTE
});

// GET /api/citas/solicitudes?veterinarioId&incluirVencidas
// (?incluirVencidas=true|false: z.coerce.boolean() NO sirve, "false" se convertiría en true.)
const listarSolicitudesQuerySchema = z
  .object({
    veterinarioId: uuid.optional(), // solo lo aplica el ADMIN_CLINICA; el veterinario siempre ve las suyas
    incluirVencidas: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
  })
  .strict();

// PATCH /api/citas/:id/estado
// RECHAZADA exige motivoRechazo (de 5 a 500 caracteres): se explica al cliente por qué no se acepta.
const cambiarEstadoSchema = z
  .object({
    estado: z.enum(Object.values(ESTADO_CITA)),
    motivoCancelacion: z.string().trim().max(500).optional(),
    motivoRechazo: z.string().trim().min(MOTIVO_RECHAZO_MIN).max(MOTIVO_RECHAZO_MAX).optional(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (valor.estado === ESTADO_CITA.RECHAZADA && valor.motivoRechazo === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['motivoRechazo'],
        message: `Al rechazar una solicitud debes indicar el motivo (de ${MOTIVO_RECHAZO_MIN} a ${MOTIVO_RECHAZO_MAX} caracteres)`,
      });
    }
  });

const idParamsSchema = z.object({ id: uuid });

module.exports = {
  crearCitaSchema,
  listarCitasQuerySchema,
  listarSolicitudesQuerySchema,
  cambiarEstadoSchema,
  idParamsSchema,
};
