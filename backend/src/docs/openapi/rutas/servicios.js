'use strict';

/**
 * Rutas de servicios (paths relativos a servers[0] = /api).
 * Código real: src/modules/servicios/{servicio.routes,servicio.schema,servicio.service,servicio.controller}.js
 *
 * Orden de middlewares real: authenticate -> authorize (rol) -> tenantScope (clínica) -> validate.
 * Por eso un rol no permitido recibe 403 antes de que se valide el cuerpo o la ruta.
 */

const { ROLES } = require('../../../constants/roles');
const { ICONOS } = require('../../../constants/iconos');
const { respuestaError } = require('../errores');
const {
  ref,
  refParametro,
  refRespuesta,
  exito,
  respuestaExito,
  cuerpoJson,
  descripcionProtegida,
} = require('../utils');
const E = require('../ejemplos');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;
const TODOS_LOS_ROLES = Object.values(ROLES);
const ROLES_LECTURA = [ADMIN_CLINICA, VETERINARIO];
const ROLES_ESCRITURA = [ADMIN_CLINICA];

// 403 de las rutas con authorize + tenantScope (cada llamada devuelve un objeto nuevo).
const prohibido = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación', {
    SIN_CLINICA: {
      summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)',
    },
  });

const noEncontrado = () =>
  respuestaError(404, ['SERVICIO_NO_ENCONTRADO'], 'El servicio no existe o pertenece a otra clínica (no se distingue)');

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

const parametroId = [refParametro('ServicioId')];

const paths = {
  '/servicios/iconos': {
    get: {
      tags: ['Servicios'],
      summary: 'Listar los iconos disponibles para servicios',
      description: descripcionProtegida(
        TODOS_LOS_ROLES,
        'Lista blanca de nombres de icono (nombres de `lucide-react`) que se pueden asignar a un servicio en `nombreIcono`. ' +
          'No consulta la base de datos y no exige pertenecer a una clínica: basta con haber iniciado sesión.'
      ),
      operationId: 'listarIconos',
      'x-roles': TODOS_LOS_ROLES,
      responses: {
        200: respuestaExito(
          'Nombres de icono permitidos',
          { type: 'array', items: ref('NombreIcono') },
          { data: [...ICONOS], message: 'Iconos disponibles' }
        ),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(403, ['CLINICA_SUSPENDIDA'], 'La clínica del usuario está suspendida'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/servicios': {
    get: {
      tags: ['Servicios'],
      summary: 'Listar los servicios de mi clínica',
      description: descripcionProtegida(
        ROLES_LECTURA,
        'Devuelve los servicios de la clínica del usuario ordenados por nombre. La clínica sale del token: no se puede ' +
          'consultar el catálogo de otra clínica. Usa `?activo=true` o `?activo=false` para filtrar por estado.'
      ),
      operationId: 'listarServicios',
      'x-roles': ROLES_LECTURA,
      parameters: [refParametro('ActivoQuery')],
      responses: {
        200: respuestaExito(
          'Servicios de la clínica, ordenados por nombre',
          { type: 'array', items: ref('Servicio') },
          { data: [E.SERVICIO_CONSULTA, E.SERVICIO_VACUNACION], message: 'Servicios obtenidos' }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'El parámetro `activo` no es `true` ni `false`', {
          VALIDATION_ERROR: {
            details: [{ campo: 'activo', mensaje: 'Valor no permitido. Opciones válidas: true, false' }],
          },
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    post: {
      tags: ['Servicios'],
      summary: 'Crear un servicio',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Crea un servicio en la clínica del usuario. La clínica sale SIEMPRE del token: el cuerpo no admite `clinicaId` ' +
          '(ni ningún otro campo desconocido) y lo rechaza con 400.\n\n' +
          '- `nombre` es único dentro de la clínica **sin distinguir mayúsculas** (si no, 409 `SERVICIO_DUPLICADO`).\n' +
          '- `duracionMin`: entero de 5 a 480, múltiplo de 5 (30 si se omite).\n' +
          '- `precio`: ≥ 0 con hasta 2 decimales; `null` u omitido significa sin precio.\n' +
          '- `descripcion`: opcional; vacía o `null` se guarda como `null`.\n' +
          '- `nombreIcono`: uno de los valores de `GET /servicios/iconos`.\n' +
          '- `etiqueta`: opcional, una clave de `GET /public/etiquetas` (p. ej. `VACUNACION`); es lo que permite que el servicio ' +
          'aparezca en la búsqueda de clínicas por necesidad. `null` u omitida: sin etiqueta. Una clave desconocida da 400.'
      ),
      operationId: 'crearServicio',
      'x-roles': ROLES_ESCRITURA,
      requestBody: cuerpoJson(ref('ServicioCrear'), {
        completo: {
          summary: 'Con todos los campos',
          value: {
            nombre: 'Control de peso',
            descripcion: 'Pesaje y asesoría nutricional',
            nombreIcono: 'Activity',
            etiqueta: 'NUTRICION',
            duracionMin: 20,
            precio: 35,
            activo: true,
          },
        },
        minimo: {
          summary: 'Solo los campos obligatorios (30 min, sin precio, activo)',
          value: { nombre: 'Desparasitación', nombreIcono: 'Pill' },
        },
      }),
      responses: {
        201: respuestaExito('Servicio creado', ref('Servicio'), { data: E.SERVICIO_NUEVO, message: 'Servicio creado' }),
        400: datosInvalidos([
          { campo: 'nombre', mensaje: 'Debe tener al menos 2 caracteres' },
          { campo: 'clinicaId', mensaje: 'Campos no permitidos: clinicaId' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        409: respuestaError(409, ['SERVICIO_DUPLICADO'], 'Ya existe un servicio con ese nombre en la clínica'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/servicios/{id}': {
    get: {
      tags: ['Servicios'],
      summary: 'Obtener un servicio de mi clínica',
      description: descripcionProtegida(
        ROLES_LECTURA,
        'Devuelve un servicio de la clínica del usuario. Si el servicio existe pero es de **otra clínica**, la respuesta ' +
          'es 404 igual que si no existiera.'
      ),
      operationId: 'obtenerServicio',
      'x-roles': ROLES_LECTURA,
      parameters: parametroId,
      responses: {
        200: respuestaExito('El servicio', ref('Servicio'), { data: E.SERVICIO_CONSULTA, message: 'Servicio obtenido' }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    put: {
      tags: ['Servicios'],
      summary: 'Reemplazar un servicio',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        '**Reemplazo completo (PUT):** el cuerpo describe el servicio entero. Los campos opcionales que no se envíen ' +
          'quedan en `null` (`descripcion`, `precio`, `etiqueta`) y `duracionMin` vuelve a 30; no son "dejar como estaba". ' +
          'Para activar o desactivar usa `PATCH /servicios/{id}/estado`: enviar `activo` aquí da 400.\n\n' +
          'Cambiar `duracionMin` no altera las citas ya creadas (su `fechaFin` queda congelada). El nombre sigue ' +
          'siendo único en la clínica sin distinguir mayúsculas (el propio servicio no cuenta como duplicado).'
      ),
      operationId: 'actualizarServicio',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('ServicioActualizar'), {
        completo: {
          summary: 'Subir el precio de la consulta general',
          value: {
            nombre: 'Consulta general',
            descripcion: 'Revisión clínica completa de tu mascota',
            nombreIcono: 'Stethoscope',
            etiqueta: 'CONSULTA_GENERAL',
            duracionMin: 30,
            precio: 65,
          },
        },
        minimo: {
          summary: 'Solo obligatorios: `descripcion`, `precio` y `etiqueta` pasan a null y `duracionMin` a 30',
          value: { nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
        },
      }),
      responses: {
        200: respuestaExito(
          'Servicio actualizado',
          ref('Servicio'),
          { data: { ...E.SERVICIO_CONSULTA, precio: 65, updatedAt: '2026-11-18T10:00:00.000Z' }, message: 'Servicio actualizado' }
        ),
        400: datosInvalidos([
          { campo: 'duracionMin', mensaje: 'Debe ser múltiplo de 5' },
          { campo: 'activo', mensaje: 'Campos no permitidos: activo' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        409: respuestaError(409, ['SERVICIO_DUPLICADO'], 'Otro servicio de la clínica ya tiene ese nombre'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    delete: {
      tags: ['Servicios'],
      summary: 'Eliminar un servicio',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Borrado **físico**, permitido solo si el servicio nunca se usó en una cita. Si tiene citas asociadas (de cualquier ' +
          'estado) responde 409 `SERVICIO_CON_CITAS`: en ese caso desactívalo con `PATCH /servicios/{id}/estado`. ' +
          'Responde 204 sin cuerpo.'
      ),
      operationId: 'eliminarServicio',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroId,
      responses: {
        204: { description: 'Servicio eliminado (sin cuerpo).' },
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        409: respuestaError(409, ['SERVICIO_CON_CITAS'], 'El servicio ya se usó en alguna cita y no puede eliminarse'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/servicios/{id}/estado': {
    patch: {
      tags: ['Servicios'],
      summary: 'Activar o desactivar un servicio',
      description: descripcionProtegida(
        ROLES_ESCRITURA,
        'Cambia solo el campo `activo`. **Desactivar no cancela las citas existentes**: únicamente impide reservas nuevas ' +
          '(422 `SERVICIO_INACTIVO` al crear la cita) y lo oculta del catálogo público. El mensaje de la respuesta es ' +
          '"Servicio activado" o "Servicio desactivado".'
      ),
      operationId: 'cambiarEstadoServicio',
      'x-roles': ROLES_ESCRITURA,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('ServicioEstado'), {
        desactivar: { summary: 'Desactivar', value: { activo: false } },
        activar: { summary: 'Activar', value: { activo: true } },
      }),
      responses: {
        200: {
          description: 'Servicio actualizado',
          content: {
            'application/json': {
              schema: exito(ref('Servicio')),
              examples: {
                desactivado: {
                  summary: 'Tras desactivarlo',
                  value: {
                    success: true,
                    data: { ...E.SERVICIO_CONSULTA, activo: false, updatedAt: '2026-11-18T10:00:00.000Z' },
                    message: 'Servicio desactivado',
                  },
                },
                activado: {
                  summary: 'Tras activarlo',
                  value: { success: true, data: E.SERVICIO_CONSULTA, message: 'Servicio activado' },
                },
              },
            },
          },
        },
        400: datosInvalidos([{ campo: 'activo', mensaje: 'Tipo de dato inválido (se esperaba booleano)' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
