'use strict';

/**
 * components del spec OpenAPI para la disponibilidad (horario) del veterinario: schemas y parámetros.
 * Los límites replican src/modules/disponibilidad/disponibilidad.schema.js y src/constants/horario.js
 * (tests/unit/openapi.test.js comprueba la paridad).
 */

const { ZONA_HORARIA, MAX_BLOQUES_POR_DIA, MAX_EXCEPCIONES, PASO_MIN } = require('../../constants/horario');
const { SOLO_FECHA } = require('../../utils/time');
const { ref } = require('./utils');

const uuid = (description) => ({ type: 'string', format: 'uuid', description });

const PATRON_FECHA = SOLO_FECHA.source;
const PATRON_HORA = '^(?:[01]\\d|2[0-3]):[0-5]\\d$|^24:00$';

const hora = (description, example) => ({ type: 'string', pattern: PATRON_HORA, description, example });

const schemas = {
  BloqueHorario: {
    type: 'object',
    description: `Tramo de atención dentro de un día. Las horas son en la zona horaria de la clínica (\`${ZONA_HORARIA}\`), múltiplos de ${PASO_MIN} minutos; el fin puede ser \`24:00\`.`,
    additionalProperties: false,
    required: ['inicio', 'fin'],
    properties: {
      inicio: hora('Hora de inicio (HH:MM, 24 h).', '09:00'),
      fin: hora('Hora de fin (HH:MM, 24 h), posterior al inicio.', '13:00'),
    },
  },

  BloqueSemana: {
    type: 'object',
    description: 'Bloque de la semana tipo: se repite cada semana en el día indicado.',
    additionalProperties: false,
    required: ['diaSemana', 'inicio', 'fin'],
    properties: {
      diaSemana: { type: 'integer', minimum: 0, maximum: 6, description: 'Día de la semana: 0 domingo, 1 lunes ... 6 sábado.', example: 1 },
      inicio: hora('Hora de inicio (HH:MM, 24 h).', '09:00'),
      fin: hora('Hora de fin (HH:MM, 24 h), posterior al inicio.', '13:00'),
    },
  },

  ExcepcionHorarioEntrada: {
    type: 'object',
    description:
      'Excepción para una fecha concreta: o un **día libre** (`libre: true`, sin bloques) o bloques de ese día que REEMPLAZAN la semana tipo. ' +
      `Máximo ${MAX_BLOQUES_POR_DIA} bloques, sin solaparse.`,
    additionalProperties: false,
    required: ['fecha'],
    properties: {
      fecha: { type: 'string', pattern: PATRON_FECHA, description: 'Fecha local de la clínica (YYYY-MM-DD, un día que exista).', example: '2026-12-25' },
      libre: { type: 'boolean', default: false, description: '`true` = ese día no atiende (no admite bloques).' },
      bloques: {
        type: 'array',
        maxItems: MAX_BLOQUES_POR_DIA,
        default: [],
        description: 'Bloques de atención de esa fecha (al menos uno si `libre` es false).',
        items: ref('BloqueHorario'),
      },
    },
  },

  ExcepcionHorario: {
    type: 'object',
    description: 'Excepción guardada para una fecha: día libre o bloques que reemplazan la semana tipo.',
    additionalProperties: false,
    required: ['fecha', 'libre', 'bloques'],
    properties: {
      fecha: { type: 'string', pattern: PATRON_FECHA, example: '2026-12-25' },
      libre: { type: 'boolean' },
      bloques: { type: 'array', items: ref('BloqueHorario') },
    },
  },

  HorarioGuardar: {
    type: 'object',
    description:
      'Horario COMPLETO del veterinario: reemplaza el anterior (lo que no se envía se borra). Con `semana` y `excepciones` vacías ' +
      'el veterinario vuelve a no tener restricciones. No admite campos adicionales: la clínica sale del token.',
    additionalProperties: false,
    required: ['semana', 'excepciones'],
    properties: {
      semana: {
        type: 'array',
        maxItems: 7 * MAX_BLOQUES_POR_DIA,
        description: `Semana tipo: como máximo ${MAX_BLOQUES_POR_DIA} bloques por día, sin solaparse.`,
        items: ref('BloqueSemana'),
      },
      excepciones: {
        type: 'array',
        maxItems: MAX_EXCEPCIONES,
        description: `Fechas puntuales (máximo ${MAX_EXCEPCIONES}, una entrada por fecha, ninguna anterior a hoy).`,
        items: ref('ExcepcionHorarioEntrada'),
      },
    },
  },

  HorarioVeterinario: {
    type: 'object',
    description: 'Horario guardado de un veterinario: semana tipo y excepciones desde hoy (las fechas pasadas no se devuelven).',
    additionalProperties: false,
    required: ['veterinarioId', 'zonaHoraria', 'definido', 'semana', 'excepciones'],
    properties: {
      veterinarioId: uuid('Veterinario dueño del horario.'),
      zonaHoraria: { type: 'string', example: ZONA_HORARIA, description: 'Zona horaria en la que se interpretan las horas.' },
      definido: {
        type: 'boolean',
        description: '`false` = sin semana tipo ni excepciones: el veterinario no tiene restricciones (se ofrecen todas las horas).',
      },
      semana: { type: 'array', items: ref('BloqueSemana') },
      excepciones: { type: 'array', items: ref('ExcepcionHorario') },
    },
  },

  DisponibilidadPublica: {
    type: 'object',
    description:
      'Disponibilidad de un veterinario para un día: sus bloques de atención y los tramos ya ocupados por citas confirmadas o en curso. ' +
      'Una hora es reservable si cabe entera en un bloque y no se solapa con un tramo ocupado.',
    additionalProperties: false,
    required: ['fecha', 'zonaHoraria', 'restringido', 'bloques', 'ocupados'],
    properties: {
      fecha: { type: 'string', pattern: PATRON_FECHA, example: '2026-12-01' },
      zonaHoraria: { type: 'string', example: ZONA_HORARIA },
      restringido: {
        type: 'boolean',
        description:
          '`false` = el veterinario no definió horario para ese día: sirve cualquier hora (`bloques` va vacío). ' +
          '`true` = solo valen los `bloques` (vacío = no atiende ese día).',
      },
      bloques: { type: 'array', items: ref('BloqueHorario') },
      ocupados: {
        type: 'array',
        items: ref('BloqueHorario'),
        description: 'Tramos con una cita CONFIRMADA o EN_CURSO (una solicitud pendiente no ocupa).',
      },
    },
  },
};

const parameters = {
  FechaDisponibilidadQuery: {
    name: 'fecha',
    in: 'query',
    required: true,
    description: 'Día a consultar (YYYY-MM-DD, fecha local de la clínica). Un día que no existe (2026-02-31) responde 400.',
    schema: { type: 'string', pattern: PATRON_FECHA },
    example: '2026-12-01',
  },
};

module.exports = { schemas, parameters };
