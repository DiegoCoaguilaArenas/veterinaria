'use strict';

/**
 * Rutas de pedidos de la tienda (paths relativos a servers[0] = /api).
 * Código real: src/modules/pedidos/{pedido.routes,pedido.schema,pedido.rules,pedido.service,pedido.controller}.js
 *
 * Orden de middlewares real: authenticate -> authorize (rol) -> [tenantScope] -> validate. Las rutas mixtas (CLIENTE y personal) no usan
 * tenantScope: el servicio resuelve el alcance según el rol (el cliente solo ve los suyos; el personal, los de su clínica).
 * Un pedido ajeno responde siempre 404 (no se revela que existe).
 */

const { ROLES } = require('../../../constants/roles');
const {
  DIAS_PEDIDO_VENCIDO,
  MAX_PEDIDOS_PENDIENTES_CLIENTE,
  MAX_ITEMS_PEDIDO,
  MAX_CANTIDAD_ITEM,
} = require('../../../constants/tienda');
const { TRANSICIONES } = require('../../../modules/pedidos/pedido.rules');
const { LIMITE_MAXIMO } = require('../../../utils/paginacion');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const E = require('../ejemplosTienda');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;
const ROLES_PEDIR = [CLIENTE];
const ROLES_CONSULTA = [CLIENTE, ADMIN_CLINICA, VETERINARIO];
const ROLES_GESTION = [ADMIN_CLINICA];
const ROLES_ESTADO = [CLIENTE, ADMIN_CLINICA];

// 403 de las rutas mixtas (sin tenantScope): solo el rol y la suspensión de la clínica del personal.
const prohibidoMixto = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación');

// 403 de las rutas con authorize + tenantScope.
const prohibidoPersonal = () =>
  respuestaError(403, ['ROL_NO_PERMITIDO', 'SIN_CLINICA', 'CLINICA_SUSPENDIDA'], 'Sin permiso para esta operación', {
    SIN_CLINICA: { summary: 'El usuario del personal no tiene clínica asignada (solo ante datos inconsistentes)' },
  });

const pedidoNoEncontrado = () =>
  respuestaError(404, ['PEDIDO_NO_ENCONTRADO'], 'El pedido no existe, es de otro cliente o de otra clínica (no se distingue)');

const idInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El identificador de la ruta no es un UUID válido', {
    VALIDATION_ERROR: { details: [{ campo: 'id', mensaje: 'Debe ser un identificador UUID válido' }] },
  });

const datosInvalidos = (details) =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos o cuerpo que no es JSON', {
    VALIDATION_ERROR: { details },
  });

const parametroId = [refParametro('PedidoId')];

// Tabla de transiciones para la descripción (viene del código: no se desincroniza).
const TABLA_TRANSICIONES = Object.entries(TRANSICIONES)
  .flatMap(([desde, hacia]) => Object.entries(hacia).map(([a, roles]) => `| \`${desde}\` | \`${a}\` | ${roles.map((r) => `\`${r}\``).join(', ')} |`))
  .join('\n');

const paths = {
  '/pedidos': {
    post: {
      tags: ['Pedidos'],
      summary: 'Hacer un pedido en la tienda',
      description: descripcionProtegida(
        ROLES_PEDIR,
        'Crea un pedido `PENDIENTE` para **recoger y pagar en la clínica** (sin pasarela de pago). **No descuenta stock**: eso ocurre cuando la ' +
          'clínica lo confirma.\n\n' +
          `- \`items\`: de 1 a ${MAX_ITEMS_PEDIDO} líneas \`{ productoId, cantidad }\` (cantidad de 1 a ${MAX_CANTIDAD_ITEM}), sin repetir producto. ` +
          'El **precio, el nombre y el total los calcula el servidor**: un `precio`, `total` o `clinicaId` en el cuerpo se rechazan con 400. ' +
          'Cada línea copia el precio y el nombre del producto (el historial no cambia si luego cambia el precio).\n' +
          '- La **clínica se deduce de los productos**, que deben ser de **una sola** clínica (422 `PEDIDO_MULTICLINICA`), estar activos y ser de ' +
          'una clínica activa (422 `PRODUCTO_NO_DISPONIBLE`, con los ids en `details`).\n' +
          '- La cantidad no puede superar el stock actual (409 `STOCK_INSUFICIENTE`, con lo solicitado y lo disponible en `details`).\n' +
          `- Máximo ${MAX_PEDIDOS_PENDIENTES_CLIENTE} pedidos pendientes por cliente (409 \`LIMITE_PEDIDOS_PENDIENTES\`).\n` +
          '- `metodoPago` es solo informativo. `notaCliente`: hasta 500 caracteres.'
      ),
      operationId: 'crearPedido',
      'x-roles': ROLES_PEDIR,
      requestBody: cuerpoJson(ref('PedidoCrear'), {
        completo: {
          summary: 'Dos productos, con nota y método de pago preferido',
          value: {
            items: [
              { productoId: E.ID_PRODUCTO, cantidad: 2 },
              { productoId: E.ID_PRODUCTO_2, cantidad: 1 },
            ],
            notaCliente: 'Paso a recogerlo el sábado por la mañana.',
            metodoPago: 'YAPE_PLIN',
          },
        },
        minimo: { summary: 'Un producto, sin nota', value: { items: [{ productoId: E.ID_PRODUCTO, cantidad: 1 }] } },
      }),
      responses: {
        201: respuestaExito('Pedido creado (`PENDIENTE`), con el total calculado por el servidor', ref('Pedido'), {
          data: E.PEDIDO_CLIENTE,
          message: 'Pedido enviado: la clínica lo confirmará',
        }),
        400: datosInvalidos([
          { campo: 'items.0.cantidad', mensaje: `Debe ser menor o igual a ${MAX_CANTIDAD_ITEM}` },
          { campo: 'total', mensaje: 'Campos no permitidos: total' },
        ]),
        401: refRespuesta('Unauthorized'),
        403: prohibidoMixto(),
        409: respuestaError(409, ['STOCK_INSUFICIENTE', 'LIMITE_PEDIDOS_PENDIENTES'], 'Sin stock suficiente o demasiados pedidos pendientes'),
        413: refRespuesta('PayloadTooLarge'),
        422: respuestaError(422, ['PRODUCTO_NO_DISPONIBLE', 'PEDIDO_MULTICLINICA'], 'Producto no disponible o productos de más de una clínica'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },

    get: {
      tags: ['Pedidos'],
      summary: 'Listar pedidos',
      description: descripcionProtegida(
        ROLES_CONSULTA,
        'Listado **paginado**, del más reciente al más antiguo. Según el rol:\n\n' +
          '- `CLIENTE`: solo **sus** pedidos (de cualquier clínica), sin datos de contacto.\n' +
          '- `ADMIN_CLINICA` y `VETERINARIO`: los pedidos de **su clínica**, con `leido` y los datos de contacto del cliente (nombre, correo y ' +
          'teléfono: solo el personal de esa clínica los ve). El VETERINARIO solo consulta.\n\n' +
          `Filtra con \`estado\`; \`pagina\` (desde 1) y \`limite\` (1 a ${LIMITE_MAXIMO}, 12 por defecto); \`meta\` trae el total y las páginas.`
      ),
      operationId: 'listarPedidos',
      'x-roles': ROLES_CONSULTA,
      parameters: [refParametro('PedidoEstadoQuery'), refParametro('PaginaQuery'), refParametro('LimiteQuery')],
      responses: {
        200: respuestaExito(
          'Página de pedidos (la vista depende del rol)',
          { type: 'array', items: ref('Pedido') },
          { data: [E.PEDIDO_CLIENTE], message: 'Pedidos obtenidos', meta: { total: 1, pagina: 1, limite: 12, paginas: 1 } },
          { meta: ref('MetaPaginacion') }
        ),
        400: respuestaError(400, ['VALIDATION_ERROR'], 'Un parámetro de la query no es válido', {
          VALIDATION_ERROR: { details: [{ campo: 'estado', mensaje: 'Valor no permitido. Opciones válidas: PENDIENTE, CONFIRMADO, LISTO, ENTREGADO, CANCELADO, RECHAZADO' }] },
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibidoMixto(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/pedidos/resumen': {
    get: {
      tags: ['Pedidos'],
      summary: 'Contadores de pedidos pendientes',
      description: descripcionProtegida(
        ROLES_GESTION,
        'Cuántos pedidos `PENDIENTE` tiene la clínica, cuántos de ellos aún no se han marcado como leídos y cuántos están **vencidos** (más de ' +
          `${DIAS_PEDIDO_VENCIDO} días sin respuesta): alimenta la insignia «Pedidos» del ` +
          'panel (la interfaz la consulta cada 60 s). Solo cuenta los de **la clínica del token**. El VETERINARIO solo consulta pedidos y no tiene insignia.'
      ),
      operationId: 'resumenPedidos',
      'x-roles': ROLES_GESTION,
      responses: {
        200: respuestaExito('Contadores de la clínica', ref('ResumenPedidos'), {
          data: { pendientes: 3, noLeidos: 1, vencidos: 1 },
          message: 'Resumen de pedidos',
        }),
        401: refRespuesta('Unauthorized'),
        403: prohibidoPersonal(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/pedidos/{id}': {
    get: {
      tags: ['Pedidos'],
      summary: 'Obtener un pedido',
      description: descripcionProtegida(
        ROLES_CONSULTA,
        'Devuelve un pedido con sus líneas. El `CLIENTE` solo puede ver los suyos; el personal, los de su clínica (con `leido` y el contacto del ' +
          'cliente). Cualquier otro pedido responde **404**, no 403: no se revela que existe.'
      ),
      operationId: 'obtenerPedido',
      'x-roles': ROLES_CONSULTA,
      parameters: parametroId,
      responses: {
        200: respuestaExito('Pedido con sus líneas', ref('Pedido'), { data: E.PEDIDO_CLIENTE, message: 'Pedido obtenido' }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibidoMixto(),
        404: pedidoNoEncontrado(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/pedidos/{id}/leido': {
    patch: {
      tags: ['Pedidos'],
      summary: 'Marcar un pedido como leído',
      description: descripcionProtegida(
        ROLES_GESTION,
        'El administrador de la clínica marca el pedido como visto (quita la marca «Nuevo»). **Sin cuerpo** e **idempotente**: repetirlo, o ' +
          'hacerlo sobre un pedido ya respondido, no cambia nada y responde 200 sin pisar la primera lectura. Un pedido de otra clínica responde 404.'
      ),
      operationId: 'marcarPedidoLeido',
      'x-roles': ROLES_GESTION,
      parameters: parametroId,
      responses: {
        200: respuestaExito('Pedido (vista del personal) ya leído', ref('Pedido'), {
          data: { ...E.PEDIDO_PERSONAL, leido: true },
          message: 'Pedido marcado como leído',
        }),
        400: idInvalido(),
        401: refRespuesta('Unauthorized'),
        403: prohibidoPersonal(),
        404: pedidoNoEncontrado(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/pedidos/{id}/estado': {
    patch: {
      tags: ['Pedidos'],
      summary: 'Cambiar el estado de un pedido',
      description: descripcionProtegida(
        ROLES_ESTADO,
        'Aplica una transición del ciclo del pedido. Transiciones permitidas:\n\n' +
          '| De | A | Quién |\n|---|---|---|\n' +
          `${TABLA_TRANSICIONES}\n\n` +
          '- **Confirmar** (`PENDIENTE` → `CONFIRMADO`) **revalida el stock** y lo descuenta dentro de una transacción con un candado por clínica ' +
          '(el mismo criterio que aceptar una solicitud de reserva): si alguna cantidad ya no alcanza, 409 `STOCK_INSUFICIENTE` y el pedido sigue ' +
          '`PENDIENTE` sin descontar nada. Dos confirmaciones simultáneas se serializan: la segunda recibe 409 o 422.\n' +
          '- **Rechazar** exige `motivoRechazo` (5 a 500 caracteres). **Cancelar** un pedido ya confirmado o listo (ADMIN_CLINICA) exige ' +
          '`motivoCancelacion` y **devuelve el stock**.\n' +
          '- El `CLIENTE` solo cancela **su** pedido y solo mientras está `PENDIENTE` (el de otro cliente responde 404; una transición que no le ' +
          'corresponde, 403). El VETERINARIO solo consulta (403).\n' +
          '- Una transición inexistente responde 422 `TRANSICION_INVALIDA`. Si el pedido cambió mientras tanto, 409 `CONFLICTO_ESTADO`.'
      ),
      operationId: 'cambiarEstadoPedido',
      'x-roles': ROLES_ESTADO,
      parameters: parametroId,
      requestBody: cuerpoJson(ref('PedidoCambiarEstado'), {
        confirmar: { summary: 'Confirmar (descuenta el stock)', value: { estado: 'CONFIRMADO' } },
        rechazar: { summary: 'Rechazar con motivo', value: { estado: 'RECHAZADO', motivoRechazo: 'Ese producto ya no lo vendemos' } },
        listo: { summary: 'Dejarlo listo para recoger', value: { estado: 'LISTO' } },
        entregar: { summary: 'Marcar como entregado', value: { estado: 'ENTREGADO' } },
        cancelarCliente: { summary: 'El cliente cancela su pedido pendiente', value: { estado: 'CANCELADO' } },
        cancelarClinica: {
          summary: 'La clínica cancela un pedido confirmado (devuelve el stock)',
          value: { estado: 'CANCELADO', motivoCancelacion: 'El cliente no pasó a recogerlo' },
        },
      }),
      responses: {
        200: respuestaExito('Pedido con su nuevo estado', ref('Pedido'), {
          data: { ...E.PEDIDO_PERSONAL, estado: 'CONFIRMADO', leido: true, respondidoEn: '2026-11-24T11:00:00.000Z' },
          message: 'Estado del pedido actualizado',
        }),
        400: datosInvalidos([{ campo: 'motivoRechazo', mensaje: 'Indica el motivo del rechazo (de 5 a 500 caracteres)' }]),
        401: refRespuesta('Unauthorized'),
        403: prohibidoMixto(),
        404: pedidoNoEncontrado(),
        409: respuestaError(409, ['STOCK_INSUFICIENTE', 'CONFLICTO_ESTADO'], 'Sin stock para confirmar, o el pedido cambió de estado mientras tanto'),
        413: refRespuesta('PayloadTooLarge'),
        422: respuestaError(422, ['TRANSICION_INVALIDA'], 'La transición de estado no existe'),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
