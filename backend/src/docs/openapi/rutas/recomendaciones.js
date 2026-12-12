'use strict';

/**
 * Rutas de las recomendaciones por especie (paths relativos a servers[0] = /api).
 * Código real: src/modules/recomendaciones/{recomendacion.routes,recomendacion.schema,recomendacion.service,recomendacion.controller}.js
 *
 * Orden de middlewares real (rutas del personal): authenticate -> authorize (rol) -> tenantScope (clínica) -> validate.
 * Todo el personal (ADMIN_CLINICA y VETERINARIO) ve y crea; solo el autor (VETERINARIO) y el ADMIN_CLINICA modifican o borran.
 * La ruta pública no exige token, solo ve clínicas ACTIVAS y recomendaciones activas, y no muestra el autor.
 */

const { ROLES } = require('../../../constants/roles');
const { CONTENIDO_MAX } = require('../../../constants/recomendaciones');
const { LIMITE_MAXIMO } = require('../../../utils/paginacion');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const { RECOMENDACION, RECOMENDACION_DE_OTRO, aPublica, META } = require('../ejemplosRecomendaciones');
const { CLINICA_DE_PEDIDO } = require('../ejemplosTienda');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;
const ROLES_PERSONAL = [ADMIN_CLINICA, VETERINARIO];

const prohibido = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación', {
    SIN_CLINICA: { summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)' },
  });

// 403 de PATCH/DELETE: además de los comunes, un veterinario que toca la de un compañero.
const prohibidoModificar = () =>
  respuestaError(
    403,
    ['ROL_NO_PERMITIDO', 'RECOMENDACION_AJENA', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'],
    'Sin permiso: rol no permitido o un veterinario que intenta modificar la recomendación de un compañero',
    { SIN_CLINICA: { summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)' } }
  );

const noEncontrada = () =>
  respuestaError(404, ['RECOMENDACION_NO_ENCONTRADA'], 'La recomendación no existe o es de otra clínica (no se distingue)');

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

const consultaPaginada = [refParametro('PaginaQuery'), refParametro('LimiteQuery')];
const parametroId = [refParametro('RecomendacionId')];

const paths = {
  '/public/recomendaciones': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Listar los consejos de todas las clínicas',
      description:
        'Consejos **activos** de **todas las clínicas activas**, paginados y con los más recientes primero. Cada uno trae la ' +
        '`clinica` que lo publicó (para enlazar a su ficha); nunca el autor. Alimenta la página «Consejos» y el inicio.\n\n' +
        '- `especie` y `categoria` filtran; `pagina` y `limite` (1 a ' + LIMITE_MAXIMO + ', 12 por defecto) paginan.\n' +
        '- Sin consejos publicados devuelve una lista vacía (200), no un error.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarRecomendacionesGenerales',
      security: [],
      parameters: [refParametro('RecomendacionEspecieQuery'), refParametro('RecomendacionCategoriaQuery'), ...consultaPaginada],
      responses: {
        200: respuestaExito(
          'Página de consejos de las clínicas activas',
          { type: 'array', items: ref('RecomendacionGeneral') },
          {
            data: [aPublica(RECOMENDACION), aPublica(RECOMENDACION_DE_OTRO)].map((r) => ({ ...r, clinica: CLINICA_DE_PEDIDO })),
            message: 'Recomendaciones de las clínicas',
            meta: META,
          },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro de la query no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'limite', mensaje: `Debe ser menor o igual a ${LIMITE_MAXIMO}` }] },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/recomendaciones': {
    get: {
      tags: ['Recomendaciones'],
      summary: 'Listar las recomendaciones de mi clínica',
      description: descripcionProtegida(
        ROLES_PERSONAL,
        'Recomendaciones de la clínica del usuario (activas y ocultas), **paginadas** y ordenadas por especie, categoría y título. ' +
          'Todo el personal ve las de toda la clínica; cada elemento indica quién la escribió (`autor`), si es del usuario (`esMia`) y si puede ' +
          'modificarla (`puedeModificar`). La clínica sale del token.\n\n' +
          '- `especie`, `categoria`, `activa` (`true`/`false`) y `mias=true` filtran el listado.\n' +
          `- \`pagina\` (desde 1) y \`limite\` (1 a ${LIMITE_MAXIMO}, 12 por defecto); \`meta\` trae el total y el número de páginas.`
      ),
      operationId: 'listarRecomendaciones',
      'x-roles': ROLES_PERSONAL,
      parameters: [
        refParametro('RecomendacionEspecieQuery'),
        refParametro('RecomendacionCategoriaQuery'),
        refParametro('RecomendacionActivaQuery'),
        refParametro('RecomendacionMiasQuery'),
        ...consultaPaginada,
      ],
      responses: {
        200: respuestaExito(
          'Página de recomendaciones de la clínica',
          { type: 'array', items: ref('Recomendacion') },
          { data: [RECOMENDACION, RECOMENDACION_DE_OTRO], message: 'Recomendaciones obtenidas', meta: META },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro de la query no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'especie', mensaje: 'Valor no permitido. Opciones válidas: PERRO, GATO, CONEJO, AVE, OTRO' }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    post: {
      tags: ['Recomendaciones'],
      summary: 'Crear una recomendación',
      description: descripcionProtegida(
        ROLES_PERSONAL,
        'Crea una recomendación de la clínica del usuario; el **autor es quien la crea**. La clínica y el autor salen SIEMPRE del token: ' +
          'el cuerpo no admite `clinicaId` ni `autorId` (ni ninguna otra clave desconocida) y los rechaza con 400.\n\n' +
          `- \`especie\` (catálogo de especies de la plataforma) y \`categoria\` (\`LIMPIEZA\`, \`CUIDADO\`, \`ALIMENTACION\`, \`COMPORTAMIENTO\`) son obligatorias.\n` +
          `- \`titulo\` (3 a 100 caracteres) y \`contenido\` (10 a ${CONTENIDO_MAX}) son **texto plano**: se rechaza lo que parezca una etiqueta HTML.\n` +
          '- `activa`: `true` si se omite. Solo las activas aparecen en la ficha pública de la clínica.\n\n' +
          '> Es información general: la ficha pública avisa de que no reemplaza una consulta veterinaria.'
      ),
      operationId: 'crearRecomendacion',
      'x-roles': ROLES_PERSONAL,
      requestBody: cuerpoJson(ref('RecomendacionCrear'), {
        completo: {
          summary: 'Consejo de cuidado para perros',
          value: {
            especie: 'PERRO',
            categoria: 'CUIDADO',
            titulo: 'Paseos diarios',
            contenido: 'Un perro adulto necesita al menos dos paseos al día para gastar energía y mantener un peso saludable.',
            activa: true,
          },
        },
        borrador: {
          summary: 'Guardarla oculta (borrador)',
          value: {
            especie: 'GATO',
            categoria: 'LIMPIEZA',
            titulo: 'Limpieza del arenero',
            contenido: 'Retira los residuos del arenero a diario y cámbialo por completo una vez por semana.',
            activa: false,
          },
        },
      }),
      responses: {
        201: respuestaExito('Recomendación creada', ref('Recomendacion'), { data: RECOMENDACION, message: 'Recomendación creada' }),
        400: datosInvalidos([
          { campo: 'titulo', mensaje: 'El texto no admite etiquetas HTML' },
          { campo: 'clinicaId', mensaje: 'Campos no permitidos: clinicaId' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/recomendaciones/{id}': {
    patch: {
      tags: ['Recomendaciones'],
      summary: 'Modificar una recomendación (cambio parcial)',
      description: descripcionProtegida(
        ROLES_PERSONAL,
        'Cambia **solo los campos enviados** (al menos uno). Lo puede hacer **su autor** (VETERINARIO) o el **ADMIN_CLINICA** (cualquiera de su ' +
          'clínica); un veterinario que intenta modificar la de un compañero recibe 403 `RECOMENDACION_AJENA`. Una de otra clínica o inexistente ' +
          'responde 404 (se comprueba antes que el permiso). `activa: false` la oculta de la ficha pública sin borrarla.'
      ),
      operationId: 'actualizarRecomendacion',
      'x-roles': ROLES_PERSONAL,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('RecomendacionActualizar'), {
        ocultar: { summary: 'Ocultarla de la ficha pública', value: { activa: false } },
        reescribir: {
          summary: 'Cambiar el título y el texto',
          value: { titulo: 'Paseos y juego', contenido: 'Dos paseos al día y diez minutos de juego activo ayudan a que el perro llegue tranquilo a casa.' },
        },
      }),
      responses: {
        200: respuestaExito('Recomendación actualizada', ref('Recomendacion'), {
          data: { ...RECOMENDACION, activa: false },
          message: 'Recomendación actualizada',
        }),
        400: datosInvalidos([{ campo: '(raíz)', mensaje: 'Envía al menos un campo para modificar' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibidoModificar(),
        404: noEncontrada(),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Recomendaciones'],
      summary: 'Eliminar una recomendación',
      description: descripcionProtegida(
        ROLES_PERSONAL,
        'Borra la recomendación (nada depende de ella; para ocultarla sin perderla, usa `PATCH` con `activa: false`). Mismos permisos que el ' +
          '`PATCH`: su autor o el ADMIN_CLINICA; un compañero recibe 403 `RECOMENDACION_AJENA` y una de otra clínica, 404. Responde 204 sin cuerpo.'
      ),
      operationId: 'eliminarRecomendacion',
      'x-roles': ROLES_PERSONAL,
      parameters: parametroId,
      responses: {
        204: { description: 'Recomendación eliminada: sin cuerpo.' },
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibidoModificar(),
        404: noEncontrada(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/{clinicaId}/recomendaciones': {
    get: {
      tags: ['Recomendaciones'],
      summary: 'Recomendaciones públicas de una clínica',
      description:
        'Recomendaciones **activas** de una clínica **activa**, paginadas y ordenadas por especie, categoría y título, con solo lo necesario ' +
        'para mostrarlas en la ficha (`RecomendacionPublica`: **sin autor**, sin estado y sin la clínica). `especie` y `categoria` filtran; ' +
        `\`pagina\` (desde 1) y \`limite\` (1 a ${LIMITE_MAXIMO}, 12 por defecto) paginan. Son consejos generales de la clínica: no reemplazan una ` +
        'consulta veterinaria.\n\n' +
        'Si la clínica no existe **o está suspendida**, responde 404 `CLINICA_NO_ENCONTRADA`.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarRecomendacionesPublicas',
      security: [],
      parameters: [
        refParametro('ClinicaIdPath'),
        refParametro('RecomendacionEspecieQuery'),
        refParametro('RecomendacionCategoriaQuery'),
        ...consultaPaginada,
      ],
      responses: {
        200: respuestaExito(
          'Página de recomendaciones activas de la clínica',
          { type: 'array', items: ref('RecomendacionPublica') },
          { data: [aPublica(RECOMENDACION), aPublica(RECOMENDACION_DE_OTRO)], message: 'Recomendaciones de la clínica', meta: META },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la clínica o un parámetro de la query no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'clinicaId', mensaje: 'Debe ser un identificador UUID válido' }] },
        }),
        404: respuestaError(404, ['CLINICA_NO_ENCONTRADA'], 'La clínica no existe o está suspendida', {
          CLINICA_NO_ENCONTRADA: { message: 'La clínica no existe o no está disponible' },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
