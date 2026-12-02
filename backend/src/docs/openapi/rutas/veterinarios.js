'use strict';

/**
 * Rutas de veterinarios del equipo de la clínica (paths relativos a servers[0] = /api).
 * Código real: src/modules/veterinarios/{veterinario.routes,veterinario.schema,veterinario.service,veterinario.controller}.js
 *
 * Solo el ADMIN_CLINICA gestiona a los veterinarios de SU clínica. Orden de middlewares real:
 * authenticate -> authorize (rol) -> tenantScope (clínica) -> validate. Por eso un rol no permitido recibe
 * 403 antes de que se valide el cuerpo o la ruta, y el SUPER_ADMIN y el CLIENTE (sin clínica) también 403.
 * La clínica sale SIEMPRE del token y el rol siempre es `VETERINARIO`: no se pueden indicar en el cuerpo.
 */

const { ROLES } = require('../../../constants/roles');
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

const ROLES_EQUIPO = [ROLES.ADMIN_CLINICA];

// 403 de las rutas con authorize + tenantScope (cada llamada devuelve un objeto nuevo).
const prohibido = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'], 'Sin permiso: solo el ADMIN_CLINICA gestiona el equipo', {
    SIN_CLINICA: {
      summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)',
    },
  });

const noEncontrado = () =>
  respuestaError(
    404,
    ['VETERINARIO_NO_ENCONTRADO'],
    'El veterinario no existe, es de otra clínica o el usuario no es un veterinario (no se distingue)'
  );

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

const emailDuplicado = (descripcion) => respuestaError(409, ['EMAIL_DUPLICADO'], descripcion);

const DETALLES_DATOS_INVALIDOS = [
  { campo: 'password', mensaje: 'Debe tener al menos 8 caracteres' },
  { campo: 'rol', mensaje: 'Campos no permitidos: rol' },
];

const parametroId = [refParametro('VeterinarioIdPath')];

const paths = {
  '/veterinarios': {
    get: {
      tags: ['Veterinarios'],
      summary: 'Listar los veterinarios de mi clínica',
      description: descripcionProtegida(
        ROLES_EQUIPO,
        'Devuelve **todos** los veterinarios de la clínica del administrador, **activos e inactivos**, ordenados por nombre. ' +
          'La clínica sale del token: no se puede consultar el equipo de otra clínica. **No hay paginación**: `meta.total` ' +
          'indica cuántos se devuelven. Cada elemento trae `activo` (los veterinarios dados de baja no pueden iniciar sesión ' +
          'ni aparecen en el catálogo público).\n\n' +
          'Es la forma de obtener el `veterinarioId` que piden `POST /citas` y los filtros de `GET /citas` sin depender del ' +
          'catálogo público (que solo muestra a los activos).'
      ),
      operationId: 'listarVeterinarios',
      'x-roles': ROLES_EQUIPO,
      responses: {
        200: respuestaExito(
          'Veterinarios de la clínica (activos e inactivos), ordenados por nombre, con `meta.total`',
          { type: 'array', items: ref('Veterinario') },
          { data: [E.VETERINARIO_CARLOS, E.VETERINARIO_LUCIA], message: 'Veterinarios obtenidos', meta: { total: 2 } },
          { meta: ref('MetaTotal') }
        ),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    post: {
      tags: ['Veterinarios'],
      summary: 'Dar de alta un veterinario',
      description: descripcionProtegida(
        ROLES_EQUIPO,
        'Crea un veterinario **activo** en la clínica del administrador. El `rol` es siempre `VETERINARIO` y la `clinicaId` ' +
          'sale SIEMPRE del token: el cuerpo no admite `rol`, `clinicaId` ni ningún otro campo desconocido y los rechaza con 400.\n\n' +
          '- `nombre`: 2 a 100 caracteres.\n' +
          '- `email`: se recorta y se pasa a minúsculas; es **único en toda la plataforma** (409 `EMAIL_DUPLICADO` si ya existe).\n' +
          '- `password`: contraseña **inicial** elegida por el administrador (8 a 72 caracteres). Nunca se devuelve. ' +
          'El veterinario puede cambiarla después con `PATCH /auth/password`.\n' +
          '- `telefono`: opcional (6 a 30 caracteres).\n\n' +
          'El nuevo veterinario puede iniciar sesión de inmediato y aparece en el catálogo público de su clínica.'
      ),
      operationId: 'crearVeterinario',
      'x-roles': ROLES_EQUIPO,
      requestBody: cuerpoJson(ref('VeterinarioCrear'), {
        completo: {
          summary: 'Con todos los campos',
          value: {
            nombre: 'Dr. Andrés Paredes',
            email: 'vet3.patitas@vetsaas.test',
            password: 'Vet3Patitas2026',
            telefono: '+51 987 654 321',
          },
        },
        minimo: {
          summary: 'Solo los campos obligatorios (sin teléfono)',
          value: { nombre: 'Dra. Valeria Rojas', email: 'valeria.rojas@vetsaas.test', password: 'Valeria2026' },
        },
      }),
      responses: {
        201: respuestaExito('Veterinario creado (nunca incluye la contraseña)', ref('Veterinario'), {
          data: E.VETERINARIO_NUEVO,
          message: 'Veterinario creado',
        }),
        400: datosInvalidos(DETALLES_DATOS_INVALIDOS),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        409: emailDuplicado('Ya existe una cuenta con ese correo (en cualquier clínica o rol)'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/veterinarios/{id}': {
    get: {
      tags: ['Veterinarios'],
      summary: 'Obtener un veterinario',
      description: descripcionProtegida(
        ROLES_EQUIPO,
        'Devuelve un veterinario de la clínica del administrador, esté activo o no. Si el `id` no existe, es de **otra clínica** ' +
          'o corresponde a un administrador o a un cliente, responde **404** (nunca 403): la API no revela que existe.'
      ),
      operationId: 'obtenerVeterinario',
      'x-roles': ROLES_EQUIPO,
      parameters: parametroId,
      responses: {
        200: respuestaExito('El veterinario', ref('Veterinario'), { data: E.VETERINARIO_LUCIA, message: 'Veterinario obtenido' }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    put: {
      tags: ['Veterinarios'],
      summary: 'Reemplazar los datos de un veterinario',
      description: descripcionProtegida(
        ROLES_EQUIPO,
        '**Reemplazo completo (PUT):** el cuerpo describe al veterinario entero. `nombre` y `email` son obligatorios y el ' +
          '`telefono` que no se envíe queda en `null`; no es "dejar como estaba". Las mismas reglas que al darlo de alta ' +
          '(correo único: 409 `EMAIL_DUPLICADO`).\n\n' +
          '**Excepción — `password`:** es opcional. Si se envía, **restablece** la contraseña del veterinario; si se omite, ' +
          'la contraseña **no cambia**. No se puede cambiar el `rol`, la clínica ni el estado (`activo` se cambia con ' +
          '`PATCH /veterinarios/{id}/estado`): enviarlos da 400.\n\n' +
          'Un `id` inexistente, de otra clínica o que no sea de un veterinario responde 404.'
      ),
      operationId: 'actualizarVeterinario',
      'x-roles': ROLES_EQUIPO,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('VeterinarioActualizar'), {
        completo: {
          summary: 'Actualizar el teléfono de la Dra. Fernández (la contraseña no cambia)',
          value: { nombre: 'Dra. Lucía Fernández', email: 'vet1.patitas@vetsaas.test', telefono: '+51 987 654 321' },
        },
        conPassword: {
          summary: 'Restablecer también su contraseña',
          value: {
            nombre: 'Dra. Lucía Fernández',
            email: 'vet1.patitas@vetsaas.test',
            telefono: '+51 987 654 321',
            password: 'ClaveRestablecida2026',
          },
        },
        minimo: {
          summary: 'Solo obligatorios: `telefono` pasa a null y la contraseña no cambia',
          value: { nombre: 'Dra. Lucía Fernández', email: 'vet1.patitas@vetsaas.test' },
        },
      }),
      responses: {
        200: respuestaExito(
          'Veterinario actualizado',
          ref('Veterinario'),
          {
            data: { ...E.VETERINARIO_LUCIA, telefono: '+51 987 654 321', updatedAt: '2026-11-18T12:05:00.000Z' },
            message: 'Veterinario actualizado',
          }
        ),
        400: datosInvalidos(DETALLES_DATOS_INVALIDOS),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        409: emailDuplicado('Otra cuenta ya usa ese correo'),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/veterinarios/{id}/estado': {
    patch: {
      tags: ['Veterinarios'],
      summary: 'Activar o desactivar un veterinario',
      description: descripcionProtegida(
        ROLES_EQUIPO,
        'Cambia el estado de un veterinario. Desactivar es una **baja lógica** (no se borra nada, el veterinario sigue ' +
          'apareciendo en sus citas históricas) y tiene efectos inmediatos: sus tokens dejan de funcionar (401 ' +
          '`USUARIO_INACTIVO`), no puede iniciar sesión (403) y desaparece del catálogo público y de la reserva de citas.\n\n' +
          '- **Desactivar** (`activo: false`) se rechaza con **409 `VETERINARIO_CON_CITAS_PENDIENTES`** si tiene citas ' +
          '`PENDIENTE`, `CONFIRMADA` o `EN_CURSO` (de cualquier fecha); `error.details.citasPendientes` indica cuántas. ' +
          'Hay que cancelarlas, completarlas o reasignarlas antes.\n' +
          '- **Activar** (`activo: true`) no tiene condiciones.\n' +
          '- Repetir el estado actual responde 200 igualmente.\n\n' +
          'Un `id` inexistente, de otra clínica o que no sea de un veterinario responde 404.'
      ),
      operationId: 'cambiarEstadoVeterinario',
      'x-roles': ROLES_EQUIPO,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('VeterinarioEstado'), {
        desactivar: { summary: 'Dar de baja al veterinario', value: { activo: false } },
        activar: { summary: 'Reactivar al veterinario', value: { activo: true } },
      }),
      responses: {
        200: {
          description: 'Estado actualizado',
          content: {
            [TIPO_JSON]: {
              schema: exito(ref('Veterinario')),
              examples: {
                desactivado: {
                  summary: 'Tras desactivarlo',
                  value: {
                    success: true,
                    data: { ...E.VETERINARIO_CARLOS, activo: false, updatedAt: '2026-11-18T12:30:00.000Z' },
                    message: 'Veterinario desactivado',
                  },
                },
                activado: {
                  summary: 'Tras reactivarlo',
                  value: { success: true, data: E.VETERINARIO_CARLOS, message: 'Veterinario activado' },
                },
              },
            },
          },
        },
        400: datosInvalidos([{ campo: 'activo', mensaje: 'Debe ser verdadero o falso' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibido(),
        404: noEncontrado(),
        409: respuestaError(
          409,
          ['VETERINARIO_CON_CITAS_PENDIENTES'],
          'No se puede desactivar: el veterinario tiene citas PENDIENTE, CONFIRMADA o EN_CURSO'
        ),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
