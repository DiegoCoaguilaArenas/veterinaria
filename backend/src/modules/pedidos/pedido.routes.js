'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./pedido.controller');
const {
  crearPedidoSchema,
  cambiarEstadoPedidoSchema,
  listarPedidosQuerySchema,
  idParamsSchema,
} = require('./pedido.schema');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;

// --- Rutas autenticadas: /api/pedidos ----------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> tenantScope (clínica, si aplica) -> validate.
const router = Router();
router.use(authenticate);

// Rutas mixtas: no usan tenantScope (el CLIENTE no tiene clínica); el servicio resuelve el alcance según el rol.
// El CLIENTE crea su pedido; la clínica sale de los productos, nunca del cuerpo.
router.post('/', authorize(CLIENTE), validate({ body: crearPedidoSchema }), controller.crear);

// CLIENTE: sus pedidos. ADMIN_CLINICA y VETERINARIO: los de su clínica (el veterinario solo consulta).
router.get(
  '/',
  authorize(CLIENTE, ADMIN_CLINICA, VETERINARIO),
  validate({ query: listarPedidosQuerySchema }),
  controller.listar
);

// Contadores de la insignia del panel. IMPORTANTE: va ANTES de '/:id'; si no, Express interpretaría "resumen" como un
// id de pedido y respondería 400 por UUID inválido.
router.get('/resumen', authorize(ADMIN_CLINICA), tenantScope, controller.resumen);

router.get(
  '/:id',
  authorize(CLIENTE, ADMIN_CLINICA, VETERINARIO),
  validate({ params: idParamsSchema }),
  controller.obtener
);

// Solo el ADMIN_CLINICA marca un pedido como leído (el veterinario solo consulta).
router.patch('/:id/leido', authorize(ADMIN_CLINICA), tenantScope, validate({ params: idParamsSchema }), controller.marcarLeido);

// CLIENTE: cancelar el suyo mientras está PENDIENTE. ADMIN_CLINICA: confirmar, rechazar, marcar listo, entregar o cancelar.
router.patch(
  '/:id/estado',
  authorize(CLIENTE, ADMIN_CLINICA),
  validate({ params: idParamsSchema, body: cambiarEstadoPedidoSchema }),
  controller.cambiarEstado
);

module.exports = router;
