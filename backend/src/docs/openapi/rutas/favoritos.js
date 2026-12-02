'use strict';

/**
 * Rutas de clínicas favoritas del cliente (mejora C4; paths relativos a servers[0] = /api).
 * Código real: src/modules/favoritos/{favorito.routes,favorito.schema,favorito.service,favorito.controller}.js
 *
 * Los favoritos son del CLIENTE y no pertenecen a una clínica: el cliente sale SIEMPRE del token y no hay `tenantScope`.
 * Orden de middlewares: authenticate -> authorize (rol) -> validate, así que un rol no permitido recibe 403 antes de
 * que se valide la ruta.
 */

const { ROLES } = require('../../../constants/roles');
const { LIMITE_FAVORITOS } = require('../../../constants/tienda');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, descripcionProtegida } = require('../utils');
const E = require('../ejemplos');

const ROLES_CLIENTE = [ROLES.CLIENTE];

// 403 de las rutas solo de CLIENTE: el cliente no pertenece a una clínica, así que no hay suspensión.
const soloCliente = () => respuestaError(403, ['ROL_NO_PERMITIDO'], 'Solo el CLIENTE tiene clínicas favoritas');

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'clinicaId', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const parametroClinica = [refParametro('FavoritoClinicaId')];

const paths = {
  '/favoritos': {
    get: {
      tags: ['Favoritos'],
      summary: 'Listar mis clínicas favoritas',
      description: descripcionProtegida(
        ROLES_CLIENTE,
        'Devuelve **solo las clínicas favoritas del cliente autenticado**, de la más reciente a la más antigua, con la forma pública de la clínica ' +
          '(`ClinicaPublica`). Una clínica **suspendida** deja de aparecer (el favorito se conserva por si vuelve a activarse). ' +
          `**No hay paginación**: se devuelven como máximo ${LIMITE_FAVORITOS}.\n\n` +
          'La interfaz la consulta una vez al iniciar sesión para pintar el corazón de cada clínica.'
      ),
      operationId: 'listarFavoritos',
      'x-roles': ROLES_CLIENTE,
      responses: {
        200: respuestaExito(
          'Clínicas favoritas del cliente',
          { type: 'array', items: ref('ClinicaPublica') },
          { data: [E.aClinicaPublica(E.CLINICA_WASI), E.aClinicaPublica(E.CLINICA_PATITAS)], message: 'Clínicas favoritas obtenidas' }
        ),
        401: refRespuesta('Unauthorized'),
        403: soloCliente(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/favoritos/{clinicaId}': {
    post: {
      tags: ['Favoritos'],
      summary: 'Marcar una clínica como favorita',
      description: descripcionProtegida(
        ROLES_CLIENTE,
        'Marca la clínica como favorita del cliente autenticado y la devuelve. **Idempotente**: repetirlo responde 200 sin duplicar (hay unicidad ' +
          'cliente + clínica, también ante dos peticiones simultáneas). Solo se pueden marcar clínicas **activas**: una inexistente o suspendida responde ' +
          '404 `CLINICA_NO_ENCONTRADA`. No lleva cuerpo: el cliente sale del token.'
      ),
      operationId: 'agregarFavorito',
      'x-roles': ROLES_CLIENTE,
      parameters: parametroClinica,
      responses: {
        200: respuestaExito('La clínica marcada como favorita', ref('ClinicaPublica'), {
          data: E.aClinicaPublica(E.CLINICA_PATITAS),
          message: 'Clínica marcada como favorita',
        }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: soloCliente(),
        404: respuestaError(404, ['CLINICA_NO_ENCONTRADA'], 'La clínica no existe o está suspendida'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Favoritos'],
      summary: 'Quitar una clínica de mis favoritas',
      description: descripcionProtegida(
        ROLES_CLIENTE,
        'Quita la clínica de los favoritos del cliente autenticado. **Idempotente**: si no estaba (o la clínica no existe) también responde 204. ' +
          'Funciona con una clínica ya suspendida, para que el cliente pueda limpiar su lista. Nunca toca el favorito de otro cliente. Responde 204 sin cuerpo.'
      ),
      operationId: 'quitarFavorito',
      'x-roles': ROLES_CLIENTE,
      parameters: parametroClinica,
      responses: {
        204: { description: 'Favorito quitado (o no existía): sin cuerpo.' },
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: soloCliente(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
