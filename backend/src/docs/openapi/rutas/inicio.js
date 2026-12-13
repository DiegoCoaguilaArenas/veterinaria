'use strict';

/**
 * Rutas del contenido del inicio: banners y clínicas destacadas (paths relativos a servers[0] = /api).
 * Código real: src/modules/inicio/{inicio.routes,inicio.schema,inicio.service,inicio.controller}.js
 * Las gestionan el SUPER_ADMIN y el EDITOR_CONTENIDO (globales, sin tenantScope); la lectura para el inicio es pública.
 */

const { ROLES } = require('../../../constants/roles');
const { DESTACADAS_MAX, BANNERS_PUBLICOS_MAX } = require('../../../constants/inicio');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const { BANNER, BANNER_2, DESTACADA, DESTACADA_2 } = require('../ejemplosContenido');
const { CLINICA_PATITAS, CLINICA_WASI, IDS, aClinicaPublica } = require('../ejemplos');

const GESTION = [ROLES.SUPER_ADMIN, ROLES.EDITOR_CONTENIDO];
const TAG = 'Inicio';

const prohibido = () => respuestaError(403, ['ROL_NO_PERMITIDO'], 'Solo el SUPER_ADMIN y el EDITOR_CONTENIDO pueden usar esta operación');
const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });
const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', { VALIDATION_ERROR: { details } });
const bannerNoEncontrado = () => respuestaError(404, ['BANNER_NO_ENCONTRADO'], 'El banner no existe');
const comunes = { 500: refRespuesta('InternalError'), 503: refRespuesta('ServiceUnavailable') };
const protegidas = { 401: refRespuesta('Unauthorized'), 403: prohibido() };

const paths = {
  '/public/banners': {
    get: {
      tags: [TAG],
      summary: 'Banners del inicio',
      description:
        `Los banners **activos**, por orden (máximo ${BANNERS_PUBLICOS_MAX}). Sin banners activos devuelve una lista vacía (200).\n\n` +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarBannersPublicos',
      security: [],
      responses: {
        200: respuestaExito('Banners activos', { type: 'array', items: ref('Banner') }, { data: [BANNER], message: 'Banners del inicio' }),
        ...comunes,
      },
    },
  },

  '/public/clinicas/destacadas': {
    get: {
      tags: [TAG],
      summary: 'Clínicas destacadas del inicio',
      description:
        'Las clínicas que la administración fijó **a mano** (en su orden) y que sigan activas. Si no hay ninguna fijada, devuelve la ' +
        `selección automática: las primeras clínicas activas por nombre. \`limite\` (1 a ${DESTACADAS_MAX}, 6 por defecto) acota la lista.\n\n` +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarClinicasDestacadas',
      security: [],
      parameters: [refParametro('DestacadasLimiteQuery')],
      responses: {
        200: respuestaExito(
          'Clínicas destacadas',
          { type: 'array', items: ref('ClinicaPublica') },
          { data: [aClinicaPublica(CLINICA_PATITAS), aClinicaPublica(CLINICA_WASI)], message: 'Clínicas destacadas' }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El parámetro `limite` no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'limite', mensaje: `Debe ser menor o igual a ${DESTACADAS_MAX}` }] },
        }),
        ...comunes,
      },
    },
  },

  '/banners': {
    get: {
      tags: [TAG],
      summary: 'Listar todos los banners',
      description: descripcionProtegida(GESTION, 'Todos los banners (activos e inactivos), por orden.'),
      operationId: 'listarBanners',
      'x-roles': GESTION,
      responses: {
        200: respuestaExito('Banners', { type: 'array', items: ref('Banner') }, { data: [BANNER, BANNER_2], message: 'Banners obtenidos' }),
        ...protegidas,
        ...comunes,
      },
    },
    post: {
      tags: [TAG],
      summary: 'Crear un banner',
      description: descripcionProtegida(
        GESTION,
        'Crea un banner. Sin `orden` va al final. El texto es **texto plano** (se rechaza lo que parezca una etiqueta HTML) y el `enlace` ' +
          'es una ruta interna (`/clinicas`) o una URL `http(s)://`.'
      ),
      operationId: 'crearBanner',
      'x-roles': GESTION,
      requestBody: cuerpoJson(ref('BannerCrear'), {
        completo: {
          summary: 'Con botón',
          value: { titulo: BANNER.titulo, texto: BANNER.texto, etiquetaBoton: BANNER.etiquetaBoton, enlace: BANNER.enlace, estilo: 'PRIMARIO' },
        },
        minimo: { summary: 'Solo el título', value: { titulo: 'Semana de la vacunación' } },
      }),
      responses: {
        201: respuestaExito('Banner creado', ref('Banner'), { data: BANNER, message: 'Banner creado' }),
        400: datosInvalidos([{ campo: 'enlace', mensaje: 'El enlace debe ser una ruta interna (/clinicas) o una URL http(s)' }]),
        ...protegidas,
        413: refRespuesta('PayloadTooLarge'),
        ...comunes,
      },
    },
  },

  '/banners/{id}': {
    patch: {
      tags: [TAG],
      summary: 'Modificar un banner',
      description: descripcionProtegida(GESTION, 'Cambia solo los campos enviados (al menos uno). `""` o `null` vacían `texto`, `etiquetaBoton` y `enlace`.'),
      operationId: 'actualizarBanner',
      'x-roles': GESTION,
      parameters: [refParametro('BannerId')],
      requestBody: cuerpoJson(ref('BannerActualizar'), { ocultar: { summary: 'Ocultarlo del inicio', value: { activo: false } } }),
      responses: {
        200: respuestaExito('Banner actualizado', ref('Banner'), { data: { ...BANNER, activo: false }, message: 'Banner actualizado' }),
        400: datosInvalidos([{ campo: 'titulo', mensaje: 'Debe tener al menos 3 caracteres' }]),
        ...protegidas,
        404: bannerNoEncontrado(),
        413: refRespuesta('PayloadTooLarge'),
        ...comunes,
      },
    },
    delete: {
      tags: [TAG],
      summary: 'Eliminar un banner',
      description: descripcionProtegida(GESTION, 'Elimina el banner (204 sin cuerpo). Para quitarlo del inicio sin borrarlo, usa `PATCH` con `activo: false`.'),
      operationId: 'eliminarBanner',
      'x-roles': GESTION,
      parameters: [refParametro('BannerId')],
      responses: {
        204: { description: 'Banner eliminado' },
        400: idInvalido(),
        ...protegidas,
        404: bannerNoEncontrado(),
        ...comunes,
      },
    },
  },

  '/destacados/clinicas': {
    get: {
      tags: [TAG],
      summary: 'Ver las clínicas destacadas a mano',
      description: descripcionProtegida(
        GESTION,
        'La lista que se fijó a mano, en su orden y con el estado de cada clínica (por si alguna se suspendió después). **Vacía** significa que ' +
          'el inicio usa la selección automática.'
      ),
      operationId: 'listarDestacadasAdmin',
      'x-roles': GESTION,
      responses: {
        200: respuestaExito(
          'Clínicas destacadas a mano',
          { type: 'array', items: ref('ClinicaDestacadaAdmin') },
          { data: [DESTACADA, DESTACADA_2], message: 'Clínicas destacadas a mano' }
        ),
        ...protegidas,
        ...comunes,
      },
    },
    put: {
      tags: [TAG],
      summary: 'Fijar las clínicas destacadas',
      description: descripcionProtegida(
        GESTION,
        `Reemplaza la lista completa (máx. ${DESTACADAS_MAX}, sin repetidas): el orden del arreglo es el orden en el inicio. Todas deben existir y estar ` +
          '**activas** (422 `CLINICA_NO_DISPONIBLE` si no). Con `clinicaIds: []` se vuelve a la selección automática. Devuelve la lista guardada.'
      ),
      operationId: 'guardarDestacadas',
      'x-roles': GESTION,
      requestBody: cuerpoJson(ref('DestacadasEntrada'), {
        dos: { summary: 'Dos clínicas', value: { clinicaIds: [IDS.clinicaWasi, IDS.clinicaPatitas] } },
        automatica: { summary: 'Volver a la selección automática', value: { clinicaIds: [] } },
      }),
      responses: {
        200: respuestaExito(
          'Lista guardada',
          { type: 'array', items: ref('ClinicaDestacadaAdmin') },
          { data: [DESTACADA_2, { ...DESTACADA, orden: 1 }], message: 'Clínicas destacadas guardadas' }
        ),
        400: datosInvalidos([{ campo: 'clinicaIds', mensaje: 'No puede haber clínicas repetidas' }]),
        ...protegidas,
        422: respuestaError(422, ['CLINICA_NO_DISPONIBLE'], 'Alguna clínica no existe o no está activa', {
          CLINICA_NO_DISPONIBLE: {
            message: 'Alguna de las clínicas no existe o no está activa',
            summary: 'Una de las clínicas no existe o está suspendida',
          },
        }),
        413: refRespuesta('PayloadTooLarge'),
        ...comunes,
      },
    },
  },
};

module.exports = paths;
