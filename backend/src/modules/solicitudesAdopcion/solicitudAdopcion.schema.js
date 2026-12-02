'use strict';

const { z } = require('zod');
const { ESTADO_SOLICITUD_ADOPCION } = require('../../constants/tienda');
const { camposPaginacion } = require('../../utils/paginacion');
const { MOTIVO_MIN, MOTIVO_MAX } = require('./solicitudAdopcion.rules');

const uuid = z.string().uuid();

// POST /api/adopciones/:id/solicitudes
// La mascota va en la ruta y el cliente sale del token: un clienteId o un estado en el cuerpo responde 400.
const crearSolicitudSchema = z
  .object({
    mensaje: z.string().trim().min(10).max(1000),
    // Teléfono de contacto opcional (solo para esta solicitud): dígitos, espacios, +, guiones y paréntesis.
    telefonoContacto: z
      .string()
      .trim()
      .min(6)
      .max(30)
      .regex(/^[0-9+()\s-]+$/, 'Solo dígitos, espacios, +, guiones y paréntesis')
      .nullish(),
  })
  .strict();

// PATCH /api/solicitudes-adopcion/:id/estado
// RECHAZADA exige motivoRechazo (de 5 a 500 caracteres): se explica al cliente por qué no se acepta.
const cambiarEstadoSolicitudSchema = z
  .object({
    estado: z.enum(Object.values(ESTADO_SOLICITUD_ADOPCION)),
    motivoRechazo: z.string().trim().min(MOTIVO_MIN).max(MOTIVO_MAX).optional(),
  })
  .strict()
  .superRefine((valor, ctx) => {
    if (valor.estado === ESTADO_SOLICITUD_ADOPCION.RECHAZADA && valor.motivoRechazo === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['motivoRechazo'],
        message: `Indica el motivo del rechazo (de ${MOTIVO_MIN} a ${MOTIVO_MAX} caracteres)`,
      });
    }
  });

// GET /api/solicitudes-adopcion?estado&pagina&limite
const listarSolicitudesQuerySchema = z
  .object({
    estado: z.enum(Object.values(ESTADO_SOLICITUD_ADOPCION)).optional(),
    ...camposPaginacion(),
  })
  .strict();

const idParamsSchema = z.object({ id: uuid });

module.exports = { crearSolicitudSchema, cambiarEstadoSolicitudSchema, listarSolicitudesQuerySchema, idParamsSchema };
