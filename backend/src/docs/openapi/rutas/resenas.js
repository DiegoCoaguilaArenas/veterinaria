'use strict';

/**
 * Rutas de las reseñas y la popularidad de las clínicas (paths relativos a servers[0] = /api).
 * Código real: src/modules/resenas/{resena.routes,resena.schema,resena.service,resena.controller}.js
 * Reseñar es del CLIENTE sobre SU cita COMPLETADA (una por cita); la lectura pública solo ve clínicas ACTIVAS.
 */

const { ROLES } = require('../../../constants/roles');
const { LIMITE_MAXIMO } = require('../../../utils/paginacion');
const { POPULARES_MAX } = require('../../../constants/resenas');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const { RESENA_PROPIA, RESENA_PUBLICA, RESENA_PUBLICA_2, RESUMEN_RESENAS, POPULAR, META } = require('../ejemplosContenido');
const { IDS } = require('../ejemplos');

const CLIENTE = [ROLES.CLIENTE];
const TAG = 'Reseñas';

const prohibido = () => respuestaError(403, ['ROL_NO_PERMITIDO'], 'Solo el CLIENTE puede usar esta operación');
const noEncontrada = () => respuestaError(404, ['RESENA_NO_ENCONTRADA'], 'La reseña no existe o es de otro cliente (no se distingue)');
const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });
const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', { VALIDATION_ERROR: { details } });
const comunes = { 500: refRespuesta('InternalError'), 503: refRespuesta('ServiceUnavailable') };
const protegidas = { 401: refRespuesta('Unauthorized'), 403: prohibido() };
const consultaPaginada = [refParametro('PaginaQuery'), refParametro('LimiteQuery')];

const paths = {
  '/resenas': {
    post: {
      tags: [TAG],
      summary: 'Calificar una cita',
      description: descripcionProtegida(
        CLIENTE,
        'El cliente califica (1 a 5, con comentario opcional) una de **sus** citas **COMPLETADAS**. La clínica sale de la cita y el cliente del ' +
          'token: el cuerpo no admite otros campos. Solo hay **una reseña por cita** (409 `RESENA_DUPLICADA`; se corrige con `PATCH`). Una cita ' +
          'ajena o inexistente responde 404 `CITA_NO_ENCONTRADA` y una que no está completada, 422 `CITA_NO_COMPLETADA`. El comentario es texto plano.'
      ),
      operationId: 'crearResena',
      'x-roles': CLIENTE,
      requestBody: cuerpoJson(ref('ResenaCrear'), {
        conComentario: {
          summary: 'Con comentario',
          value: { citaId: IDS.citaCompletada, calificacion: 5, comentario: 'Muy atentos con Firulais, lo recomiendo.' },
        },
        soloEstrellas: { summary: 'Solo la calificación', value: { citaId: IDS.citaCompletada, calificacion: 4 } },
      }),
      responses: {
        201: respuestaExito('Reseña publicada', ref('ResenaPropia'), { data: RESENA_PROPIA, message: 'Reseña publicada' }),
        400: datosInvalidos([{ campo: 'calificacion', mensaje: 'Debe ser menor o igual a 5' }]),
        ...protegidas,
        404: respuestaError(404, ['CITA_NO_ENCONTRADA'], 'La cita no existe o es de otro cliente (no se distingue)'),
        409: respuestaError(409, ['RESENA_DUPLICADA'], 'La cita ya tiene una reseña'),
        422: respuestaError(422, ['CITA_NO_COMPLETADA'], 'La cita aún no está COMPLETADA'),
        413: refRespuesta('PayloadTooLarge'),
        ...comunes,
      },
    },
  },

  '/resenas/mias': {
    get: {
      tags: [TAG],
      summary: 'Mis reseñas',
      description: descripcionProtegida(
        CLIENTE,
        'Las reseñas del cliente (con su cita y su clínica), las más recientes primero. Sirve para saber qué citas ya calificó.'
      ),
      operationId: 'listarMisResenas',
      'x-roles': CLIENTE,
      responses: {
        200: respuestaExito('Reseñas del cliente', { type: 'array', items: ref('ResenaPropia') }, { data: [RESENA_PROPIA], message: 'Tus reseñas' }),
        ...protegidas,
        ...comunes,
      },
    },
  },

  '/resenas/{id}': {
    patch: {
      tags: [TAG],
      summary: 'Corregir mi reseña',
      description: descripcionProtegida(
        CLIENTE,
        'Cambia la calificación y/o el comentario de una reseña **propia** (al menos un campo; `null` quita el comentario). Una ajena responde 404.'
      ),
      operationId: 'actualizarResena',
      'x-roles': CLIENTE,
      parameters: [refParametro('ResenaId')],
      requestBody: cuerpoJson(ref('ResenaActualizar'), { cambiar: { summary: 'Cambiar la calificación', value: { calificacion: 4 } } }),
      responses: {
        200: respuestaExito('Reseña actualizada', ref('ResenaPropia'), { data: { ...RESENA_PROPIA, calificacion: 4 }, message: 'Reseña actualizada' }),
        400: datosInvalidos([{ campo: 'calificacion', mensaje: 'Debe ser mayor o igual a 1' }]),
        ...protegidas,
        404: noEncontrada(),
        413: refRespuesta('PayloadTooLarge'),
        ...comunes,
      },
    },
    delete: {
      tags: [TAG],
      summary: 'Borrar mi reseña',
      description: descripcionProtegida(CLIENTE, 'Elimina una reseña **propia** (204 sin cuerpo). La cita puede volver a calificarse.'),
      operationId: 'eliminarResena',
      'x-roles': CLIENTE,
      parameters: [refParametro('ResenaId')],
      responses: { 204: { description: 'Reseña eliminada' }, 400: idInvalido(), ...protegidas, 404: noEncontrada(), ...comunes },
    },
  },

  '/public/clinicas/{clinicaId}/resenas': {
    get: {
      tags: [TAG],
      summary: 'Reseñas públicas de una clínica',
      description:
        'El **resumen** (promedio, total y distribución) de todas las reseñas de una clínica **activa** y la página pedida, con las más recientes ' +
        `primero (\`pagina\` desde 1, \`limite\` de 1 a ${LIMITE_MAXIMO}, 12 por defecto). Cada reseña muestra al autor abreviado («María Q.»). ` +
        'Si la clínica no existe **o está suspendida**, responde 404 `CLINICA_NO_ENCONTRADA`.\n\n**Acceso:** público (no requiere token).',
      operationId: 'listarResenasPublicas',
      security: [],
      parameters: [refParametro('ClinicaIdPath'), ...consultaPaginada],
      responses: {
        200: respuestaExito(
          'Resumen y página de reseñas',
          ref('ResenasClinica'),
          { data: { resumen: RESUMEN_RESENAS, resenas: [RESENA_PUBLICA, RESENA_PUBLICA_2] }, message: 'Reseñas de la clínica', meta: META },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'limite', mensaje: `Debe ser menor o igual a ${LIMITE_MAXIMO}` }] },
        }),
        404: respuestaError(404, ['CLINICA_NO_ENCONTRADA'], 'La clínica no existe o está suspendida'),
        ...comunes,
      },
    },
  },

  '/public/clinicas/populares': {
    get: {
      tags: [TAG],
      summary: 'Clínicas más populares',
      description:
        'Clínicas **activas con al menos una reseña**, de mejor a peor promedio (a igual promedio, más reseñas primero), cada una con su ficha pública, ' +
        `su \`promedio\` y su \`total\` de reseñas. \`limite\` (1 a ${POPULARES_MAX}, 6 por defecto) acota la lista; sin reseñas devuelve una lista vacía.\n\n` +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarClinicasPopulares',
      security: [],
      parameters: [refParametro('PopularesLimiteQuery')],
      responses: {
        200: respuestaExito('Ranking de popularidad', { type: 'array', items: ref('ClinicaPopular') }, { data: [POPULAR], message: 'Clínicas más populares' }),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El parámetro `limite` no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'limite', mensaje: `Debe ser menor o igual a ${POPULARES_MAX}` }] },
        }),
        ...comunes,
      },
    },
  },
};

module.exports = paths;
