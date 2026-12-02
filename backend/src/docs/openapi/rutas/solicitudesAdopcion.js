'use strict';

/**
 * Rutas de las solicitudes de adopción (paths relativos a servers[0] = /api).
 * Código real: src/modules/solicitudesAdopcion/{solicitudAdopcion.routes,schema,rules,service,controller}.js
 *
 * Rutas mixtas (CLIENTE y personal): no usan tenantScope; el servicio resuelve el alcance según el rol (el cliente solo ve las suyas; el
 * personal, las de las mascotas de su clínica). Una solicitud ajena responde siempre 404 (no se revela que existe).
 */

const { ROLES } = require('../../../constants/roles');
const { MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE, DIAS_SOLICITUD_ADOPCION_VENCIDA } = require('../../../constants/tienda');
const { TRANSICIONES } = require('../../../modules/solicitudesAdopcion/solicitudAdopcion.rules');
const { LIMITE_MAXIMO } = require('../../../utils/paginacion');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const E = require('../ejemplosAdopcion');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;
const PERSONAL = [ADMIN_CLINICA, VETERINARIO];
const ROLES_CONSULTA = [CLIENTE, ...PERSONAL];

// 403 de las rutas mixtas (sin tenantScope): solo el rol y la suspensión de la clínica del personal.
const prohibidoMixto = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación');

// 403 de las rutas con authorize + tenantScope.
const prohibidoPersonal = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación', {
    SIN_CLINICA: { summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)' },
  });

const solicitudNoEncontrada = () =>
  respuestaError(404, ['SOLICITUD_ADOPCION_NO_ENCONTRADA'], 'La solicitud no existe, es de otro cliente o de otra clínica (no se distingue)');

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

const TABLA_TRANSICIONES = Object.entries(TRANSICIONES)
  .flatMap(([desde, hacia]) => Object.entries(hacia).map(([a, roles]) => `| \`${desde}\` | \`${a}\` | ${roles.map((r) => `\`${r}\``).join(', ')} |`))
  .join('\n');

const paths = {
  '/adopciones/{id}/solicitudes': {
    post: {
      tags: ['Solicitudes de adopción'],
      summary: 'Solicitar la adopción de una mascota',
      description: descripcionProtegida(
        [CLIENTE],
        'El cliente envía una solicitud `PENDIENTE` para una mascota. Una mascota abierta recibe **varias** solicitudes y decide el personal de la clínica.\n\n' +
          '- `mensaje`: de 10 a 1000 caracteres. `telefonoContacto`: opcional (dígitos, espacios, `+`, guiones y paréntesis). El cliente sale del token: un ' +
          '`clienteId` o un `estado` en el cuerpo se rechazan con 400.\n' +
          '- La mascota debe existir y estar abierta (`DISPONIBLE` o `EN_PROCESO`) y ser de una clínica activa: 404 `MASCOTA_ADOPCION_NO_ENCONTRADA` si no existe o su ' +
          'clínica está suspendida; 409 `MASCOTA_NO_DISPONIBLE` si ya está `ADOPTADA`.\n' +
          '- **Un cliente no puede tener dos solicitudes `PENDIENTE` para la misma mascota** (409 `SOLICITUD_ADOPCION_DUPLICADA`; tras cancelar o recibir respuesta ' +
          'puede volver a solicitar).\n' +
          `- Máximo ${MAX_SOLICITUDES_ADOPCION_PENDIENTES_CLIENTE} solicitudes pendientes por cliente (409 \`LIMITE_SOLICITUDES_PENDIENTES\`).\n` +
          'Las comprobaciones se hacen bajo candado: dos peticiones simultáneas no crean duplicados.'
      ),
      operationId: 'crearSolicitudAdopcion',
      'x-roles': [CLIENTE],
      parameters: [refParametro('AdopcionId')],
      requestBody: cuerpoJson(ref('SolicitudAdopcionCrear'), {
        completo: {
          summary: 'Con mensaje y teléfono',
          value: { mensaje: E.SOLICITUD_CLIENTE.mensaje, telefonoContacto: '+51 999 111 222' },
        },
        minimo: { summary: 'Solo el mensaje', value: { mensaje: 'Me gustaría adoptarla, tengo experiencia con perros.' } },
      }),
      responses: {
        201: respuestaExito('Solicitud creada (`PENDIENTE`), vista del cliente', ref('SolicitudAdopcion'), {
          data: E.SOLICITUD_CLIENTE,
          message: 'Solicitud de adopción enviada: la clínica la revisará',
        }),
        400: datosInvalidos([
          { campo: 'mensaje', mensaje: 'Debe tener al menos 10 caracteres' },
          { campo: 'estado', mensaje: 'Campos no permitidos: estado' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibidoMixto(),
        404: respuestaError(404, ['MASCOTA_ADOPCION_NO_ENCONTRADA'], 'La mascota no existe o su clínica está suspendida', {
          MASCOTA_ADOPCION_NO_ENCONTRADA: { message: 'La mascota no existe o ya no está en adopción' },
        }),
        409: respuestaError(
          409,
          ['SOLICITUD_ADOPCION_DUPLICADA', 'LIMITE_SOLICITUDES_PENDIENTES', 'MASCOTA_NO_DISPONIBLE'],
          'Solicitud duplicada, demasiadas pendientes o mascota ya adoptada',
          { MASCOTA_NO_DISPONIBLE: { message: 'Esta mascota ya fue adoptada y no admite más solicitudes' } }
        ),
        413: refRespuesta('PayloadTooLarge'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/solicitudes-adopcion': {
    get: {
      tags: ['Solicitudes de adopción'],
      summary: 'Listar solicitudes de adopción',
      description: descripcionProtegida(
        ROLES_CONSULTA,
        'Listado **paginado**, de la más reciente a la más antigua. Según el rol:\n\n' +
          '- `CLIENTE`: solo **sus** solicitudes (de cualquier clínica), con el motivo si fueron rechazadas, sin datos de contacto del personal.\n' +
          '- `ADMIN_CLINICA` y `VETERINARIO`: la **bandeja** de las mascotas de su clínica, con `leida`, `vencida` (sin respuesta pasados ' + DIAS_SOLICITUD_ADOPCION_VENCIDA + ' días; dato calculado), `enConflicto` (una `PENDIENTE` cuya mascota ya fue ' +
          'adoptada por otra solicitud: **no se rechaza sola**) y los datos de contacto del cliente (nombre, correo y teléfono: solo el personal de esa clínica).\n\n' +
          `Filtra con \`estado\`; \`pagina\` (desde 1) y \`limite\` (1 a ${LIMITE_MAXIMO}, 12 por defecto); \`meta\` trae el total y las páginas.`
      ),
      operationId: 'listarSolicitudesAdopcion',
      'x-roles': ROLES_CONSULTA,
      parameters: [refParametro('SolicitudAdopcionEstadoQuery'), refParametro('PaginaQuery'), refParametro('LimiteQuery')],
      responses: {
        200: respuestaExito(
          'Página de solicitudes (la vista depende del rol)',
          { type: 'array', items: ref('SolicitudAdopcion') },
          { data: [E.SOLICITUD_CLIENTE], message: 'Solicitudes de adopción obtenidas', meta: E.META },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro de la query no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'estado', mensaje: 'Valor no permitido. Opciones válidas: PENDIENTE, APROBADA, RECHAZADA, CANCELADA' }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibidoMixto(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/solicitudes-adopcion/resumen': {
    get: {
      tags: ['Solicitudes de adopción'],
      summary: 'Contadores de solicitudes de adopción pendientes',
      description: descripcionProtegida(
        PERSONAL,
        'Cuántas solicitudes `PENDIENTE` tienen las mascotas de la clínica (incluidas las «en conflicto», que necesitan una decisión), cuántas aún no se ' +
          'han marcado como leídas y cuántas están **vencidas** (más de ' + DIAS_SOLICITUD_ADOPCION_VENCIDA + ' días sin respuesta): alimenta la insignia del panel (la interfaz la consulta cada 60 s). Solo cuenta las de **la clínica del token**.'
      ),
      operationId: 'resumenSolicitudesAdopcion',
      'x-roles': PERSONAL,
      responses: {
        200: respuestaExito('Contadores de la clínica', ref('ResumenSolicitudesAdopcion'), {
          data: { pendientes: 3, noLeidas: 1, vencidas: 1 },
          message: 'Resumen de solicitudes de adopción',
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibidoPersonal(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/solicitudes-adopcion/{id}/leida': {
    patch: {
      tags: ['Solicitudes de adopción'],
      summary: 'Marcar una solicitud de adopción como leída',
      description: descripcionProtegida(
        PERSONAL,
        'El personal marca la solicitud como vista (quita la marca «Nueva»). **Sin cuerpo** e **idempotente**: repetirlo no cambia nada ni pisa la primera ' +
          'lectura. Una solicitud de otra clínica responde 404.'
      ),
      operationId: 'marcarSolicitudAdopcionLeida',
      'x-roles': PERSONAL,
      parameters: [refParametro('SolicitudAdopcionId')],
      responses: {
        200: respuestaExito('Solicitud (vista del personal) ya leída', ref('SolicitudAdopcion'), {
          data: { ...E.SOLICITUD_PERSONAL, leida: true },
          message: 'Solicitud marcada como leída',
        }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibidoMixto(),
        404: solicitudNoEncontrada(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/solicitudes-adopcion/{id}/estado': {
    patch: {
      tags: ['Solicitudes de adopción'],
      summary: 'Aprobar, rechazar o cancelar una solicitud de adopción',
      description: descripcionProtegida(
        ROLES_CONSULTA,
        'Aplica una transición. Transiciones permitidas:\n\n' +
          '| De | A | Quién |\n|---|---|---|\n' +
          `${TABLA_TRANSICIONES}\n\n` +
          '- **Aprobar** pasa la mascota a `ADOPTADA` (con `adoptadaEn`) dentro de una transacción con un candado por mascota: si dos solicitudes se aprueban a la ' +
          'vez, **solo una gana** y la otra recibe 409 `MASCOTA_NO_DISPONIBLE` (la solicitud sigue `PENDIENTE`). Las demás solicitudes de esa mascota **no se ' +
          'rechazan solas**: quedan «en conflicto» y el personal las rechaza con un motivo (o las deja como historial).\n' +
          '- **Rechazar** exige `motivoRechazo` (5 a 500 caracteres) y también vale para una solicitud «en conflicto».\n' +
          '- El `CLIENTE` solo cancela **su** solicitud y solo mientras está `PENDIENTE` (la de otro cliente responde 404; aprobar o rechazar, 403).\n' +
          '- Una transición inexistente responde 422 `TRANSICION_INVALIDA`. Si la solicitud cambió mientras tanto, 409 `CONFLICTO_ESTADO`.'
      ),
      operationId: 'cambiarEstadoSolicitudAdopcion',
      'x-roles': ROLES_CONSULTA,
      parameters: [refParametro('SolicitudAdopcionId')],
      requestBody: cuerpoJson(ref('SolicitudAdopcionCambiarEstado'), {
        aprobar: { summary: 'Aprobar (la mascota pasa a ADOPTADA)', value: { estado: 'APROBADA' } },
        rechazar: { summary: 'Rechazar con motivo', value: { estado: 'RECHAZADA', motivoRechazo: 'Ya hay otra familia en proceso de adopción' } },
        cancelar: { summary: 'El cliente cancela su solicitud pendiente', value: { estado: 'CANCELADA' } },
      }),
      responses: {
        200: respuestaExito('Solicitud con su nuevo estado', ref('SolicitudAdopcion'), {
          data: {
            ...E.SOLICITUD_PERSONAL,
            estado: 'APROBADA',
            leida: true,
            respondidaEn: '2026-11-24T11:00:00.000Z',
            mascota: { ...E.SOLICITUD_PERSONAL.mascota, estado: 'ADOPTADA' },
          },
          message: 'Estado de la solicitud actualizado',
        }),
        400: datosInvalidos([{ campo: 'motivoRechazo', mensaje: 'Indica el motivo del rechazo (de 5 a 500 caracteres)' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibidoMixto(),
        404: solicitudNoEncontrada(),
        409: respuestaError(409, ['MASCOTA_NO_DISPONIBLE', 'CONFLICTO_ESTADO'], 'Otra solicitud ya fue aprobada, o la solicitud cambió de estado mientras tanto', {
          MASCOTA_NO_DISPONIBLE: { message: 'Esta mascota ya fue adoptada y no admite más solicitudes' },
        }),
        413: refRespuesta('PayloadTooLarge'),
        422: respuestaError(422, ['TRANSICION_INVALIDA'], 'La transición de estado no existe'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
