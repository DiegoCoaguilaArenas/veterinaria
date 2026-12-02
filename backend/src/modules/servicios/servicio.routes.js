'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./servicio.controller');
const {
  crearServicioSchema,
  actualizarServicioSchema,
  estadoServicioSchema,
  idParamsSchema,
  listarServiciosQuerySchema,
  clinicaIdParamsSchema,
} = require('./servicio.schema');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;

// --- Rutas autenticadas: /api/servicios -------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> tenantScope (clínica) -> validate.
const router = Router();
router.use(authenticate);

// Antes de '/:id' para que "iconos" no se interprete como un id.
router.get('/iconos', controller.iconos);

router.get(
  '/',
  authorize(ADMIN_CLINICA, VETERINARIO),
  tenantScope,
  validate({ query: listarServiciosQuerySchema }),
  controller.listar
);

router.get(
  '/:id',
  authorize(ADMIN_CLINICA, VETERINARIO),
  tenantScope,
  validate({ params: idParamsSchema }),
  controller.obtener
);

// Escritura: solo ADMIN_CLINICA, siempre sobre su propia clínica.
router.post(
  '/',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ body: crearServicioSchema }),
  controller.crear
);

router.put(
  '/:id',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema, body: actualizarServicioSchema }),
  controller.actualizar
);

router.patch(
  '/:id/estado',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema, body: estadoServicioSchema }),
  controller.cambiarEstado
);

router.delete(
  '/:id',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema }),
  controller.eliminar
);

// --- Ruta pública: /api/public/clinicas/:clinicaId/servicios -----------------
const publicRouter = Router({ mergeParams: true });
publicRouter.get('/', validate({ params: clinicaIdParamsSchema }), controller.listarPublicos);

module.exports = router;
module.exports.publicRouter = publicRouter;
