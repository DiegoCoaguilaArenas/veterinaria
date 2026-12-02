'use strict';

/**
 * Rutas de la adopción: mascotas, fotos y el catálogo público (paths relativos a servers[0] = /api).
 * Código real: src/modules/adopciones/{adopcion.routes,adopcion.schema,adopcion.rules,adopcion.service,adopcion.controller}.js
 *
 * Orden de middlewares real (personal): authenticate -> authorize (rol) -> tenantScope (clínica) -> validate [-> multipart].
 * Un rol no permitido recibe 403 antes de que se valide el cuerpo, la ruta o se procese el archivo. Las rutas públicas
 * (`/public/adopciones...`) no exigen token y solo ven mascotas abiertas de clínicas ACTIVAS.
 */

const { ROLES } = require('../../../constants/roles');
const { MAX_FOTOS_ADOPCION } = require('../../../constants/tienda');
const { MAX_BYTES_IMAGEN } = require('../../../middlewares/subirArchivo');
const { LIMITE_MAXIMO } = require('../../../utils/paginacion');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const E = require('../ejemplosAdopcion');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;
const PERSONAL = [ADMIN_CLINICA, VETERINARIO]; // el veterinario conoce la salud del animal: también publica

// 403 de las rutas con authorize + tenantScope (cada llamada devuelve un objeto nuevo).
const prohibido = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación', {
    SIN_CLINICA: { summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)' },
  });

const noEncontrada = () =>
  respuestaError(404, ['MASCOTA_ADOPCION_NO_ENCONTRADA'], 'La mascota no existe o pertenece a otra clínica (no se distingue)');

const idInvalido = (campo = 'id') =>
  respuestaError(400, ['VALIDATION_ERROR'], 'Un identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo, mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

// Cabeceras de la foto servida (las fija utils/enviarImagen.js).
const CABECERAS_FOTO = {
  'X-Content-Type-Options': { description: 'Impide que el navegador reinterprete el tipo del archivo.', schema: { type: 'string', enum: ['nosniff'] } },
  'Content-Security-Policy': { description: 'Aísla el archivo: nada se puede cargar ni ejecutar desde él.', schema: { type: 'string', example: "default-src 'none'; sandbox" } },
  'Content-Disposition': { description: 'Se muestra en el navegador (inline); el nombre usa la extensión real.', schema: { type: 'string', example: 'inline; filename="foto.png"' } },
  'Cache-Control': { description: 'Caché de un año: la URL (`?v=`) cambia cuando se sube otra foto.', schema: { type: 'string', example: 'public, max-age=31536000, immutable' } },
  'Cross-Origin-Resource-Policy': { description: 'Permite incrustar la foto desde otro origen (el sitio de la clínica).', schema: { type: 'string', enum: ['cross-origin'] } },
};

const parametroId = [refParametro('AdopcionId')];
const consultaPaginada = [refParametro('PaginaQuery'), refParametro('LimiteQuery')];

const paths = {
  '/adopciones': {
    get: {
      tags: ['Adopciones'],
      summary: 'Listar las mascotas en adopción de mi clínica',
      description: descripcionProtegida(
        PERSONAL,
        'Panel de la clínica del usuario, **paginado**, de la más reciente a la más antigua. A diferencia del listado público, incluye las ' +
          '`ADOPTADA` (se conservan) y trae las fotos, la portada y cuántas solicitudes pendientes tiene cada mascota. La clínica sale del token.\n\n' +
          `Filtra con \`estado\` y \`especie\`; \`pagina\` (desde 1) y \`limite\` (1 a ${LIMITE_MAXIMO}, 12 por defecto).`
      ),
      operationId: 'listarAdopciones',
      'x-roles': PERSONAL,
      parameters: [refParametro('AdopcionEstadoQuery'), refParametro('AdopcionEspecieQuery'), ...consultaPaginada],
      responses: {
        200: respuestaExito(
          'Página de mascotas en adopción de la clínica',
          { type: 'array', items: ref('MascotaAdopcion') },
          { data: [E.MASCOTA_PERSONAL], message: 'Mascotas en adopción obtenidas', meta: E.META },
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
      tags: ['Adopciones'],
      summary: 'Publicar una mascota en adopción',
      description: descripcionProtegida(
        PERSONAL,
        'Publica una mascota en la clínica del usuario (nace `DISPONIBLE`). La clínica sale SIEMPRE del token: el cuerpo no admite `clinicaId`, `estado` ni ' +
          '`adoptadaEn` (ni ningún otro campo desconocido) y lo rechaza con 400.\n\n' +
          '- `especie`: `PERRO`, `GATO`, `CONEJO`, `AVE` u `OTRO`. `edadMeses`: de 0 a 360 (aproximada).\n' +
          '- `descripcion`: de 10 a 2000 caracteres. `estadoSalud` y `caracter`: opcionales (hasta 500). `vacunado` y `esterilizado`: `false` si se omiten.\n' +
          `- Las fotos (hasta ${MAX_FOTOS_ADOPCION}) se suben después con \`POST /adopciones/{id}/fotos\`.`
      ),
      operationId: 'crearAdopcion',
      'x-roles': PERSONAL,
      requestBody: cuerpoJson(ref('AdopcionCrear'), {
        completo: {
          summary: 'Con todos los datos',
          value: {
            nombre: 'Luna',
            especie: 'PERRO',
            raza: 'Mestiza',
            sexo: 'HEMBRA',
            edadMeses: 18,
            tamano: 'MEDIANO',
            descripcion: 'Luna fue rescatada de la calle y hoy es una perra cariñosa y atenta. Busca una familia con patio o paseos diarios.',
            estadoSalud: 'Sana, con vacunas al día y desparasitada.',
            vacunado: true,
            esterilizado: true,
            caracter: 'Cariñosa, juguetona y tranquila en casa.',
          },
        },
        minimo: {
          summary: 'Solo lo obligatorio',
          value: { nombre: 'Michi', especie: 'GATO', sexo: 'MACHO', edadMeses: 4, tamano: 'PEQUENO', descripcion: 'Gatito curioso encontrado en un jardín.' },
        },
      }),
      responses: {
        201: respuestaExito('Mascota publicada (`DISPONIBLE`, sin fotos)', ref('MascotaAdopcion'), {
          data: { ...E.MASCOTA_PERSONAL, fotos: [], portadaUrl: null, solicitudesPendientes: 0 },
          message: 'Mascota publicada en adopción',
        }),
        400: datosInvalidos([
          { campo: 'edadMeses', mensaje: 'Debe ser menor o igual a 360' },
          { campo: 'estado', mensaje: 'Campos no permitidos: estado' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/adopciones/{id}': {
    get: {
      tags: ['Adopciones'],
      summary: 'Obtener una mascota en adopción de mi clínica',
      description: descripcionProtegida(
        PERSONAL,
        'Ficha completa con sus fotos y las solicitudes pendientes, en cualquier estado (también `ADOPTADA`). Una mascota de otra clínica responde **404**.'
      ),
      operationId: 'obtenerAdopcion',
      'x-roles': PERSONAL,
      parameters: parametroId,
      responses: {
        200: respuestaExito('Mascota en adopción', ref('MascotaAdopcion'), { data: E.MASCOTA_PERSONAL, message: 'Mascota en adopción obtenida' }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrada(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    patch: {
      tags: ['Adopciones'],
      summary: 'Modificar una mascota en adopción (cambio parcial)',
      description: descripcionProtegida(
        PERSONAL,
        'Cambia **solo los campos enviados** (al menos uno). Una mascota de otra clínica responde 404.\n\n' +
          '- `estado` solo alterna `DISPONIBLE` ↔ `EN_PROCESO` (p. ej. «hay una visita agendada»); `ADOPTADA` no se fija a mano y se rechaza con 400. ' +
          'Una mascota ya `ADOPTADA` no cambia de estado (409 `MASCOTA_NO_DISPONIBLE`), pero sus demás datos sí se pueden corregir.\n' +
          '- `raza`, `estadoSalud` y `caracter` en `null` (o vacíos) se borran.'
      ),
      operationId: 'actualizarAdopcion',
      'x-roles': PERSONAL,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('AdopcionActualizar'), {
        enProceso: { summary: 'Marcarla «en proceso» (hay una visita)', value: { estado: 'EN_PROCESO' } },
        salud: { summary: 'Actualizar la salud y las vacunas', value: { estadoSalud: 'Control veterinario al día', vacunado: true } },
      }),
      responses: {
        200: respuestaExito('Mascota actualizada', ref('MascotaAdopcion'), {
          data: { ...E.MASCOTA_PERSONAL, estado: 'EN_PROCESO' },
          message: 'Mascota en adopción actualizada',
        }),
        400: datosInvalidos([{ campo: '(raíz)', mensaje: 'Envía al menos un campo para modificar' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrada(),
        409: respuestaError(409, ['MASCOTA_NO_DISPONIBLE'], 'La mascota ya fue adoptada: su estado ya no se puede cambiar'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Adopciones'],
      summary: 'Eliminar una mascota en adopción',
      description: descripcionProtegida(
        PERSONAL,
        'Borra la mascota **solo si no tiene solicitudes** (de ningún estado): el historial se conserva, así que una mascota con solicitudes (por ejemplo, ' +
          'una `ADOPTADA`) responde 409 `MASCOTA_CON_SOLICITUDES` y se queda en el panel. Borra también sus fotos (filas y archivos; si el borrado de un ' +
          'archivo fallara, la operación no falla). Una mascota de otra clínica responde 404.'
      ),
      operationId: 'eliminarAdopcion',
      'x-roles': PERSONAL,
      parameters: parametroId,
      responses: {
        204: { description: 'Mascota eliminada (sin cuerpo)' },
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrada(),
        409: respuestaError(409, ['MASCOTA_CON_SOLICITUDES'], 'La mascota tiene solicitudes de adopción y se conserva'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/adopciones/{id}/fotos': {
    post: {
      tags: ['Adopciones'],
      summary: 'Subir una foto de la mascota',
      description: descripcionProtegida(
        PERSONAL,
        'Agrega UNA foto como `multipart/form-data` con un solo campo, `foto` (se suben de una en una). Responde con la mascota completa y su galería. ' +
          'La primera foto que se sube es la **portada**; las siguientes van al final.\n\n' +
          `- **Tope:** ${MAX_FOTOS_ADOPCION} fotos por mascota (409 \`LIMITE_FOTOS\`, comprobado bajo candado: dos subidas simultáneas no lo superan).\n` +
          `- **Tamaño:** hasta ${MAX_BYTES_IMAGEN / 1024 / 1024} MiB (413 \`ARCHIVO_DEMASIADO_GRANDE\`).\n` +
          '- **Tipo:** PNG, JPEG o WebP, validado por los **primeros bytes**; el nombre y el `Content-Type` declarados se IGNORAN (SVG, GIF o un texto ' +
          'renombrado dan 415 `TIPO_ARCHIVO_NO_PERMITIDO`).\n' +
          '- **Estructura:** exactamente un archivo en el campo `foto` y ningún campo de texto (400 `VALIDATION_ERROR` si hay más partes o el archivo viene ' +
          'en otro campo; 400 `ARCHIVO_REQUERIDO` si no hay archivo). El multipart solo se procesa si el usuario ya está autorizado.\n' +
          '- Si no se puede registrar la foto (tope, mascota ajena...), el archivo subido se elimina: no quedan archivos huérfanos.'
      ),
      operationId: 'subirFotoAdopcion',
      'x-roles': PERSONAL,
      parameters: parametroId,
      requestBody: {
        required: true,
        description: 'Archivo de imagen en el campo `foto` (único campo admitido).',
        content: {
          'multipart/form-data': {
            schema: ref('AdopcionFotoSubida'),
            encoding: { foto: { contentType: 'image/png, image/jpeg, image/webp' } },
          },
        },
      },
      responses: {
        200: respuestaExito('Mascota con la foto agregada', ref('MascotaAdopcion'), { data: E.MASCOTA_PERSONAL, message: 'Foto agregada' }),
        400: respuestaError(
          400,
          ['ARCHIVO_REQUERIDO', 'VALIDATION_ERROR', 'JSON_INVALIDO'],
          'Sin archivo, multipart mal formado, campos de más o archivo en otro campo; id inválido; o un cuerpo JSON roto',
          {
            VALIDATION_ERROR: {
              summary: 'Más de una parte, un campo de texto, un archivo que no viene en el campo `foto` o un id que no es UUID',
              details: [{ campo: 'imagen', mensaje: 'El archivo debe enviarse en el campo "foto"' }],
            },
          }
        ),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrada(),
        409: respuestaError(409, ['LIMITE_FOTOS'], `La mascota ya tiene ${MAX_FOTOS_ADOPCION} fotos`),
        413: respuestaError(413, ['ARCHIVO_DEMASIADO_GRANDE', 'PAYLOAD_DEMASIADO_GRANDE'], 'El archivo supera 1 MiB, o el cuerpo JSON supera el límite'),
        415: respuestaError(415, ['TIPO_ARCHIVO_NO_PERMITIDO'], 'El archivo no es un PNG, JPEG ni WebP (se comprueba por sus bytes)'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/adopciones/{id}/fotos/orden': {
    put: {
      tags: ['Adopciones'],
      summary: 'Reordenar las fotos de la mascota (y elegir la portada)',
      description: descripcionProtegida(
        PERSONAL,
        'Fija el orden de la galería con la **lista completa** de ids de foto (sin repetir): el primero pasa a ser la portada. Es la forma de «elegir portada». ' +
          'Si la lista no es exactamente el conjunto actual de fotos (otra pestaña subió o borró alguna), responde 400 con el campo `fotoIds` y no cambia nada. ' +
          'Una mascota de otra clínica responde 404.'
      ),
      operationId: 'ordenarFotosAdopcion',
      'x-roles': PERSONAL,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('AdopcionOrdenFotos'), {
        portada: { summary: 'Elegir la segunda foto como portada', value: { fotoIds: [E.ID_FOTO_2, E.ID_FOTO_1] } },
      }),
      responses: {
        200: respuestaExito('Mascota con la galería reordenada', ref('MascotaAdopcion'), {
          data: { ...E.MASCOTA_PERSONAL, fotos: [{ ...E.FOTOS[1], orden: 0 }, { ...E.FOTOS[0], orden: 1 }], portadaUrl: E.FOTOS[1].url },
          message: 'Orden de las fotos actualizado',
        }),
        400: datosInvalidos([{ campo: 'fotoIds', mensaje: 'Debe contener exactamente las fotos actuales de la mascota, sin repetir' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrada(),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/adopciones/{id}/fotos/{fotoId}': {
    delete: {
      tags: ['Adopciones'],
      summary: 'Eliminar una foto de la mascota',
      description: descripcionProtegida(
        PERSONAL,
        'Borra la foto (fila y archivo; si el borrado del archivo fallara, la operación no falla) y **renumera** las demás: la siguiente pasa a ser la portada si ' +
          'se borró la primera. Responde con la mascota y su galería. Una foto que no es de esa mascota responde 404 `FOTO_NO_ENCONTRADA`.'
      ),
      operationId: 'eliminarFotoAdopcion',
      'x-roles': PERSONAL,
      parameters: [refParametro('AdopcionId'), refParametro('AdopcionFotoId')],
      responses: {
        200: respuestaExito('Mascota sin esa foto', ref('MascotaAdopcion'), {
          data: { ...E.MASCOTA_PERSONAL, fotos: [{ ...E.FOTOS[1], orden: 0 }], portadaUrl: E.FOTOS[1].url },
          message: 'Foto eliminada',
        }),
        400: idInvalido('fotoId'),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: respuestaError(404, ['MASCOTA_ADOPCION_NO_ENCONTRADA', 'FOTO_NO_ENCONTRADA'], 'La mascota (de otra clínica) o la foto no existen'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/adopciones': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Listar las mascotas en adopción',
      description:
        'Mascotas `DISPONIBLE` y `EN_PROCESO` de clínicas **activas**, paginadas. Una `ADOPTADA` deja de aparecer. Solo trae la ficha corta, la portada y la ' +
        'clínica: **nunca datos de clientes ni de solicitudes**.\n\n' +
        '- Filtros: `especie`, `tamano`, `sexo` y `clinicaId` (se combinan).\n' +
        '- Orden: de la más reciente a la más antigua. Con `lat` y `lng` (van juntos; una sin la otra da 400) se ordena **por cercanía** a la clínica y cada ' +
        'mascota trae `distanciaKm`.\n' +
        `- \`pagina\` (desde 1) y \`limite\` (1 a ${LIMITE_MAXIMO}, 12 por defecto); \`meta\` trae el total y el número de páginas.\n\n` +
        '**Acceso:** público (no requiere token).',
      operationId: 'listarAdopcionesPublicas',
      security: [],
      parameters: [
        refParametro('AdopcionEspecieQuery'),
        refParametro('AdopcionTamanoQuery'),
        refParametro('AdopcionSexoQuery'),
        refParametro('AdopcionClinicaQuery'),
        refParametro('LatOpcionalQuery'),
        refParametro('LngOpcionalQuery'),
        ...consultaPaginada,
      ],
      responses: {
        200: respuestaExito(
          'Página de mascotas en adopción',
          { type: 'array', items: ref('TarjetaAdopcion') },
          { data: [E.TARJETA], message: 'Mascotas en adopción', meta: E.META },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro de la query no es válido (p. ej. `lat` sin `lng`)', {
          VALIDATION_ERROR: { details: [{ campo: 'lng', mensaje: 'Es obligatorio si se indica lat' }] },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/adopciones/{id}': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Ver una mascota en adopción',
      description:
        'Ficha completa de una mascota abierta, con su galería ordenada y los datos de la clínica (teléfono incluido). Responde 404 si la mascota no existe, ' +
        'ya está `ADOPTADA` o su clínica está suspendida. No incluye datos de clientes ni de solicitudes.\n\n**Acceso:** público (no requiere token).',
      operationId: 'obtenerAdopcionPublica',
      security: [],
      parameters: parametroId,
      responses: {
        200: respuestaExito('Detalle de la mascota en adopción', ref('DetalleAdopcion'), { data: E.DETALLE, message: 'Mascota en adopción obtenida' }),
        400: idInvalido(),
        404: respuestaError(404, ['MASCOTA_ADOPCION_NO_ENCONTRADA'], 'La mascota no existe, ya fue adoptada o su clínica está suspendida', {
          MASCOTA_ADOPCION_NO_ENCONTRADA: { message: 'La mascota no existe o ya no está en adopción' },
        }),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/public/adopciones/{id}/fotos/{fotoId}': {
    get: {
      tags: ['Catálogo público'],
      summary: 'Descargar una foto de una mascota',
      description:
        'Devuelve el **archivo de imagen** (no JSON): `image/png`, `image/jpeg` o `image/webp`. La ruta exacta (con `?v=`) llega en las `fotos` y en `portadaUrl`; ' +
        '`v` solo invalida la caché.\n\n' +
        '- Se sirve en cualquier estado de la mascota (el panel también muestra las adoptadas), pero solo si su clínica está **activa**.\n' +
        '- 404 `FOTO_NO_ENCONTRADA` si la clínica está suspendida, la foto no es de esa mascota o el archivo ya no existe.\n' +
        '- Cabeceras de seguridad: `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src \'none\'; sandbox`, ' +
        '`Content-Disposition: inline; filename="foto.<ext>"`, `Cross-Origin-Resource-Policy: cross-origin`. Caché de un año (`immutable`).\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'obtenerFotoAdopcion',
      security: [],
      parameters: [refParametro('AdopcionId'), refParametro('AdopcionFotoId')],
      responses: {
        200: {
          description: 'Foto (el `Content-Type` es el real del archivo) con sus cabeceras de seguridad y de caché',
          headers: CABECERAS_FOTO,
          content: {
            'image/png': { schema: { type: 'string', format: 'binary' } },
            'image/jpeg': { schema: { type: 'string', format: 'binary' } },
            'image/webp': { schema: { type: 'string', format: 'binary' } },
          },
        },
        400: idInvalido('fotoId'),
        404: respuestaError(404, ['FOTO_NO_ENCONTRADA'], 'La clínica está suspendida, la foto no es de esa mascota o el archivo ya no existe'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
