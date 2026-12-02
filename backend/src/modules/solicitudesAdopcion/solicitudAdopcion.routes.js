'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./solicitudAdopcion.controller');
const {
  crearSolicitudSchema,
  cambiarEstadoSolicitudSchema,
  listarSolicitudesQuerySchema,
  idParamsSchema,
} = require('./solicitudAdopcion.schema');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;
const PERSONAL = [ADMIN_CLINICA, VETERINARIO];

// --- /api/solicitudes-adopcion ------------------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> [tenantScope] -> validate.
const router = Router();
router.use(authenticate);

// CLIENTE: sus solicitudes. Personal: la bandeja de su clínica. Rutas mixtas: sin tenantScope (el cliente no tiene clínica).
router.get('/', authorize(CLIENTE, ...PERSONAL), validate({ query: listarSolicitudesQuerySchema }), controller.listar);

// Contadores de la insignia. IMPORTANTE: van ANTES de '/:id'; si no, Express interpretaría "resumen" como un id.
router.get('/resumen', authorize(...PERSONAL), tenantScope, controller.resumen);

router.patch('/:id/leida', authorize(...PERSONAL), validate({ params: idParamsSchema }), controller.marcarLeida);

// CLIENTE: cancelar la suya mientras está PENDIENTE. Personal: aprobar o rechazar (con motivo).
router.patch(
  '/:id/estado',
  authorize(CLIENTE, ...PERSONAL),
  validate({ params: idParamsSchema, body: cambiarEstadoSolicitudSchema }),
  controller.cambiarEstado
);

// --- /api/adopciones/:id/solicitudes -------------------------------------------
// Montado ANTES de /adopciones en routes/index.js (igual que /citas/:id/historia). Solo el CLIENTE solicita.
const porMascotaRouter = Router({ mergeParams: true });
porMascotaRouter.use(authenticate);
porMascotaRouter.post('/', authorize(CLIENTE), validate({ params: idParamsSchema, body: crearSolicitudSchema }), controller.crear);

module.exports = router;
module.exports.porMascotaRouter = porMascotaRouter;
