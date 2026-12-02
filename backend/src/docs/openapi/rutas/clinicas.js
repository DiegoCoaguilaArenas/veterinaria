'use strict';

/**
 * Rutas autenticadas de clínicas (paths relativos a servers[0] = /api): mi clínica y su marca
 * (personal) y administración global (SUPER_ADMIN). Las rutas públicas de clínicas están en publico.js.
 * Código real: src/modules/clinicas/{clinica.routes,clinica.schema,clinica.service,clinica.controller}.js
 *
 * Orden de middlewares: authenticate -> authorize (rol) -> tenantScope (solo las del personal) ->
 * validate. Un rol no permitido recibe 403 antes de que se valide el cuerpo o la ruta. Las rutas del
 * personal NO llevan id: la clínica sale del token (no se puede tocar la de otro).
 */

const { ROLES } = require('../../../constants/roles');
const { ESTADO_CLINICA } = require('../../../constants/estados');
const { respuestaError } = require('../errores');
const {
  TIPO_JSON,
  ref,
  refParametro,
  refRespuesta,
  exito,
  respuestaExito,
  cuerpoJson,
  descripcionProtegida,
} = require('../utils');
const E = require('../ejemplos');
const { MAX_ETIQUETAS_ELEGIDAS } = require('../../../modules/clinicas/busqueda.rules');
const { MAX_BYTES_LOGO } = require('../../../middlewares/subirArchivo');
const { PLANTILLA_FICHA } = require('../../../constants/estados');

const { SUPER_ADMIN, ADMIN_CLINICA, VETERINARIO } = ROLES;
const ROLES_LECTURA_PROPIA = [ADMIN_CLINICA, VETERINARIO];
const ROLES_MARCA = [ADMIN_CLINICA];
const ROLES_GLOBAL = [SUPER_ADMIN];

// 403 de las rutas del personal (authorize + tenantScope).
const prohibidoPersonal = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación', {
    SIN_CLINICA: {
      summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)',
    },
  });

// 403 de las rutas del SUPER_ADMIN: el resto de roles recibe ROL_NO_PERMITIDO.
const soloSuperAdmin = () => respuestaError(403, ['ROL_NO_PERMITIDO'], 'Solo el SUPER_ADMIN puede usar esta operación');

const MENSAJE_NO_ENCONTRADA = 'La clínica no existe o no está disponible';

const noEncontrada = (descripcion, summary) =>
  respuestaError(404, ['CLINICA_NO_ENCONTRADA'], descripcion, {
    CLINICA_NO_ENCONTRADA: { message: MENSAJE_NO_ENCONTRADA, ...(summary ? { summary } : {}) },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

const paths = {
  '/clinicas/mia': {
    get: {
      tags: ['Clínicas'],
      summary: 'Obtener mi clínica',
      description: descripcionProtegida(
        ROLES_LECTURA_PROPIA,
        'Devuelve la **clínica del usuario** (completa: estado, coordenadas y fechas) y sus `especialidades` (claves del ' +
          'catálogo de `GET /public/etiquetas`). La clínica sale del token, no de la ' +
          'URL: no se puede consultar la de otra clínica. Es un superconjunto de la marca (nombre, logo y colores) que usa ' +
          'el frontend para personalizar la interfaz.\n\n' +
          'Si la clínica está suspendida, el personal recibe 403 `CLINICA_SUSPENDIDA`. El CLIENTE y el SUPER_ADMIN reciben ' +
          '403 `ROL_NO_PERMITIDO`. Nota: `mia` es un identificador reservado, no un slug.'
      ),
      operationId: 'obtenerMiClinica',
      'x-roles': ROLES_LECTURA_PROPIA,
      responses: {
        200: respuestaExito('La clínica del usuario, con sus especialidades', ref('ClinicaMia'), {
          data: E.aClinicaMia(E.CLINICA_PATITAS, E.ESPECIALIDADES_PATITAS),
          message: 'Clínica obtenida',
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibidoPersonal(),
        404: noEncontrada(
          'La clínica del token ya no existe (solo ante datos inconsistentes)',
          'La clínica del usuario no existe (solo ante datos inconsistentes)'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/clinicas/mia/marca': {
    put: {
      tags: ['Clínicas'],
      summary: 'Actualizar la marca de mi clínica',
      description: descripcionProtegida(
        ROLES_MARCA,
        '**PUT PARCIAL** (a diferencia de los PUT de servicios y mascotas): solo cambian los campos que se envían; lo omitido ' +
          'NO se modifica, y `null` borra `telefono` y `logoUrl`. Campos editables: `nombre`, `direccion`, `telefono`, ' +
          '`logoUrl`, `colorPrimario`, `colorSecundario` y `plantilla` (`CLASICA`, `EDITORIAL` o `MOSAICO`: el diseño de la ficha pública). ' +
          'El `slug` y las coordenadas **no** se pueden editar.\n\n' +
          '- Un cuerpo vacío (`{}`) responde 400 ("Indica al menos un campo a modificar").\n' +
          '- Los colores deben ser hexadecimales de 6 dígitos con `#` (`#12345G` y `123456` dan 400).\n' +
          '- `logoUrl` solo admite `http://` o `https://` (`javascript:` y similares dan 400). El logo por URL y el subido ' +
          '(`POST /clinicas/mia/logo`) son **excluyentes**: enviar un `logoUrl` no nulo borra el logo subido (clave y archivo); ' +
          '`logoUrl: null` solo quita la URL.\n' +
          `- \`plantilla\`: ${Object.values(PLANTILLA_FICHA).join(', ')}. Si se omite no cambia; otro valor da 400.\n` +
          '- La clínica sale del token: el cuerpo no admite `clinicaId` (ni ningún campo desconocido) y lo rechaza con 400. ' +
          'Un administrador nunca puede alterar la marca de otra clínica.\n\n' +
          'Responde con la clínica completa ya actualizada (con sus `especialidades`, que este PUT no modifica).'
      ),
      operationId: 'actualizarMarca',
      'x-roles': ROLES_MARCA,
      requestBody: cuerpoJson(ref('ClinicaMarca'), {
        colores: {
          summary: 'Cambiar solo los colores (lo demás no se toca)',
          value: { colorPrimario: '#7C3AED', colorSecundario: '#F59E0B' },
        },
        borrarLogo: {
          summary: 'Quitar la URL del logo (`null`; no toca el logo subido)',
          value: { logoUrl: null },
        },
        plantilla: {
          summary: 'Elegir el diseño de la ficha pública',
          value: { plantilla: 'EDITORIAL' },
        },
        completo: {
          summary: 'Todos los campos editables',
          value: {
            nombre: 'Veterinaria Patitas Felices',
            direccion: 'Av. Larco 1150, Miraflores, Lima',
            telefono: '+51 1 445 2300',
            logoUrl: 'https://cdn.vetsaas.test/logos/patitas-felices.png',
            colorPrimario: '#0F766E',
            colorSecundario: '#F59E0B',
            plantilla: 'CLASICA',
          },
        },
      }),
      responses: {
        200: respuestaExito(
          'Clínica con la marca actualizada',
          ref('ClinicaMia'),
          {
            data: E.aClinicaMia(
              { ...E.CLINICA_PATITAS, colorPrimario: '#7C3AED', updatedAt: '2026-11-18T10:00:00.000Z' },
              E.ESPECIALIDADES_PATITAS
            ),
            message: 'Marca actualizada',
          }
        ),
        400: datosInvalidos([
          { campo: 'colorPrimario', mensaje: 'Debe ser un color hexadecimal con formato #RRGGBB' },
          { campo: 'clinicaId', mensaje: 'Campos no permitidos: clinicaId' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibidoPersonal(),
        404: noEncontrada(
          'La clínica del token ya no existe (solo ante datos inconsistentes)',
          'La clínica del usuario no existe (solo ante datos inconsistentes)'
        ),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/clinicas/mia/logo': {
    post: {
      tags: ['Clínicas'],
      summary: 'Subir el logo de mi clínica',
      description: descripcionProtegida(
        ROLES_MARCA,
        'Sube (o **reemplaza**) el logo de la clínica como archivo `multipart/form-data` con UN solo campo, `logo`. ' +
          'La respuesta es la clínica completa (`ClinicaMia`) con `logoArchivoUrl` (ruta del binario público, ver ' +
          '`GET /public/clinicas/{clinicaId}/logo`) y `logoUrl` en `null`: el logo subido y el logo por URL son excluyentes.\n\n' +
          `- **Tamaño:** hasta ${MAX_BYTES_LOGO / 1024 / 1024} MiB (si lo supera, 413 \`ARCHIVO_DEMASIADO_GRANDE\`).\n` +
          '- **Tipo:** PNG, JPEG o WebP, validado por los **primeros bytes** del archivo (magic bytes). El nombre del archivo y el ' +
          '`Content-Type` que declare el cliente se IGNORAN: un SVG, un GIF, un archivo vacío o un texto renombrado `.png` dan 415 ' +
          '`TIPO_ARCHIVO_NO_PERMITIDO`.\n' +
          '- **Estructura:** exactamente un archivo en el campo `logo` y ningún campo de texto (400 `VALIDATION_ERROR` si hay más ' +
          'partes o el archivo viene en otro campo; 400 `ARCHIVO_REQUERIDO` si no hay archivo).\n' +
          '- **Reemplazo:** se guarda el archivo nuevo, se actualiza la clínica y solo entonces se borra el anterior (si ese borrado ' +
          'fallara, la subida no falla; solo queda un residuo).\n' +
          '- La clínica sale del token: nadie puede cambiar el logo de otra clínica. El multipart solo se procesa si el usuario ' +
          'ya está autorizado (el VETERINARIO y el CLIENTE reciben 403 sin que se lea el archivo).\n\n' +
          'Dónde se guarda el archivo (carpeta del servidor o base de datos) lo decide `STORAGE_DRIVER`; la API es la misma.'
      ),
      operationId: 'subirLogoClinica',
      'x-roles': ROLES_MARCA,
      requestBody: {
        required: true,
        description: 'Archivo de imagen en el campo `logo` (único campo admitido).',
        content: {
          'multipart/form-data': {
            schema: ref('ClinicaLogoSubida'),
            encoding: { logo: { contentType: 'image/png, image/jpeg, image/webp' } },
          },
        },
      },
      responses: {
        200: respuestaExito(
          'Clínica con el logo subido (`logoArchivoUrl` con valor y `logoUrl` en `null`)',
          ref('ClinicaMia'),
          {
            data: E.aClinicaMia(
              { ...E.CLINICA_PATITAS, logoArchivoUrl: E.LOGO_ARCHIVO_URL_PATITAS, updatedAt: '2026-11-18T10:00:00.000Z' },
              E.ESPECIALIDADES_PATITAS
            ),
            message: 'Logo actualizado',
          }
        ),
        400: respuestaError(
          400,
          ['ARCHIVO_REQUERIDO', 'VALIDATION_ERROR', 'JSON_INVALIDO'],
          'Sin archivo, multipart mal formado, campos de más o archivo en otro campo; o un cuerpo JSON roto (el cuerpo debería ser multipart)',
          {
            VALIDATION_ERROR: {
              summary: 'Más de una parte, un campo de texto o un archivo que no viene en el campo `logo`',
              details: [{ campo: 'foto', mensaje: 'El archivo debe enviarse en el campo "logo"' }],
            },
          }
        ),
        401: refRespuesta('Unauthorized'),
        403: prohibidoPersonal(),
        404: noEncontrada(
          'La clínica del token ya no existe (solo ante datos inconsistentes)',
          'La clínica del usuario no existe (solo ante datos inconsistentes)'
        ),
        413: respuestaError(
          413,
          ['ARCHIVO_DEMASIADO_GRANDE', 'PAYLOAD_DEMASIADO_GRANDE'],
          'El archivo pesa más de 1 MiB (o, si el cuerpo era JSON, más de 100 kb)'
        ),
        415: respuestaError(415, ['TIPO_ARCHIVO_NO_PERMITIDO'], 'El contenido no es un PNG, JPEG ni WebP'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Clínicas'],
      summary: 'Quitar el logo subido de mi clínica',
      description: descripcionProtegida(
        ROLES_MARCA,
        'Quita el logo **subido** de la clínica: borra la referencia (`logoArchivoUrl` pasa a `null`) y el archivo del ' +
          'almacenamiento. **Es idempotente**: si la clínica no tenía logo subido responde 200 igualmente con la clínica sin cambios ' +
          '(no hay 404 por "no tenía logo"). No toca `logoUrl` (el logo por URL externa; se quita con `PUT /clinicas/mia/marca` ' +
          'y `logoUrl: null`). La clínica sale del token.'
      ),
      operationId: 'eliminarLogoClinica',
      'x-roles': ROLES_MARCA,
      responses: {
        200: respuestaExito('Clínica sin logo subido (`logoArchivoUrl` en `null`)', ref('ClinicaMia'), {
          data: E.aClinicaMia({ ...E.CLINICA_PATITAS, updatedAt: '2026-11-18T10:05:00.000Z' }, E.ESPECIALIDADES_PATITAS),
          message: 'Logo eliminado',
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibidoPersonal(),
        404: noEncontrada(
          'La clínica del token ya no existe (solo ante datos inconsistentes)',
          'La clínica del usuario no existe (solo ante datos inconsistentes)'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/clinicas/mia/especialidades': {
    put: {
      tags: ['Clínicas'],
      summary: 'Definir las especialidades de mi clínica',
      description: descripcionProtegida(
        ROLES_MARCA,
        '**Reemplaza el conjunto completo** de especialidades de la clínica (a diferencia de `PUT /clinicas/mia/marca`, no es ' +
          'parcial): el cuerpo lista TODAS las que debe tener. Las que ya estaban y no se envían se quitan, las nuevas se ' +
          'añaden y las repetidas se mantienen; una lista vacía (`[]`) las quita todas. Todo ocurre en una sola transacción.\n\n' +
          `- \`etiquetas\`: de 0 a ${MAX_ETIQUETAS_ELEGIDAS} claves del catálogo (\`GET /public/etiquetas\`), sin repetir. Una clave ` +
          'desconocida, una repetida o más de 5 dan 400.\n' +
          '- La clínica sale del token: el cuerpo no admite `clinicaId` (ni ningún campo desconocido) y lo rechaza con 400. Un ' +
          'administrador nunca puede cambiar las especialidades de otra clínica. El VETERINARIO recibe 403 `ROL_NO_PERMITIDO`.\n\n' +
          'Responde con las claves resultantes, en el orden del catálogo. Las especialidades alimentan la búsqueda por ' +
          'necesidad (`GET /public/clinicas/buscar`) y se ven en `GET /clinicas/mia` y en la ficha pública.'
      ),
      operationId: 'actualizarEspecialidades',
      'x-roles': ROLES_MARCA,
      requestBody: cuerpoJson(ref('ClinicaEspecialidades'), {
        definir: {
          summary: 'Dermatología y cirugía (reemplaza lo anterior)',
          value: { etiquetas: E.ESPECIALIDADES_PATITAS },
        },
        quitarTodas: {
          summary: 'Quitar todas las especialidades',
          value: { etiquetas: [] },
        },
      }),
      responses: {
        200: respuestaExito(
          'Claves de las especialidades resultantes, en el orden del catálogo',
          { type: 'array', maxItems: MAX_ETIQUETAS_ELEGIDAS, items: ref('EtiquetaClave') },
          { data: E.ESPECIALIDADES_PATITAS, message: 'Especialidades actualizadas' }
        ),
        400: datosInvalidos([
          { campo: 'etiquetas.1', mensaje: 'Valor no permitido. Opciones válidas: VACUNACION, DERMATOLOGIA, ...' },
          { campo: 'etiquetas', mensaje: 'No puede haber etiquetas repetidas' },
          { campo: 'clinicaId', mensaje: 'Campos no permitidos: clinicaId' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibidoPersonal(),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/clinicas': {
    get: {
      tags: ['Clínicas'],
      summary: 'Listar todas las clínicas',
      description: descripcionProtegida(
        ROLES_GLOBAL,
        'Lista **todas** las clínicas de la plataforma (activas y suspendidas) ordenadas por nombre, con sus datos completos. ' +
          '**No hay paginación**: se devuelven todas y `meta.total` indica cuántas. Usa `?estado=ACTIVA` o `?estado=SUSPENDIDA` ' +
          'para filtrar.'
      ),
      operationId: 'listarClinicas',
      'x-roles': ROLES_GLOBAL,
      parameters: [refParametro('EstadoClinicaQuery')],
      responses: {
        200: respuestaExito(
          'Clínicas ordenadas por nombre, con el total en `meta`',
          { type: 'array', items: ref('Clinica') },
          { data: [E.CLINICA_WASI, E.CLINICA_PATITAS], message: 'Clínicas obtenidas', meta: { total: 2 } },
          { meta: ref('MetaTotal') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El parámetro `estado` no es `ACTIVA` ni `SUSPENDIDA`', {
          VALIDATION_ERROR: {
            details: [{ campo: 'estado', mensaje: `Valor no permitido. Opciones válidas: ${Object.values(ESTADO_CLINICA).join(', ')}` }],
          },
        }),
        401: refRespuesta('Unauthorized'),
        403: soloSuperAdmin(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    post: {
      tags: ['Clínicas'],
      summary: 'Dar de alta una clínica con su administrador',
      description: descripcionProtegida(
        ROLES_GLOBAL,
        'Crea una clínica **y su administrador inicial** (`ADMIN_CLINICA`) en una sola transacción: si falla el alta del ' +
          'administrador no queda una clínica huérfana. El cuerpo es plano (sin objetos anidados) y no admite campos desconocidos.\n\n' +
          '**Orden de las comprobaciones:**\n\n' +
          '1. Estructura del cuerpo (400).\n' +
          '2. `slug`: si se omite se genera a partir del `nombre` (sin tildes, minúsculas, guiones). Si el resultado no es un ' +
          'slug válido (3 a 80 caracteres, letras, números y guiones; p. ej. un nombre `!!!`), responde 400 `VALIDATION_ERROR` ' +
          'y hay que indicarlo a mano.\n' +
          '3. Slug reservado (`cercanas`, `buscar`, `etiquetas`, `mia`, `admin`, `api`, `public`, `docs`): 422 `SLUG_RESERVADO`.\n' +
          '4. Slug ya usado por otra clínica: 409 `SLUG_DUPLICADO`.\n' +
          '5. Correo del administrador ya registrado (sin distinguir mayúsculas): 409 `EMAIL_DUPLICADO`.\n\n' +
          'Las coordenadas son obligatorias y no se podrán editar después. Si se omiten los colores, se aplican los de la marca ' +
          'por defecto. El administrador creado ya puede iniciar sesión con `adminEmail` y `adminPassword`; la respuesta nunca ' +
          'incluye la contraseña. Para que la clínica deje de operar, usa `PATCH /clinicas/{id}/estado`.'
      ),
      operationId: 'crearClinica',
      'x-roles': ROLES_GLOBAL,
      requestBody: cuerpoJson(ref('ClinicaCrear'), {
        minimo: {
          summary: 'Slug generado desde el nombre y colores por defecto',
          value: {
            nombre: 'Clínica Veterinaria Misti',
            direccion: 'Av. Ejército 710, Yanahuara, Arequipa',
            telefono: '+51 54 255 880',
            latitud: -16.3989,
            longitud: -71.535,
            adminNombre: 'Lucero Cáceres',
            adminEmail: 'admin.misti@vetsaas.test',
            adminPassword: 'Demo1234',
            adminTelefono: '+51 954 321 876',
          },
        },
        completo: {
          summary: 'Con slug propio, logo y colores de marca',
          value: {
            nombre: 'Clínica Veterinaria Misti',
            slug: 'misti-arequipa',
            direccion: 'Av. Ejército 710, Yanahuara, Arequipa',
            telefono: '+51 54 255 880',
            latitud: -16.3989,
            longitud: -71.535,
            logoUrl: 'https://cdn.vetsaas.test/logos/misti.png',
            colorPrimario: '#7C3AED',
            colorSecundario: '#F59E0B',
            adminNombre: 'Lucero Cáceres',
            adminEmail: 'admin.misti@vetsaas.test',
            adminPassword: 'Demo1234',
            adminTelefono: '+51 954 321 876',
          },
        },
      }),
      responses: {
        201: respuestaExito(
          'Clínica creada junto con su administrador (sin contraseña)',
          ref('ClinicaCreada'),
          { data: { clinica: E.CLINICA_AREQUIPA, admin: E.USUARIO_ADMIN_AREQUIPA }, message: 'Clínica creada' },
          { summary: 'Resultado del alta mínima (slug generado, colores por defecto)' }
        ),
        400: datosInvalidos([
          { campo: 'adminPassword', mensaje: 'Debe tener al menos 8 caracteres' },
          { campo: 'latitud', mensaje: 'Debe ser menor o igual a 90' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: soloSuperAdmin(),
        409: respuestaError(409, ['SLUG_DUPLICADO', 'EMAIL_DUPLICADO'], 'El slug ya lo usa otra clínica o el correo del administrador ya está registrado', {
          EMAIL_DUPLICADO: { summary: 'Ya hay una cuenta registrada con el correo `adminEmail`' },
        }),
        413: refRespuesta('PayloadTooLarge'),
        422: respuestaError(422, ['SLUG_RESERVADO'], 'El slug es una palabra reservada del sistema'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/clinicas/{id}/estado': {
    patch: {
      tags: ['Clínicas'],
      summary: 'Suspender o reactivar una clínica',
      description: descripcionProtegida(
        ROLES_GLOBAL,
        'Cambia solo el `estado` de la clínica y devuelve la clínica completa. Es **idempotente**: repetir el estado actual ' +
          'responde 200 igualmente. El mensaje de la respuesta es "Clínica suspendida" o "Clínica reactivada".\n\n' +
          'Efectos de `SUSPENDIDA` (se aplican de inmediato, sin cerrar sesiones):\n\n' +
          '- Su personal (ADMIN_CLINICA y VETERINARIO) recibe 403 `CLINICA_SUSPENDIDA` en cualquier ruta autenticada.\n' +
          '- Desaparece del catálogo público: `GET /public/clinicas/{slug}`, sus veterinarios, sus servicios y `cercanas` ' +
          'responden 404 o no la incluyen.\n' +
          '- No admite reservas nuevas (422 `CLINICA_NO_DISPONIBLE`). Las citas ya creadas no se cancelan.\n\n' +
          '`ACTIVA` revierte todo lo anterior.'
      ),
      operationId: 'cambiarEstadoClinica',
      'x-roles': ROLES_GLOBAL,
      parameters: [refParametro('ClinicaId')],
      requestBody: cuerpoJson(ref('ClinicaEstado'), {
        suspender: { summary: 'Suspender', value: { estado: 'SUSPENDIDA' } },
        reactivar: { summary: 'Reactivar', value: { estado: 'ACTIVA' } },
      }),
      responses: {
        200: {
          description: 'Clínica con su nuevo estado',
          content: {
            [TIPO_JSON]: {
              schema: exito(ref('Clinica')),
              examples: {
                suspendida: {
                  summary: 'Tras suspenderla',
                  value: {
                    success: true,
                    data: { ...E.CLINICA_WASI, estado: ESTADO_CLINICA.SUSPENDIDA, updatedAt: '2026-11-18T10:00:00.000Z' },
                    message: 'Clínica suspendida',
                  },
                },
                reactivada: {
                  summary: 'Tras reactivarla',
                  value: { success: true, data: E.CLINICA_WASI, message: 'Clínica reactivada' },
                },
              },
            },
          },
        },
        400: datosInvalidos([{ campo: 'estado', mensaje: 'Valor no permitido. Opciones válidas: ACTIVA, SUSPENDIDA' }]),
        401: refRespuesta('Unauthorized'),
        403: soloSuperAdmin(),
        404: noEncontrada('La clínica no existe'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
