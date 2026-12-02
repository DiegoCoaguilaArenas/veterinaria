'use strict';

/**
 * Rutas de la disponibilidad (horario) del veterinario (paths relativos a servers[0] = /api).
 * Código real: src/modules/disponibilidad/{disponibilidad.routes,disponibilidad.schema,disponibilidad.service,disponibilidad.controller}.js
 *
 * Orden de middlewares real de las rutas protegidas: authenticate -> authorize (rol) -> tenantScope (clínica) -> validate.
 * El ADMIN_CLINICA gestiona el horario de cualquier veterinario de SU clínica; el VETERINARIO solo el suyo (otro id: 403).
 */

const { ROLES } = require('../../../constants/roles');
const { MAX_BLOQUES_POR_DIA, MAX_EXCEPCIONES } = require('../../../constants/horario');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const D = require('../ejemplosDisponibilidad');

const ROLES_HORARIO = [ROLES.ADMIN_CLINICA, ROLES.VETERINARIO];

const prohibido = () =>
  respuestaError(
    403,
    ['ROL_NO_PERMITIDO', 'HORARIO_AJENO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'],
    'Sin permiso: rol no permitido, o un veterinario que intenta tocar el horario de otro compañero'
  );

const noEncontrado = () =>
  respuestaError(404, ['VETERINARIO_NO_ENCONTRADO'], 'El veterinario no existe, es de otra clínica o el usuario no es un veterinario (no se distingue)');

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const parametroId = [refParametro('VeterinarioIdPath')];

const paths = {
  '/disponibilidad/veterinarios/{id}': {
    get: {
      tags: ['Disponibilidad'],
      summary: 'Obtener el horario de un veterinario',
      description: descripcionProtegida(
        ROLES_HORARIO,
        'Devuelve la **semana tipo** (bloques que se repiten cada semana) y las **excepciones** por fecha (día libre o bloques que reemplazan ' +
          'la semana tipo de ese día) a partir de hoy; las fechas pasadas no se devuelven. `definido: false` significa que el veterinario ' +
          'no definió nada y **no tiene restricciones**.\n\n' +
          'El ADMIN_CLINICA consulta a cualquier veterinario de su clínica; el VETERINARIO solo el suyo (con otro `id`: 403 `HORARIO_AJENO`). ' +
          'Un veterinario de otra clínica o un usuario que no lo sea responde 404.'
      ),
      operationId: 'obtenerHorarioVeterinario',
      'x-roles': ROLES_HORARIO,
      parameters: parametroId,
      responses: {
        200: respuestaExito('Horario del veterinario', ref('HorarioVeterinario'), { data: D.HORARIO_VETERINARIO, message: 'Horario obtenido' }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    put: {
      tags: ['Disponibilidad'],
      summary: 'Guardar el horario de un veterinario',
      description: descripcionProtegida(
        ROLES_HORARIO,
        '**Reemplazo completo (PUT):** el cuerpo es el horario entero (semana tipo y excepciones); lo que no se envía se borra. Se guarda en una ' +
          'transacción bajo un candado por veterinario, así que dos guardados simultáneos no se mezclan.\n\n' +
          `Reglas: como máximo ${MAX_BLOQUES_POR_DIA} bloques por día (p. ej. mañana y tarde), sin solaparse, horas múltiplos de 15 min (\`HH:MM\`, el fin puede ser \`24:00\`); ` +
          `como máximo ${MAX_EXCEPCIONES} excepciones, una por fecha y ninguna anterior a hoy (400 \`VALIDATION_ERROR\`). Una excepción es un día libre (\`libre: true\`) ` +
          'o bloques que **reemplazan** la semana tipo de ese día. Las horas son en la zona horaria de la clínica.\n\n' +
          '**Efecto:** los clientes solo pueden pedir horas dentro del horario (si no, `POST /citas` responde 422 `FUERA_DE_HORARIO`); el personal puede programar ' +
          'citas fuera de horario. Las citas ya existentes **no se cancelan ni se modifican**. Con `semana` y `excepciones` vacías el veterinario vuelve a no tener restricciones.\n\n' +
          'El ADMIN_CLINICA guarda el horario de cualquier veterinario de su clínica; el VETERINARIO solo el suyo (otro `id`: 403 `HORARIO_AJENO`).'
      ),
      operationId: 'guardarHorarioVeterinario',
      'x-roles': ROLES_HORARIO,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('HorarioGuardar'), {
        completo: { summary: 'Lunes mañana y tarde, miércoles y viernes por la mañana; Navidad libre y Nochevieja medio día', value: D.HORARIO_GUARDAR },
        sinRestricciones: { summary: 'Quitar todo el horario (vuelve a no tener restricciones)', value: D.HORARIO_SIN_DEFINIR },
      }),
      responses: {
        200: respuestaExito('Horario guardado (tal como queda)', ref('HorarioVeterinario'), { data: D.HORARIO_VETERINARIO, message: 'Horario guardado' }),
        400: respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos: bloques solapados, más de dos por día, horas mal formadas, fechas repetidas o pasadas', {
          VALIDATION_ERROR: { details: [{ campo: 'semana', mensaje: 'Día 1: Los bloques del mismo día no pueden solaparse' }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad': {
    get: {
      tags: ['Disponibilidad'],
      summary: 'Disponibilidad de un veterinario en una fecha',
      description:
        'Para el día local `fecha` devuelve si el veterinario tiene **restricción de horario** (`restringido`), sus **bloques** de atención y los tramos ya ' +
        '**ocupados** por citas CONFIRMADA o EN_CURSO (una solicitud PENDIENTE no ocupa horario). La interfaz de reserva lo usa para ofrecer solo horas válidas ' +
        'y libres; no revela nada del paciente ni de la cita. Un veterinario sin horario definido devuelve `restringido: false` (sirve cualquier hora).\n\n' +
        'Clínica inexistente o suspendida: 404 `CLINICA_NO_ENCONTRADA`. Veterinario inexistente, inactivo o de otra clínica: 404 `VETERINARIO_NO_ENCONTRADO`.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'obtenerDisponibilidadPublica',
      security: [],
      parameters: [refParametro('ClinicaIdPath'), refParametro('VeterinarioIdPath'), refParametro('FechaDisponibilidadQuery')],
      responses: {
        200: respuestaExito('Disponibilidad del veterinario ese día', ref('DisponibilidadPublica'), {
          data: D.DISPONIBILIDAD_PUBLICA,
          message: 'Disponibilidad obtenida',
        }),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Algún identificador no es un UUID válido o la fecha falta, no tiene el formato YYYY-MM-DD o no existe', {
          VALIDATION_ERROR: { details: [{ campo: 'fecha', mensaje: 'Formato inválido' }] },
        }),
        404: respuestaError(404, ['CLINICA_NO_ENCONTRADA', 'VETERINARIO_NO_ENCONTRADO'], 'La clínica no existe o está suspendida, o el veterinario no existe / está inactivo', {
          CLINICA_NO_ENCONTRADA: { message: 'La clínica no existe o no está disponible' },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
