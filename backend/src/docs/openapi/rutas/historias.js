'use strict';

/**
 * Rutas de la historia clínica (paths relativos a servers[0] = /api).
 * Código real: src/modules/historias/{historia.routes,historia.schema,historia.rules,historia.service,historia.controller}.js
 *
 * La historia clínica es 1 a 1 con la cita (`citaId` único) y por eso cuelga de ella
 * (`/citas/{id}/historia`). El historial de una mascota (`/mascotas/{id}/historial`) las reúne todas.
 * Son datos sensibles: el SUPER_ADMIN nunca las ve (403) y lo que el usuario no puede ver responde 404, no 403.
 *
 * Las constantes (ventana de edición, estados con historia, longitud máxima) se IMPORTAN de
 * historia.rules.js: las descripciones se generan a partir de ellas.
 */

const { ROLES } = require('../../../constants/roles');
const {
  VENTANA_EDICION_HORAS,
  ESTADOS_CON_HISTORIA,
  MAX_TEXTO_HISTORIA,
} = require('../../../modules/historias/historia.rules');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const E = require('../ejemplos');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;
const ROLES_LECTURA = [ADMIN_CLINICA, VETERINARIO, CLIENTE];
const ROLES_ESCRITURA = [VETERINARIO];

const ESTADOS = ESTADOS_CON_HISTORIA.map((e) => `\`${e}\``).join(' o ');

// --- Respuestas reutilizadas (cada llamada devuelve un objeto nuevo) -----------------------------

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

// 403 de la lectura (sin tenantScope): el SUPER_ADMIN recibe ROL_NO_PERMITIDO.
const prohibidoLectura = () =>
  respuestaError(
    403,
    ['ROL_NO_PERMITIDO', 'CLINICA_SUSPENDIDA'],
    'El SUPER_ADMIN no puede leer historias clínicas (datos sensibles), o la clínica del personal está suspendida'
  );

// 403 de la escritura (authorize + tenantScope + reglas de la historia).
const prohibidoEscritura = () =>
  respuestaError(
    403,
    ['ROL_NO_PERMITIDO', 'NO_ES_VETERINARIO_ASIGNADO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'],
    'Solo el veterinario asignado a la cita puede escribir su historia: otro rol, otro veterinario o clínica suspendida',
    {
      SIN_CLINICA: {
        summary: 'El veterinario no tiene clínica asignada (solo ante datos inconsistentes)',
      },
    }
  );

const citaNoEncontrada = (descripcion) => respuestaError(404, ['CITA_NO_ENCONTRADA'], descripcion);

const parametroCita = [refParametro('CitaId')];

const DETALLES_DATOS_INVALIDOS = [
  { campo: 'diagnostico', mensaje: 'Debe tener al menos 3 caracteres' },
  { campo: 'citaId', mensaje: 'Campos no permitidos: citaId' },
];

const EJEMPLOS_CUERPO = {
  completo: {
    summary: 'Con diagnóstico, receta y observaciones',
    value: {
      diagnostico: 'Otitis externa leve en el oído derecho',
      receta: 'Limpieza ótica cada 12 horas durante 7 días. Gotas óticas: 3 gotas cada 12 horas.',
      observaciones: 'Control en 10 días. Evitar baños hasta entonces.',
    },
  },
  minimo: {
    summary: 'Solo el diagnóstico (receta y observaciones quedan en null)',
    value: { diagnostico: 'Vacunación anual al día, sin hallazgos' },
  },
};

// Cómo se calcula el plazo, repetido en el texto de las tres operaciones que lo mencionan.
const TEXTO_PLAZO =
  `La historia se puede **editar durante ${VENTANA_EDICION_HORAS} horas desde que se registró** (\`createdAt\`): ` +
  '`editableHasta` indica el instante exacto en que se cierra el plazo (`createdAt` + ' +
  `${VENTANA_EDICION_HORAS} h). Pasado ese instante, el PUT responde 422 \`HISTORIA_NO_EDITABLE\`.`;

const paths = {
  '/citas/{id}/historia': {
    get: {
      tags: ['Historia clínica'],
      summary: 'Obtener la historia clínica de una cita',
      description: descripcionProtegida(
        ROLES_LECTURA,
        'Devuelve la historia clínica (diagnóstico, receta y observaciones) de **una cita**. Cada cita tiene como máximo una ' +
          'historia. Quién puede leerla:\n\n' +
          '- **VETERINARIO:** la de sus propias citas.\n' +
          '- **ADMIN_CLINICA:** la de cualquier cita de su clínica.\n' +
          '- **CLIENTE:** la de las citas de sus mascotas, **solo cuando la cita está `COMPLETADA`**. Mientras la cita está ' +
          '`EN_CURSO` lo que existe es un borrador del veterinario y la respuesta es 404 `HISTORIA_NO_ENCONTRADA`.\n' +
          '- **SUPER_ADMIN:** 403 `ROL_NO_PERMITIDO` (son datos sensibles).\n\n' +
          'Una cita que no existe o que el usuario no puede ver (de otra clínica, de otro veterinario o de otro cliente) responde ' +
          '404 `CITA_NO_ENCONTRADA`, nunca 403. Una cita **sin historia** responde 404 `HISTORIA_NO_ENCONTRADA`: el frontend ' +
          'lo interpreta como "aún sin historia", no como un error.'
      ),
      operationId: 'obtenerHistoriaCita',
      'x-roles': ROLES_LECTURA,
      parameters: parametroCita,
      responses: {
        200: respuestaExito('La historia clínica de la cita', ref('HistoriaClinica'), {
          data: E.HISTORIA_FIRULAIS,
          message: 'Historia clínica obtenida',
        }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibidoLectura(),
        404: respuestaError(
          404,
          ['CITA_NO_ENCONTRADA', 'HISTORIA_NO_ENCONTRADA'],
          'La cita no existe o está fuera del alcance del usuario, o la cita no tiene historia (o el CLIENTE aún no puede verla)',
          {
            HISTORIA_NO_ENCONTRADA: {
              summary: 'La cita aún no tiene historia clínica, o es el CLIENTE y la cita todavía no está COMPLETADA',
            },
          }
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    post: {
      tags: ['Historia clínica'],
      summary: 'Registrar la historia clínica de una cita',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Crea la historia clínica de la cita. **Solo la puede escribir el veterinario asignado a esa cita**, y solo cuando la ' +
          `cita está ${ESTADOS}: una cita \`COMPLETADA\` admite registrar su historia sin plazo.\n\n` +
          'Las comprobaciones se aplican **en este orden**:\n\n' +
          '1. La cita existe en la clínica del veterinario (404 `CITA_NO_ENCONTRADA`).\n' +
          '2. El usuario es veterinario (403 `ROL_NO_PERMITIDO`).\n' +
          '3. Es el veterinario asignado a la cita (403 `NO_ES_VETERINARIO_ASIGNADO`).\n' +
          `4. El estado de la cita es ${ESTADOS} (422 \`HISTORIA_NO_PERMITIDA\`).\n` +
          '5. La cita no tiene ya una historia (409 `HISTORIA_YA_EXISTE`): para cambiarla se usa el PUT.\n\n' +
          '**Cuerpo:**\n\n' +
          `- \`diagnostico\`: obligatorio, de 3 a ${MAX_TEXTO_HISTORIA} caracteres (se recortan los espacios de los extremos).\n` +
          `- \`receta\` y \`observaciones\`: opcionales, hasta ${MAX_TEXTO_HISTORIA} caracteres. Omitidas, vacías o \`null\` se guardan como \`null\`.\n` +
          '- No admite campos adicionales: un `citaId` en el cuerpo se rechaza con 400 (la cita sale de la URL).\n\n' +
          `${TEXTO_PLAZO}\n\n` +
          'Completar la cita **no exige** haber registrado la historia.'
      ),
      operationId: 'registrarHistoriaCita',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroCita,
      requestBody: cuerpoJson(ref('HistoriaClinicaGuardar'), EJEMPLOS_CUERPO),
      responses: {
        201: respuestaExito('Historia clínica registrada', ref('HistoriaClinica'), {
          data: E.HISTORIA_FIRULAIS,
          message: 'Historia clínica registrada',
        }),
        400: datosInvalidos(DETALLES_DATOS_INVALIDOS),
        401: refRespuesta('Unauthorized'),
        403: prohibidoEscritura(),
        404: citaNoEncontrada('La cita no existe en la clínica del veterinario'),
        409: respuestaError(409, ['HISTORIA_YA_EXISTE'], 'La cita ya tiene una historia clínica (usa el PUT para modificarla)'),
        413: refRespuesta('PayloadTooLarge'),
        422: respuestaError(
          422,
          ['HISTORIA_NO_PERMITIDA'],
          `La cita no está ${ESTADOS_CON_HISTORIA.join(' ni ')}: no admite historia`
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    put: {
      tags: ['Historia clínica'],
      summary: 'Reemplazar la historia clínica de una cita',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        '**Reemplazo completo (PUT):** el cuerpo describe la historia entera. Los campos opcionales que no se envíen (`receta`, ' +
          '`observaciones`), así como las cadenas vacías, quedan en `null`; no son "dejar como estaba". Mismas reglas de cuerpo ' +
          'que `POST /citas/{id}/historia`.\n\n' +
          `${TEXTO_PLAZO} El plazo se mide desde la creación de la historia, no desde la última edición.\n\n` +
          'Las comprobaciones se aplican **en este orden**:\n\n' +
          '1. La cita existe en la clínica del veterinario (404 `CITA_NO_ENCONTRADA`).\n' +
          '2. El usuario es veterinario (403 `ROL_NO_PERMITIDO`).\n' +
          '3. Es el veterinario asignado a la cita (403 `NO_ES_VETERINARIO_ASIGNADO`).\n' +
          `4. El estado de la cita es ${ESTADOS} (422 \`HISTORIA_NO_PERMITIDA\`).\n` +
          '5. La cita ya tiene historia (404 `HISTORIA_NO_ENCONTRADA`; para crearla se usa el POST).\n' +
          `6. No han pasado ${VENTANA_EDICION_HORAS} horas desde que se registró (422 \`HISTORIA_NO_EDITABLE\`).`
      ),
      operationId: 'actualizarHistoriaCita',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroCita,
      requestBody: cuerpoJson(ref('HistoriaClinicaGuardar'), EJEMPLOS_CUERPO),
      responses: {
        200: respuestaExito(
          'Historia clínica actualizada (`editableHasta` no cambia: sigue siendo `createdAt` + el plazo)',
          ref('HistoriaClinica'),
          {
            data: {
              ...E.HISTORIA_FIRULAIS,
              receta: 'Limpieza ótica cada 12 horas durante 10 días. Gotas óticas: 3 gotas cada 12 horas.',
              updatedAt: '2026-11-24T18:05:00.000Z',
            },
            message: 'Historia clínica actualizada',
          }
        ),
        400: datosInvalidos(DETALLES_DATOS_INVALIDOS),
        401: refRespuesta('Unauthorized'),
        403: prohibidoEscritura(),
        404: respuestaError(
          404,
          ['CITA_NO_ENCONTRADA', 'HISTORIA_NO_ENCONTRADA'],
          'La cita no existe en la clínica del veterinario, o todavía no tiene historia que editar',
          {
            HISTORIA_NO_ENCONTRADA: {
              summary: 'La cita aún no tiene historia clínica (primero hay que registrarla con el POST)',
            },
          }
        ),
        413: refRespuesta('PayloadTooLarge'),
        422: respuestaError(
          422,
          ['HISTORIA_NO_PERMITIDA', 'HISTORIA_NO_EDITABLE'],
          `La cita no está ${ESTADOS_CON_HISTORIA.join(' ni ')}, o ya pasó el plazo de ${VENTANA_EDICION_HORAS} horas para editar la historia`
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/mascotas/{id}/historial': {
    get: {
      tags: ['Historia clínica'],
      summary: 'Obtener el historial clínico de una mascota',
      description: descripcionProtegida(
        ROLES_LECTURA,
        'Lista las historias clínicas de **todas las citas de una mascota**, cada una con los datos de su cita (fecha, estado, ' +
          'clínica, servicio y veterinario). Ordenado de la **más reciente a la más antigua** por la fecha de la cita ' +
          '(`cita.fechaHora`). **No hay paginación**: `meta.total` indica cuántas se devuelven. Quién puede verlo:\n\n' +
          '- **CLIENTE:** solo si la mascota es suya (si no, 404 `MASCOTA_NO_ENCONTRADA`) y **solo las historias de citas ' +
          '`COMPLETADA`**.\n' +
          '- **ADMIN_CLINICA y VETERINARIO:** la mascota debe tener **alguna cita en su clínica** (si no, 404 ' +
          '`MASCOTA_NO_ENCONTRADA`, la misma regla que `GET /mascotas/{id}`). Se listan todas las historias de citas de **su ' +
          'clínica**, también las escritas por otros veterinarios; nunca las de otras clínicas.\n' +
          '- **SUPER_ADMIN:** 403 `ROL_NO_PERMITIDO` (son datos sensibles).\n\n' +
          'Una mascota sin historias devuelve `data: []` con `meta.total` 0.'
      ),
      operationId: 'obtenerHistorialMascota',
      'x-roles': ROLES_LECTURA,
      parameters: [refParametro('MascotaIdPath')],
      responses: {
        200: respuestaExito(
          'Historial clínico de la mascota (de la cita más reciente a la más antigua), con `meta.total`',
          { type: 'array', items: ref('EntradaHistorial') },
          {
            data: [E.ENTRADA_HISTORIAL_RECIENTE, E.ENTRADA_HISTORIAL_ANTERIOR],
            message: 'Historial clínico obtenido',
            meta: { total: 2 },
          },
          { meta: ref('MetaTotal') }
        ),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibidoLectura(),
        404: respuestaError(
          404,
          ['MASCOTA_NO_ENCONTRADA'],
          'La mascota no existe, es de otro dueño (CLIENTE) o no tiene citas en la clínica del personal (no se distingue)'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
