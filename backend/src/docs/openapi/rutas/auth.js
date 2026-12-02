'use strict';

/**
 * Rutas de autenticación (paths relativos a servers[0] = /api).
 * Código real: src/modules/auth/{auth.routes,auth.schema,auth.service,auth.controller}.js
 */

const { ROLES } = require('../../../constants/roles');
const { respuestaError } = require('../errores');
const {
  ref,
  exito,
  refRespuesta,
  respuestaExito,
  cuerpoJson,
  descripcionProtegida,
} = require('../utils');
const E = require('../ejemplos');

const TODOS_LOS_ROLES = Object.values(ROLES);

const ejemplosLogin = Object.fromEntries(
  Object.entries(E.CREDENCIALES_SEED).map(([clave, c]) => [
    clave,
    { summary: `${c.rol}: ${c.descripcion}`, value: { email: c.email, password: c.password } },
  ])
);

/** 429 de los endpoints de /auth: mismo sobre de error y cabecera Retry-After (segundos hasta poder reintentar). */
const demasiadosIntentos = (descripcion) => ({
  ...respuestaError(429, ['DEMASIADOS_INTENTOS'], descripcion),
  headers: {
    'Retry-After': {
      description: 'Segundos que faltan para poder volver a intentarlo (el mismo valor que `error.details.reintentarEnSeg`).',
      schema: { type: 'integer', minimum: 1 },
      example: 600,
    },
  },
});

const paths = {
  '/auth/register': {
    post: {
      tags: ['Autenticación'],
      summary: 'Registrar una cuenta de cliente',
      description:
        'Registro público de **clientes** (dueños de mascotas). La cuenta se crea SIEMPRE con rol `CLIENTE` y sin clínica: ' +
        'no hay forma de crear personal de clínica desde aquí. La respuesta ya incluye un token, así que no hace falta ' +
        'iniciar sesión después.\n\n' +
        'El correo se recorta y se pasa a minúsculas antes de validarlo y de comprobar si ya existe; la contraseña se guarda cifrada (bcrypt).\n\n' +
        '**Límite de intentos:** solo cuentan los registros fallidos (400 o 409). Por IP y correo se admiten 3 veces los intentos fallidos del login ' +
        '(`LOGIN_MAX_INTENTOS` × 3 por ventana de `LOGIN_VENTANA_MS`); al superarlos responde 429 `DEMASIADOS_INTENTOS`.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'registrarCuenta',
      security: [],
      requestBody: cuerpoJson(
        ref('RegistroCrear'),
        {
          completo: {
            summary: 'Con teléfono',
            value: {
              nombre: 'María Quispe',
              email: 'maria.quispe@correo.com',
              password: 'MiClave2026',
              telefono: '+51 999 111 222',
            },
          },
          minimo: {
            summary: 'Solo los campos obligatorios',
            value: { nombre: 'Luis Pérez', email: 'luis.perez@correo.com', password: 'OtraClave2026' },
          },
        }
      ),
      responses: {
        201: respuestaExito('Cuenta creada. Devuelve el token y el perfil del cliente.', ref('AuthRespuesta'), {
          data: E.AUTH_CLIENTE,
          message: 'Cuenta creada correctamente',
        }),
        400: respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
          VALIDATION_ERROR: {
            details: [
              { campo: 'email', mensaje: 'Correo electrónico inválido' },
              { campo: 'password', mensaje: 'Debe tener al menos 8 caracteres' },
            ],
          },
        }),
        409: respuestaError(409, ['EMAIL_DUPLICADO'], 'Ya existe una cuenta con ese correo'),
        413: refRespuesta('PayloadTooLarge'),
        429: demasiadosIntentos(
          'Demasiados intentos fallidos de registro desde esta IP con este correo (por defecto 15 cada 15 minutos); ver `Retry-After`'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/auth/login': {
    post: {
      tags: ['Autenticación'],
      summary: 'Iniciar sesión',
      description:
        'Autentica con correo y contraseña y devuelve el token JWT (`data.token`) y el perfil del usuario. Funciona para ' +
        'los cuatro roles. Copia el token y pégalo en **Authorize** para probar el resto de endpoints.\n\n' +
        'Si el correo no existe o la contraseña es incorrecta, la respuesta es la misma (401 `CREDENCIALES_INVALIDAS`) para ' +
        'no revelar qué correos están registrados. Solo con la contraseña correcta se informa de que el usuario está ' +
        'desactivado o de que su clínica está suspendida (403).\n\n' +
        '**Límite de intentos:** solo cuentan los intentos fallidos (el login correcto no suma). Con la misma IP y el mismo correo se admiten ' +
        '`LOGIN_MAX_INTENTOS` fallos (5 por defecto) por ventana de `LOGIN_VENTANA_MS` (15 minutos por defecto); después responde ' +
        '**429 `DEMASIADOS_INTENTOS`** con la cabecera `Retry-After` (y `error.details.reintentarEnSeg`), ' +
        'sin importar si el correo existe ni si la contraseña es la correcta.\n\n' +
        'Los ejemplos de la petición son las cuentas del seed de desarrollo (una por rol).\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'iniciarSesion',
      security: [],
      requestBody: cuerpoJson(ref('LoginCredenciales'), ejemplosLogin),
      responses: {
        200: {
          description: 'Sesión iniciada. Devuelve el token y el perfil del usuario.',
          content: {
            'application/json': {
              schema: exito(ref('AuthRespuesta')),
              examples: {
                ADMIN_CLINICA: {
                  summary: 'Personal de una clínica (con `clinica`)',
                  value: { success: true, data: E.AUTH_ADMIN, message: 'Inicio de sesión exitoso' },
                },
                CLIENTE: {
                  summary: 'Cliente (sin clínica: `clinicaId` y `clinica` son null)',
                  value: { success: true, data: E.AUTH_CLIENTE, message: 'Inicio de sesión exitoso' },
                },
              },
            },
          },
        },
        400: respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
          VALIDATION_ERROR: { details: [{ campo: 'email', mensaje: 'Correo electrónico inválido' }] },
        }),
        401: respuestaError(401, ['CREDENCIALES_INVALIDAS'], 'Correo o contraseña incorrectos'),
        403: respuestaError(403, ['USUARIO_INACTIVO', 'CLINICA_SUSPENDIDA'], 'Credenciales correctas pero la cuenta no puede iniciar sesión', {
          USUARIO_INACTIVO: {
            summary: 'El usuario fue desactivado (en el login es 403, no 401)',
            message: 'Tu usuario está desactivado. Contacta al administrador',
          },
        }),
        413: refRespuesta('PayloadTooLarge'),
        429: demasiadosIntentos(
          'Demasiados intentos fallidos de inicio de sesión desde esta IP con este correo (por defecto 5 cada 15 minutos); ver `Retry-After`'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/auth/me': {
    get: {
      tags: ['Autenticación'],
      summary: 'Obtener el perfil del usuario autenticado',
      description: descripcionProtegida(
        TODOS_LOS_ROLES,
        'Devuelve los datos del usuario del token. El rol y la clínica se leen de la base de datos en el momento, no del ' +
          'token. Es la forma más rápida de conocer tu `id` y tu `clinicaId` (en `data.clinica.id`).'
      ),
      operationId: 'obtenerPerfil',
      'x-roles': TODOS_LOS_ROLES,
      responses: {
        200: respuestaExito('Perfil del usuario', ref('Usuario'), { data: E.USUARIO_ADMIN, message: 'Perfil obtenido' }),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(403, ['CLINICA_SUSPENDIDA'], 'La clínica del usuario está suspendida'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/auth/password': {
    patch: {
      tags: ['Autenticación'],
      summary: 'Cambiar mi contraseña',
      description: descripcionProtegida(
        TODOS_LOS_ROLES,
        'Cambia la contraseña del usuario del token. Hay que enviar la contraseña actual (`passwordActual`) y la nueva ' +
          '(`passwordNueva`, de 8 a 72 caracteres). Es la forma en que un veterinario cambia la contraseña inicial que le fijó ' +
          'su administrador.\n\n' +
          'Dos rechazos son **400 `VALIDATION_ERROR` con el detalle por campo** (y no 401, a propósito: un 401 hace que el ' +
          'frontend cierre la sesión):\n\n' +
          '- La contraseña actual no coincide: `details` trae `{ campo: "passwordActual", mensaje: "La contraseña actual no es correcta" }`.\n' +
          '- La nueva es igual a la actual: `details` trae `{ campo: "passwordNueva", mensaje: "La nueva contraseña debe ser distinta de la actual" }`.\n\n' +
          'Responde con el perfil del usuario (igual que `GET /auth/me`). **Los tokens ya emitidos siguen siendo válidos** hasta ' +
          'que expiren: cambiar la contraseña no cierra otras sesiones.\n\n' +
          '**Límite de intentos:** solo cuentan los intentos fallidos (400). Por IP y usuario se admiten `LOGIN_MAX_INTENTOS` fallos ' +
          'por ventana de `LOGIN_VENTANA_MS`; después responde 429 `DEMASIADOS_INTENTOS` con `Retry-After`.'
      ),
      operationId: 'cambiarPassword',
      'x-roles': TODOS_LOS_ROLES,
      requestBody: cuerpoJson(ref('CambiarPassword'), {
        cambiar: {
          summary: 'Cambiar la contraseña',
          value: { passwordActual: E.PASSWORD_SEED, passwordNueva: 'NuevaClave2026' },
        },
      }),
      responses: {
        200: respuestaExito('Contraseña actualizada. Devuelve el perfil del usuario.', ref('Usuario'), {
          data: E.USUARIO_ADMIN,
          message: 'Contraseña actualizada',
        }),
        400: respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos, contraseña actual incorrecta o nueva igual a la actual', {
          VALIDATION_ERROR: {
            summary: 'La contraseña actual no es correcta (o la nueva es inválida o igual a la actual)',
            details: [{ campo: 'passwordActual', mensaje: 'La contraseña actual no es correcta' }],
          },
        }),
        401: refRespuesta('Unauthorized'),
        403: respuestaError(403, ['CLINICA_SUSPENDIDA'], 'La clínica del usuario está suspendida'),
        413: refRespuesta('PayloadTooLarge'),
        429: demasiadosIntentos(
          'Demasiados intentos fallidos de cambio de contraseña desde esta IP con este usuario (por defecto 5 cada 15 minutos); ver `Retry-After`'
        ),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
