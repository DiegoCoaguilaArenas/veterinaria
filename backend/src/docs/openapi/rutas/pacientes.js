'use strict';

/**
 * Rutas de pacientes (paths relativos a servers[0] = /api).
 * Código real: src/modules/pacientes/{paciente.routes,paciente.schema,paciente.service,paciente.controller}.js
 *
 * Un «paciente» es un CLIENTE con al menos una cita en la clínica del personal. El personal solo ve de
 * él lo mínimo para programarle citas: nombre, mascotas y (en el listado) el correo enmascarado.
 */

const { ROLES } = require('../../../constants/roles');
const { LIMITE_PACIENTES } = require('../../../modules/pacientes/paciente.rules');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, descripcionProtegida } = require('../utils');
const E = require('../ejemplos');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;
const ROLES_PACIENTES = [ADMIN_CLINICA, VETERINARIO];

const forbidden = () =>
  respuestaError(
    403,
    ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'],
    'Rol sin acceso (CLIENTE o SUPER_ADMIN), usuario sin clínica o clínica suspendida'
  );

const paths = {
  '/pacientes': {
    get: {
      tags: ['Pacientes'],
      summary: 'Listar pacientes de la clínica',
      description: descripcionProtegida(
        ROLES_PACIENTES,
        'Clientes que tienen **al menos una cita en la clínica** del usuario (de toda la clínica, no solo del veterinario que consulta), ' +
          `ordenados por nombre y limitados a **${LIMITE_PACIENTES}**. \`q\` filtra por nombre (sin distinguir mayúsculas ni tildes).\n\n` +
          '**Privacidad:** de cada paciente solo se devuelve su `nombre`, el correo **enmascarado** (`emailEnmascarado`) y sus mascotas ' +
          '(`id`, `nombre`, `especie`). Nunca el teléfono ni el correo completo. Para dar con un cliente que aún no tiene citas en la ' +
          'clínica usa `GET /pacientes/buscar`.'
      ),
      operationId: 'listarPacientes',
      'x-roles': ROLES_PACIENTES,
      parameters: [refParametro('PacienteQQuery')],
      responses: {
        200: respuestaExito(
          'Pacientes de la clínica, con `meta` (total devuelto y tope)',
          { type: 'array', items: ref('Paciente') },
          {
            data: [E.PACIENTE_EJEMPLO],
            message: 'Pacientes obtenidos',
            meta: { total: 1, limite: LIMITE_PACIENTES },
          },
          { meta: ref('MetaListaAcotada') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Parámetro de query inválido o no permitido', {
          VALIDATION_ERROR: { details: [{ campo: 'q', mensaje: 'Debe tener como máximo 80 caracteres' }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: forbidden(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/pacientes/buscar': {
    get: {
      tags: ['Pacientes'],
      summary: 'Buscar un paciente por correo exacto',
      description: descripcionProtegida(
        ROLES_PACIENTES,
        'Busca un cliente activo por su **correo exacto** (se recorta y pasa a minúsculas; no hay búsqueda parcial). Sirve para programarle ' +
          'su primera cita aunque todavía no tenga ninguna en la clínica. Devuelve solo `id`, `nombre` y sus mascotas: **sin teléfono ni ' +
          'correo**. Si no existe un cliente activo con ese correo responde 404 `PACIENTE_NO_ENCONTRADO`.'
      ),
      operationId: 'buscarPaciente',
      'x-roles': ROLES_PACIENTES,
      parameters: [refParametro('PacienteEmailQuery')],
      responses: {
        200: respuestaExito(
          'El cliente con sus mascotas',
          ref('PacienteEncontrado'),
          { data: E.PACIENTE_ENCONTRADO_EJEMPLO, message: 'Paciente encontrado' }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Falta el correo, no es válido o hay parámetros no permitidos', {
          VALIDATION_ERROR: { details: [{ campo: 'email', mensaje: 'Correo electrónico inválido' }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: forbidden(),
        404: respuestaError(404, ['PACIENTE_NO_ENCONTRADO'], 'No hay un cliente activo con ese correo'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
