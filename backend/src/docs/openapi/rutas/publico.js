'use strict';

/**
 * Rutas públicas (paths relativos a servers[0] = /api): catálogo para elegir clínica y reservar.
 * Código real: src/routes/index.js (monta publicRouter y clinicaPublicRoutes),
 * src/modules/servicios/{servicio.routes,servicio.service}.js (listarPublicos) y
 * src/modules/clinicas/{clinica.public.routes,clinica.schema,clinica.service}.js.
 *
 * Ninguna exige token (`security: []`) y todas solo ven clínicas ACTIVAS: una clínica suspendida o
 * inexistente responde 404.
 *
 * Conflicto de rutas: `/public/clinicas/cercanas`, `/public/clinicas/buscar` y `/public/clinicas/{slug}` casan con la
 * misma URL. Express declara `/cercanas` y `/buscar` ANTES que `/:slug`, y por eso `cercanas` y `buscar` son slugs
 * reservados (no se puede crear una clínica con ese slug: 422 SLUG_RESERVADO). Los 3 `{param}` de un solo
 * segmento no chocan con `/{clinicaId}/servicios` ni `/{clinicaId}/veterinarios` (dos segmentos).
 */

const { respuestaError } = require('../errores');
const E = require('../ejemplos');
const {
  TIPO_JSON,
  ref,
  refParametro,
  refRespuesta,
  exito,
  respuestaExito,
} = require('../utils');
const { LIMITE_CERCANAS, RADIO_MAX_KM, RADIO_POR_DEFECTO_KM } = require('../../../modules/clinicas/clinica.rules');
const {
  MAX_ETIQUETAS_INTERPRETADAS,
  MAX_ETIQUETAS_ELEGIDAS,
  catalogoPublico,
} = require('../../../modules/clinicas/busqueda.rules');

const { SERVICIO_CONSULTA, SERVICIO_VACUNACION, aServicioPublico } = E;

// Mensaje real de CLINICA_NO_ENCONTRADA en las rutas públicas.
const clinicaNoDisponible = (descripcion) =>
  respuestaError(404, ['CLINICA_NO_ENCONTRADA'], descripcion, {
    CLINICA_NO_ENCONTRADA: { message: 'La clínica no existe o no está disponible' },
  });

// Cabeceras de la respuesta del logo (las fija clinica.controller.obtenerLogo).
const CABECERAS_LOGO = {
  'X-Content-Type-Options': {
    description: 'Impide que el navegador reinterprete el tipo del archivo.',
    schema: { type: 'string', enum: ['nosniff'] },
  },
  'Content-Security-Policy': {
    description: 'Aísla el archivo: nada se puede cargar ni ejecutar desde él.',
    schema: { type: 'string', example: "default-src 'none'; sandbox" },
  },
  'Content-Disposition': {
    description: 'Se muestra en el navegador (inline); el nombre usa la extensión real.',
    schema: { type: 'string', example: 'inline; filename="logo.png"' },
  },
  'Cache-Control': {
    description: 'Caché de un año: la URL (`?v=`) cambia cuando se sube otro logo.',
    schema: { type: 'string', example: 'public, max-age=31536000, immutable' },
  },
  'Cross-Origin-Resource-Policy': {
    description: 'Permite incrustar el logo desde otro origen (el sitio de la clínica).',
    schema: { type: 'string', enum: ['cross-origin'] },
  },
};

const paths = {
  '/public/clinicas': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Listar las clínicas activas',
      description:
        'Clínicas **activas**, paginadas y ordenadas por nombre, con la misma vista pública del resto del catálogo (`ClinicaPublica`: ' +
        'sin estado ni coordenadas). Alimenta el inicio y el directorio. Para buscar por necesidad o cercanía usa ' +
        '`/public/clinicas/buscar` y `/public/clinicas/cercanas`.\n\n' +
        '- `pagina` y `limite` (1 a 50, 12 por defecto).\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarClinicasPublicas',
      security: [],
      parameters: [refParametro('PaginaQuery'), refParametro('LimiteQuery')],
      responses: {
        200: respuestaExito(
          'Página de clínicas activas',
          { type: 'array', items: ref('ClinicaPublica') },
          { data: [E.aClinicaPublica(E.CLINICA_PATITAS), E.aClinicaPublica(E.CLINICA_WASI)], message: 'Clínicas activas', meta: { total: 2, pagina: 1, limite: 12, paginas: 1 } },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro de la query no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'limite', mensaje: 'Debe ser menor o igual a 50' }] },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/cercanas': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Buscar clínicas cercanas',
      description:
        'Devuelve las clínicas **activas** que están dentro de `radioKm` kilómetros del punto `lat`/`lng`, de la más cercana ' +
        'a la más lejana (a igual distancia, por nombre). Cada resultado trae la distancia en línea recta en `distanciaKm` ' +
        '(2 decimales) y las coordenadas de la clínica. Es el punto de partida de la reserva: el `id` de cada clínica es el ' +
        '`clinicaId` que pide `POST /citas`.\n\n' +
        '- `lat` y `lng` son **obligatorios**: ausentes, vacíos (`lat=`) o no numéricos (`lat=abc`) dan 400, igual que fuera de ' +
        'rango (−90 a 90 y −180 a 180).\n' +
        `- \`radioKm\`: de 1 a ${RADIO_MAX_KM} km (${RADIO_POR_DEFECTO_KM} si se omite).\n` +
        '- `icono`: deja solo las clínicas con al menos un servicio **activo** con ese `nombreIcono`. Se aplica **antes** del ' +
        'límite, así que una clínica lejana con ese servicio no se pierde por culpa de otras cercanas sin él.\n' +
        `- **Sin paginación:** se devuelven como máximo ${LIMITE_CERCANAS} clínicas. \`meta\` indica el total devuelto, el radio ` +
        'aplicado y el límite.\n\n' +
        '**Conflicto de rutas:** esta URL tiene prioridad sobre `GET /public/clinicas/{slug}`; por eso `cercanas` es un slug ' +
        'reservado y ninguna clínica puede llamarse así.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'buscarClinicasCercanas',
      security: [],
      parameters: [
        refParametro('LatQuery'),
        refParametro('LngQuery'),
        refParametro('RadioKmQuery'),
        refParametro('IconoQuery'),
      ],
      responses: {
        200: {
          description: 'Clínicas dentro del radio, de la más cercana a la más lejana, con `meta` (total, radio aplicado y límite)',
          content: {
            [TIPO_JSON]: {
              schema: exito({ type: 'array', items: ref('ClinicaCercana') }, { meta: ref('MetaCercanas') }),
              examples: {
                exito: {
                  summary: 'Desde la Plaza San Francisco (Cusco), radio por defecto',
                  value: {
                    success: true,
                    data: [E.aClinicaCercana(E.CLINICA_WASI, 2.08)],
                    message: 'Clínicas cercanas',
                    meta: { total: 1, radioKm: RADIO_POR_DEFECTO_KM, limite: LIMITE_CERCANAS },
                  },
                },
                sinResultados: {
                  summary: 'Ninguna clínica dentro del radio (no es un error)',
                  value: {
                    success: true,
                    data: [],
                    message: 'Clínicas cercanas',
                    meta: { total: 0, radioKm: 5, limite: LIMITE_CERCANAS },
                  },
                },
              },
            },
          },
        },
        400: respuestaError(400, ['VALIDATION_ERROR'], '`lat` o `lng` ausentes, vacíos, no numéricos o fuera de rango; `radioKm` fuera de 1 a 50; `icono` no válido', {
          VALIDATION_ERROR: {
            details: [
              { campo: 'lat', mensaje: 'Debe ser menor o igual a 90' },
              { campo: 'lng', mensaje: 'Este campo es obligatorio' },
            ],
          },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/buscar': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Buscar clínicas por necesidad',
      description:
        'Encuentra clínicas **activas** a partir de lo que necesita la mascota. Se envía texto libre en `q` («mi perro se ' +
        'rasca mucho»), etiquetas elegidas en `etiquetas` (chips de `GET /public/etiquetas`) o ambos. Es una búsqueda ' +
        '**determinista** con un diccionario de sinónimos (sin tildes ni mayúsculas, sin servicios externos): ' +
        `del texto se deducen hasta ${MAX_ETIQUETAS_INTERPRETADAS} etiquetas y las elegidas como chips (máx. ${MAX_ETIQUETAS_ELEGIDAS}) se suman con prioridad.\n\n` +
        '**Es una sugerencia de especialidad, no un diagnóstico.**\n\n' +
        'Una clínica aparece si declara alguna de esas etiquetas como **especialidad** o tiene un **servicio activo** que ' +
        'encaja (por su `etiqueta` o, si no la tiene, por su nombre). Cada resultado trae los motivos en `coincidencias` ' +
        '(`Se especializa en X`, `Ofrece el servicio X`; máx. 2 servicios por etiqueta) y una `relevancia` (3 puntos por ' +
        'especialidad y 2 por servicio). Orden: relevancia, luego distancia y luego nombre.\n\n' +
        '- Hace falta `q` (con texto) o `etiquetas`; si no, 400. Una etiqueta desconocida, repetida o más de ' +
        `${MAX_ETIQUETAS_ELEGIDAS} también dan 400, igual que cualquier parámetro que no exista.\n` +
        '- `lat` y `lng` van juntos y son opcionales: con ellos solo se consideran las clínicas dentro de `radioKm` ' +
        `(1 a ${RADIO_MAX_KM}, ${RADIO_POR_DEFECTO_KM} por defecto) y cada resultado trae \`distanciaKm\`; sin ellos se recorren todas las clínicas ` +
        'activas y `distanciaKm` es `null`. `radioKm` se ignora sin ubicación.\n' +
        '- Si no se entiende ninguna necesidad (ni chips ni palabras reconocidas) **no es un error**: 200 con `data: []` y ' +
        '`meta.sinInterpretacion: true`. El texto escrito nunca se devuelve; `meta.interpretacion` lista solo las etiquetas ' +
        'usadas.\n' +
        `- **Sin paginación:** como máximo ${LIMITE_CERCANAS} clínicas.\n\n` +
        '**Conflicto de rutas:** esta URL tiene prioridad sobre `GET /public/clinicas/{slug}`; por eso `buscar` es un slug ' +
        'reservado.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'buscarClinicasPorNecesidad',
      security: [],
      parameters: [
        refParametro('BuscarTextoQuery'),
        refParametro('BuscarEtiquetasQuery'),
        refParametro('LatOpcionalQuery'),
        refParametro('LngOpcionalQuery'),
        refParametro('RadioKmQuery'),
      ],
      responses: {
        200: {
          description: 'Clínicas que encajan con la necesidad, con los motivos de cada coincidencia y `meta` (total, límite, etiquetas usadas)',
          content: {
            [TIPO_JSON]: {
              schema: exito({ type: 'array', items: ref('ClinicaBusqueda') }, { meta: ref('MetaBusqueda') }),
              examples: {
                especialidad: {
                  summary: '«mi perro se rasca mucho»: se entiende Dermatología',
                  value: {
                    success: true,
                    data: [E.aClinicaBusqueda(E.CLINICA_PATITAS, null, [E.COINCIDENCIA_DERMATOLOGIA])],
                    message: 'Clínicas encontradas',
                    meta: {
                      total: 1,
                      limite: LIMITE_CERCANAS,
                      interpretacion: [{ clave: 'DERMATOLOGIA', nombre: 'Dermatología' }],
                      sinInterpretacion: false,
                    },
                  },
                },
                servicioConUbicacion: {
                  summary: 'Chip «Diagnóstico por imágenes» desde Cusco: la clínica ofrece un servicio con esa etiqueta',
                  value: {
                    success: true,
                    data: [E.aClinicaBusqueda(E.CLINICA_WASI, 2.08, [E.COINCIDENCIA_RAYOS_X])],
                    message: 'Clínicas encontradas',
                    meta: {
                      total: 1,
                      limite: LIMITE_CERCANAS,
                      interpretacion: [{ clave: 'IMAGENES', nombre: 'Diagnóstico por imágenes' }],
                      sinInterpretacion: false,
                    },
                  },
                },
                sinInterpretacion: {
                  summary: 'Texto sin ninguna necesidad reconocible (no es un error)',
                  value: {
                    success: true,
                    data: [],
                    message: 'Clínicas encontradas',
                    meta: { total: 0, limite: LIMITE_CERCANAS, interpretacion: [], sinInterpretacion: true },
                  },
                },
              },
            },
          },
        },
        400: respuestaError(
          400,
          ['VALIDATION_ERROR'],
          'Sin `q` ni `etiquetas`; etiqueta desconocida, repetida o más de 5; `lat` sin `lng` (o al revés); coordenadas o `radioKm` fuera de rango; parámetro desconocido',
          {
            VALIDATION_ERROR: {
              details: [
                { campo: 'q', mensaje: 'Indica q (qué necesita tu mascota) o etiquetas' },
                { campo: 'lng', mensaje: 'Es obligatorio si se indica lat' },
              ],
            },
          }
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/etiquetas': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Listar las etiquetas de especialidad',
      description:
        'Catálogo cerrado de etiquetas (especialidades y necesidades) que se usan como chips del buscador, como ' +
        'especialidades de una clínica (`PUT /clinicas/mia/especialidades`) y como `etiqueta` de un servicio. Cada ' +
        'entrada trae `clave` (lo que viaja por la API), `nombre` para mostrar e `icono` (nombre de `lucide-react`). ' +
        'El diccionario interno de sinónimos NO se publica. No hay paginación.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarEtiquetas',
      security: [],
      responses: {
        200: respuestaExito(
          'Etiquetas del catálogo, en su orden',
          { type: 'array', items: ref('Etiqueta') },
          { data: catalogoPublico(), message: 'Etiquetas disponibles' }
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/{slug}': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Obtener una clínica por su slug',
      description:
        'Devuelve los datos públicos de una clínica **activa** a partir de su `slug` (el identificador legible de la URL de ' +
        'su marca blanca). Incluye `id`, `nombre`, `slug`, `direccion`, `telefono`, `logoUrl`, `logoArchivoUrl` (logo subido, que ' +
        'tiene prioridad sobre `logoUrl`), `plantilla` (diseño de la ficha), `colorPrimario`, ' +
        '`colorSecundario` y `especialidades` (claves del catálogo de `GET /public/etiquetas`, en el orden del catálogo): ' +
        '**no** muestra `estado`, coordenadas ni fechas.\n\n' +
        '- El slug se recorta y se pasa a minúsculas antes de buscarlo (`CLINICA-NORTE` equivale a `clinica-norte`).\n' +
        '- Un slug con formato inválido (guiones bajos, espacios, menos de 3 caracteres) responde 400.\n' +
        '- Una clínica **suspendida** o que no existe responde 404 `CLINICA_NO_ENCONTRADA` (no se distingue).\n' +
        '- `cercanas` y `buscar` no se pueden usar como slug: `GET /public/clinicas/cercanas` es la búsqueda por cercanía y ' +
        '`GET /public/clinicas/buscar` la búsqueda por necesidad. Un slug válido ' +
        'que no corresponde a ninguna clínica (como `mia`) responde 404.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'obtenerClinicaPorSlug',
      security: [],
      parameters: [refParametro('SlugPath')],
      responses: {
        200: respuestaExito(
          'Ficha pública de la clínica, con sus especialidades',
          ref('ClinicaFicha'),
          { data: E.aClinicaFicha(E.CLINICA_PATITAS, E.ESPECIALIDADES_PATITAS), message: 'Clínica obtenida' }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El slug no tiene un formato válido', {
          VALIDATION_ERROR: { details: [{ campo: 'slug', mensaje: 'Formato inválido' }] },
        }),
        404: clinicaNoDisponible('La clínica no existe o está suspendida'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/{clinicaId}/servicios': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Listar los servicios activos de una clínica',
      description:
        'Catálogo para la pantalla de reserva: devuelve los servicios **activos** de la clínica ordenados por nombre, con ' +
        'solo los campos necesarios para reservar (`id`, `nombre`, `descripcion`, `nombreIcono`, `etiqueta`, `duracionMin`, `precio`). ' +
        'El `id` de cada servicio es el `servicioId` que se envía en `POST /citas`.\n\n' +
        'Si la clínica no existe **o está suspendida**, responde 404 `CLINICA_NO_ENCONTRADA`.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarServiciosPublicos',
      security: [],
      parameters: [refParametro('ClinicaIdPath')],
      responses: {
        200: respuestaExito(
          'Servicios activos de la clínica, ordenados por nombre',
          { type: 'array', items: ref('ServicioPublico') },
          {
            data: [aServicioPublico(SERVICIO_CONSULTA), aServicioPublico(SERVICIO_VACUNACION)],
            message: 'Servicios de la clínica',
          }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la clínica no es un UUID válido', {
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

  '/public/clinicas/{clinicaId}/logo': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Descargar el logo subido de una clínica',
      description:
        'Devuelve el **archivo de imagen** (no JSON) del logo subido por la clínica con `POST /clinicas/mia/logo`: `image/png`, ' +
        '`image/jpeg` o `image/webp`. La ruta exacta (con el parámetro `?v=`) llega en `logoArchivoUrl` de las respuestas de ' +
        'clínica; `v` solo sirve para invalidar la caché y el servidor lo ignora.\n\n' +
        '- Solo clínicas **activas**: una clínica inexistente, suspendida o sin logo subido responde 404 `LOGO_NO_ENCONTRADO` ' +
        '(el logo por URL externa, `logoUrl`, no se sirve desde aquí).\n' +
        '- `clinicaId` debe ser un UUID (si no, 400).\n' +
        '- Cabeceras de seguridad de la respuesta: `X-Content-Type-Options: nosniff`, ' +
        '`Content-Security-Policy: default-src \'none\'; sandbox`, ' +
        '`Content-Disposition: inline; filename="logo.<ext>"` y `Cross-Origin-Resource-Policy: cross-origin` (se puede incrustar desde ' +
        'otro origen). Caché: `public, max-age=31536000, immutable` (un año; la URL cambia en cada subida).\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'obtenerLogoClinica',
      security: [],
      parameters: [refParametro('ClinicaIdPath')],
      responses: {
        200: {
          description: 'Imagen del logo (el `Content-Type` es el real del archivo) con sus cabeceras de seguridad y de caché',
          headers: CABECERAS_LOGO,
          content: {
            'image/png': { schema: { type: 'string', format: 'binary' } },
            'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            'image/webp': { schema: { type: 'string', format: 'binary' } },
          },
        },
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la clínica no es un UUID válido', {
          VALIDATION_ERROR: { details: [{ campo: 'clinicaId', mensaje: 'Debe ser un identificador UUID válido' }] },
        }),
        404: respuestaError(404, ['LOGO_NO_ENCONTRADO'], 'La clínica no existe, está suspendida o no tiene un logo subido'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/clinicas/{clinicaId}/veterinarios': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Listar los veterinarios activos de una clínica',
      description:
        'Devuelve los veterinarios **activos** de la clínica, ordenados por nombre, con solo `id` y `nombre`. El `id` es el ' +
        '`veterinarioId` que se envía en `POST /citas`. No incluye al administrador ni a los usuarios desactivados. ' +
        '**No hay paginación**: se devuelven todos.\n\n' +
        'Si la clínica no existe **o está suspendida**, responde 404 `CLINICA_NO_ENCONTRADA`.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarVeterinariosPublicos',
      security: [],
      parameters: [refParametro('ClinicaIdPath')],
      responses: {
        200: respuestaExito(
          'Veterinarios activos de la clínica, ordenados por nombre',
          { type: 'array', items: ref('VeterinarioPublico') },
          { data: E.VETERINARIOS_PUBLICOS, message: 'Veterinarios de la clínica' }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la clínica no es un UUID válido', {
          VALIDATION_ERROR: { details: [{ campo: 'clinicaId', mensaje: 'Debe ser un identificador UUID válido' }] },
        }),
        404: clinicaNoDisponible('La clínica no existe o está suspendida'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
