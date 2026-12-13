'use strict';

/**
 * Rutas de la ficha informativa de la clínica (paths relativos a servers[0] = /api).
 * Código real: src/modules/fichaInformativa/{ficha.routes,ficha.schema,ficha.service,ficha.controller}.js
 * El SUPER_ADMIN la lee y la reemplaza (sin tenantScope: opera sobre cualquier clínica); la lectura pública solo ve clínicas ACTIVAS.
 */

const { ROLES } = require('../../../constants/roles');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const { FICHA, FICHA_VACIA } = require('../ejemplosFicha');

const ROLES_GLOBAL = [ROLES.SUPER_ADMIN];
const TAG = 'Clínicas';

const prohibido = () => respuestaError(403, ['ROL_NO_PERMITIDO'], 'Solo el SUPER_ADMIN puede usar esta operación');
const clinicaNoEncontrada = (quien) => respuestaError(404, ['CLINICA_NO_ENCONTRADA'], quien);
const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const paths = {
  '/public/clinicas/{clinicaId}/ficha-informativa': {
    get: {
      tags: [TAG],
      summary: 'Ficha informativa pública de una clínica',
      description:
        'Descripción, sitio web, redes y horario general de una clínica **activa**. Siempre devuelve los cinco campos (`null` si la ' +
        'clínica aún no tiene ficha). Si la clínica no existe **o está suspendida**, responde 404 `CLINICA_NO_ENCONTRADA`.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'obtenerFichaInformativaPublica',
      security: [],
      parameters: [refParametro('ClinicaIdPath')],
      responses: {
        200: respuestaExito('Ficha informativa de la clínica', ref('FichaInformativa'), { data: FICHA, message: 'Ficha informativa de la clínica' }),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
          VALIDATION_ERROR: { details: [{ campo: 'clinicaId', mensaje: 'Debe ser un identificador UUID válido' }] },
        }),
        404: clinicaNoEncontrada('La clínica no existe o está suspendida'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/clinicas/{id}/ficha-informativa': {
    get: {
      tags: [TAG],
      summary: 'Leer la ficha informativa de una clínica (administración)',
      description: descripcionProtegida(
        ROLES_GLOBAL,
        'La ficha de **cualquier** clínica, también suspendida (para poder editarla). Siempre trae los cinco campos.'
      ),
      operationId: 'obtenerFichaInformativa',
      'x-roles': ROLES_GLOBAL,
      parameters: [refParametro('ClinicaId')],
      responses: {
        200: respuestaExito('Ficha informativa de la clínica', ref('FichaInformativa'), { data: FICHA_VACIA, message: 'Ficha informativa de la clínica' }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: clinicaNoEncontrada('La clínica no existe'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    put: {
      tags: [TAG],
      summary: 'Guardar la ficha informativa de una clínica',
      description: descripcionProtegida(
        ROLES_GLOBAL,
        'Reemplaza la ficha completa de la clínica (la primera vez la crea): lo que no se envía queda en `null`. Los textos son ' +
          '**texto plano** (se rechaza lo que parezca una etiqueta HTML) y los enlaces solo admiten `http://` o `https://`. ' +
          'Devuelve la ficha guardada.'
      ),
      operationId: 'guardarFichaInformativa',
      'x-roles': ROLES_GLOBAL,
      parameters: [refParametro('ClinicaId')],
      requestBody: cuerpoJson(ref('FichaInformativaEntrada'), {
        completa: { summary: 'Ficha completa', value: FICHA },
        soloDescripcion: { summary: 'Solo la descripción (lo demás queda vacío)', value: { descripcion: FICHA.descripcion } },
      }),
      responses: {
        200: respuestaExito('Ficha guardada', ref('FichaInformativa'), { data: FICHA, message: 'Ficha informativa guardada' }),
        400: respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
          VALIDATION_ERROR: { details: [{ campo: 'sitioWeb', mensaje: 'La URL debe empezar por http:// o https://' }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: clinicaNoEncontrada('La clínica no existe'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
