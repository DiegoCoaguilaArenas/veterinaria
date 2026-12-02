'use strict';

const crypto = require('crypto');
const pinoHttp = require('pino-http');
const { logger, serializadores } = require('../config/logger');

// Un id de petición recibido solo se acepta si es corto y de caracteres seguros (evita inyectar saltos de línea o ruido en los logs).
const ID_PETICION_VALIDO = /^[A-Za-z0-9._-]{1,64}$/;

/** Id de la petición: el X-Request-Id entrante si es válido; si no, un UUID. Se devuelve también en la respuesta. */
function generarIdPeticion(req, res) {
  const entrante = req.headers['x-request-id'];
  const id = typeof entrante === 'string' && ID_PETICION_VALIDO.test(entrante) ? entrante : crypto.randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

/** 5xx -> error; 4xx (rechazos esperados: validación, credenciales, 404...) -> warn; el resto -> info. */
function nivelDeEstado(_req, res, err) {
  if (err || res.statusCode >= 500) return 'error';
  if (res.statusCode >= 400) return 'warn';
  return 'info';
}

/** Ruta de la petición sin la query (la query puede llevar datos sensibles: el mensaje nunca la incluye). */
const rutaSinQuery = (req) => (req.originalUrl || req.url).split('?')[0];

const mensajeExito = (req, res, ms) => `${req.method} ${rutaSinQuery(req)} ${res.statusCode} ${Math.round(ms)}ms`;
const mensajeError = (req, res) => `${req.method} ${rutaSinQuery(req)} ${res.statusCode} (error)`;

/**
 * Para un 5xx pino-http inventa un Error "failed with status code N" (con un stack que no dice nada): el error real y
 * su stack los escribe el errorHandler. Se descarta solo ese error inventado; uno real (p. ej. un fallo al escribir la
 * respuesta) se conserva.
 */
function objetoDeError(_req, res, err, valores) {
  if (err.message === `failed with status code ${res.statusCode}`) {
    const { err: _inventado, ...resto } = valores;
    return resto;
  }
  return valores;
}

/** El healthcheck de Docker llama cada 30 s: se omite para no llenar los logs. */
const esHealthcheck = (req) => (req.originalUrl || req.url) === '/api/health';

/**
 * Registro de cada petición al terminar: método, ruta (sin valores sensibles de la query), IP, estado, duración e id.
 * No registra cabeceras ni cuerpos (ver config/logger.js). El detalle y el stack de los 5xx los escribe el errorHandler
 * con `req.log`, que ya lleva el id de la petición.
 *
 * @param {import('pino').Logger} [base] Logger (por defecto el de la aplicación).
 */
function crearRequestLogger(base = logger) {
  return pinoHttp({
    logger: base,
    genReqId: generarIdPeticion,
    // pino-http usa SUS serializadores (con todas las cabeceras) salvo que se le pasen: aquí solo método, ruta, IP y estado.
    serializers: serializadores,
    customLogLevel: nivelDeEstado,
    customSuccessMessage: mensajeExito,
    customErrorMessage: mensajeError,
    customErrorObject: objetoDeError,
    autoLogging: { ignore: esHealthcheck },
  });
}

module.exports = {
  crearRequestLogger,
  generarIdPeticion,
  nivelDeEstado,
  rutaSinQuery,
  mensajeExito,
  mensajeError,
  objetoDeError,
  esHealthcheck,
  requestLogger: crearRequestLogger(),
};
