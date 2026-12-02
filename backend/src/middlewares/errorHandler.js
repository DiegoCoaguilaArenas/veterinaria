'use strict';

const { ZodError } = require('zod');
const env = require('../config/env');
const { logger } = require('../config/logger');
const AppError = require('../utils/AppError');
const { fail } = require('../utils/response');

// Detalle por campo de un error de Zod: [{ campo, mensaje }]
function detallesZod(error) {
  return error.issues.map((issue) => ({
    // Para claves no permitidas (.strict()) el "campo" son las claves sobrantes.
    campo: [...issue.path, ...(issue.code === 'unrecognized_keys' ? issue.keys : [])].join('.') || '(raíz)',
    mensaje: issue.message,
  }));
}

/**
 * Manejador global de errores (siempre el último middleware).
 *  - AppError                      -> su status y code
 *  - ZodError                      -> 400 VALIDATION_ERROR con details:[{campo,mensaje}]
 *  - Prisma P2002 / P2025 / P2003  -> 409 DUPLICADO / 404 NO_ENCONTRADO / 409 EN_USO
 *  - JSON roto en el body          -> 400 JSON_INVALIDO
 *  - cualquier otro                -> 500 genérico (el stack solo se expone en desarrollo)
 *
 * Los 5xx se registran con su stack (nivel error) en `req.log` (lleva el id de la petición); los 4xx esperados no
 * se registran aquí: ya los anota a nivel warn el registro de peticiones (middlewares/requestLogger.js).
 */
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const log = req.log || logger;

  if (err instanceof AppError) {
    if (err.status >= 500) log.error({ err, code: err.code }, `[${err.code}] ${err.message}`);
    return fail(res, err.status, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    return fail(res, 400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', detallesZod(err));
  }

  // Errores de body-parser (express.json)
  if (err.type === 'entity.parse.failed') {
    return fail(res, 400, 'JSON_INVALIDO', 'El cuerpo de la petición no es un JSON válido');
  }
  if (err.type === 'entity.too.large') {
    return fail(res, 413, 'PAYLOAD_DEMASIADO_GRANDE', 'El cuerpo de la petición es demasiado grande');
  }

  // Errores conocidos de Prisma (se detectan por nombre para no acoplar este archivo al cliente generado)
  if (err.name === 'PrismaClientKnownRequestError') {
    switch (err.code) {
      case 'P2002':
        return fail(res, 409, 'DUPLICADO', 'Ya existe un registro con esos datos', { campos: err.meta?.target });
      case 'P2025':
        return fail(res, 404, 'NO_ENCONTRADO', 'El recurso solicitado no existe');
      case 'P2003':
        return fail(res, 409, 'EN_USO', 'El recurso está en uso o referencia datos inexistentes');
      default:
        break;
    }
  }
  if (err.name === 'PrismaClientInitializationError') {
    log.error({ err }, 'Base de datos no disponible');
    return fail(res, 503, 'BASE_DE_DATOS_NO_DISPONIBLE', 'El servicio no está disponible temporalmente');
  }

  // Otros errores 4xx "seguros" lanzados por middlewares de Express
  if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500 && err.expose) {
    return fail(res, err.status, 'PETICION_INVALIDA', err.message);
  }

  log.error({ err }, 'Error no controlado');
  const details = env.NODE_ENV === 'development' ? { stack: err.stack } : undefined;
  return fail(res, 500, 'ERROR_INTERNO', 'Ocurrió un error interno del servidor', details);
}

module.exports = errorHandler;
