'use strict';

/**
 * Rutas de las cuentas de la plataforma y sus invitaciones (paths relativos a servers[0] = /api).
 * Código real: src/modules/plataforma/{plataforma.routes,plataforma.schema,plataforma.service,plataforma.controller}.js
 * Solo el SUPER_ADMIN las gestiona (sin tenantScope). Las cuentas nuevas nacen de una invitación con un token de un solo uso.
 */

const { ROLES } = require('../../../constants/roles');
const { INVITACION_DIAS } = require('../../../constants/plataforma');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const {
  USUARIO_PLATAFORMA,
  USUARIO_EDITORA,
  INVITACION,
  CONSULTA_INVITACION,
  CUENTA_CREADA,
  TOKEN_INVITACION,
} = require('../ejemplosContenido');

const GLOBAL = [ROLES.SUPER_ADMIN];
const TAG = 'Plataforma';

const prohibido = () => respuestaError(403, ['ROL_NO_PERMITIDO'], 'Solo el SUPER_ADMIN puede usar esta operación');
const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });
const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', { VALIDATION_ERROR: { details } });
const comunes = { 500: refRespuesta('InternalError'), 503: refRespuesta('ServiceUnavailable') };
const protegidas = { 401: refRespuesta('Unauthorized'), 403: prohibido() };
const tokenInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'El enlace de invitación o el cuerpo no son válidos', {
    VALIDATION_ERROR: { details: [{ campo: 'token', mensaje: 'El enlace de invitación no es válido' }] },
  });

const paths = {
  '/plataforma/usuarios': {
    get: {
      tags: [TAG],
      summary: 'Cuentas de la plataforma e invitaciones pendientes',
      description: descripcionProtegida(
        GLOBAL,
        'Las cuentas sin clínica (`SUPER_ADMIN` y `EDITOR_CONTENIDO`), de la más antigua a la más reciente, y las invitaciones **vigentes** ' +
          '(sin aceptar y sin vencer). Los clientes, administradores de clínica y veterinarios no aparecen aquí.'
      ),
      operationId: 'listarUsuariosPlataforma',
      'x-roles': GLOBAL,
      responses: {
        200: respuestaExito('Cuentas e invitaciones', ref('PlataformaUsuarios'), {
          data: { usuarios: [USUARIO_PLATAFORMA, USUARIO_EDITORA], invitaciones: [INVITACION] },
          message: 'Usuarios de la plataforma',
        }),
        ...protegidas,
        ...comunes,
      },
    },
  },

  '/plataforma/usuarios/{id}/estado': {
    patch: {
      tags: [TAG],
      summary: 'Activar o desactivar una cuenta de la plataforma',
      description: descripcionProtegida(
        GLOBAL,
        'Activa o desactiva una cuenta de la plataforma. Una cuenta desactivada no puede iniciar sesión (ni con un token ya emitido). **No** se puede desactivar ' +
          'la propia cuenta (422 `AUTOACCION_NO_PERMITIDA`): así siempre queda un superadministrador activo. Una cuenta que no es de la ' +
          'plataforma responde 404 `USUARIO_NO_ENCONTRADO`.'
      ),
      operationId: 'cambiarEstadoUsuarioPlataforma',
      'x-roles': GLOBAL,
      parameters: [refParametro('CuentaId')],
      requestBody: cuerpoJson(ref('EstadoCuentaEntrada'), { desactivar: { summary: 'Desactivar', value: { activo: false } } }),
      responses: {
        200: respuestaExito('Cuenta actualizada', ref('UsuarioPlataforma'), {
          data: { ...USUARIO_EDITORA, activo: false },
          message: 'Estado de la cuenta actualizado',
        }),
        400: datosInvalidos([{ campo: 'activo', mensaje: 'Expected boolean, received string' }]),
        ...protegidas,
        404: respuestaError(404, ['USUARIO_NO_ENCONTRADO'], 'La cuenta no existe o no es de la plataforma'),
        422: respuestaError(422, ['AUTOACCION_NO_PERMITIDA'], 'No se puede desactivar la propia cuenta'),
        413: refRespuesta('PayloadTooLarge'),
        ...comunes,
      },
    },
  },

  '/plataforma/invitaciones': {
    post: {
      tags: [TAG],
      summary: 'Invitar a una persona a la plataforma',
      description: descripcionProtegida(
        GLOBAL,
        `Crea una invitación (vale ${INVITACION_DIAS} días) para una cuenta \`SUPER_ADMIN\` o \`EDITOR_CONTENIDO\`. Devuelve la invitación y su **token en claro, que solo ` +
          'se muestra esta vez** (se guarda su hash): el enlace para la persona invitada es `/invitacion/{token}`. No se envía ningún correo; el enlace ' +
          'se comparte a mano. Un correo que ya tiene cuenta responde 409 `EMAIL_DUPLICADO` y uno con una invitación vigente, 409 `INVITACION_PENDIENTE`.'
      ),
      operationId: 'crearInvitacion',
      'x-roles': GLOBAL,
      requestBody: cuerpoJson(ref('InvitacionCrear'), {
        editor: { summary: 'Editor de contenido', value: { nombre: INVITACION.nombre, email: INVITACION.email, rol: 'EDITOR_CONTENIDO' } },
      }),
      responses: {
        201: respuestaExito('Invitación creada', ref('InvitacionCreada'), {
          data: { invitacion: INVITACION, token: TOKEN_INVITACION },
          message: 'Invitación creada',
        }),
        400: datosInvalidos([{ campo: 'rol', mensaje: 'Valor no permitido. Opciones válidas: SUPER_ADMIN, EDITOR_CONTENIDO' }]),
        ...protegidas,
        409: respuestaError(409, ['EMAIL_DUPLICADO', 'INVITACION_PENDIENTE'], 'El correo ya tiene cuenta o una invitación vigente'),
        413: refRespuesta('PayloadTooLarge'),
        ...comunes,
      },
    },
  },

  '/plataforma/invitaciones/{id}': {
    delete: {
      tags: [TAG],
      summary: 'Revocar una invitación',
      description: descripcionProtegida(
        GLOBAL,
        'Elimina una invitación pendiente (204 sin cuerpo): su enlace deja de funcionar. Una ya aceptada o inexistente responde 404.'
      ),
      operationId: 'revocarInvitacion',
      'x-roles': GLOBAL,
      parameters: [refParametro('InvitacionId')],
      responses: {
        204: { description: 'Invitación revocada' },
        400: idInvalido(),
        ...protegidas,
        404: respuestaError(404, ['INVITACION_NO_ENCONTRADA'], 'La invitación no existe o ya se aceptó'),
        ...comunes,
      },
    },
  },

  '/public/invitaciones/{token}': {
    get: {
      tags: [TAG],
      summary: 'Consultar una invitación',
      description:
        'Valida el enlace de una invitación y devuelve a quién va dirigida (nombre, correo y rol; sin identificadores). Un token desconocido, revocado o ya ' +
        'usado responde 404 `INVITACION_NO_ENCONTRADA`; uno vencido, **410** `INVITACION_EXPIRADA`.\n\n**Acceso:** público (no requiere token). La credencial es el token del propio enlace.',
      operationId: 'consultarInvitacion',
      security: [],
      parameters: [refParametro('TokenInvitacion')],
      responses: {
        200: respuestaExito('Invitación válida', ref('InvitacionConsulta'), { data: CONSULTA_INVITACION, message: 'Invitación válida' }),
        400: tokenInvalido(),
        404: respuestaError(404, ['INVITACION_NO_ENCONTRADA'], 'El token no corresponde a una invitación pendiente'),
        410: respuestaError(410, ['INVITACION_EXPIRADA'], 'La invitación venció'),
        ...comunes,
      },
    },
  },

  '/public/invitaciones/{token}/aceptar': {
    post: {
      tags: [TAG],
      summary: 'Aceptar una invitación y crear la cuenta',
      description:
        'La persona invitada elige su contraseña (8 a 72 caracteres) y se crea su cuenta —sin clínica, con el rol de la invitación—, que queda cerrada ' +
        'para siempre. Después se entra con `POST /auth/login`. Mismos errores que la consulta (404 y 410); un correo que mientras tanto ya tiene cuenta ' +
        'responde 409 `EMAIL_DUPLICADO`.\n\n**Acceso:** público (no requiere token). La credencial es el token del propio enlace.',
      operationId: 'aceptarInvitacion',
      security: [],
      parameters: [refParametro('TokenInvitacion')],
      requestBody: cuerpoJson(ref('InvitacionAceptar'), { elegir: { summary: 'Elegir la contraseña', value: { password: 'Demo1234' } } }),
      responses: {
        201: respuestaExito('Cuenta creada', ref('CuentaCreada'), { data: { usuario: CUENTA_CREADA }, message: 'Cuenta creada' }),
        400: tokenInvalido(),
        404: respuestaError(404, ['INVITACION_NO_ENCONTRADA'], 'El token no corresponde a una invitación pendiente'),
        409: respuestaError(409, ['EMAIL_DUPLICADO'], 'El correo ya tiene una cuenta'),
        410: respuestaError(410, ['INVITACION_EXPIRADA'], 'La invitación venció'),
        413: refRespuesta('PayloadTooLarge'),
        ...comunes,
      },
    },
  },
};

module.exports = paths;
