'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./veterinario.controller');
const {
  crearVeterinarioSchema,
  actualizarVeterinarioSchema,
  estadoVeterinarioSchema,
  idParamsSchema,
} = require('./veterinario.schema');

const { ADMIN_CLINICA } = ROLES;

// --- /api/veterinarios --------------------------------------------------------
// Solo ADMIN_CLINICA gestiona su equipo. Orden de middlewares:
// authenticate -> authorize (rol) -> tenantScope (fija req.tenantId) -> validate.
const router = Router();
router.use(authenticate);

router.get('/', authorize(ADMIN_CLINICA), tenantScope, controller.listar);

router.post(
  '/',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ body: crearVeterinarioSchema }),
  controller.crear
);

router.get(
  '/:id',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema }),
  controller.obtener
);

router.put(
  '/:id',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema, body: actualizarVeterinarioSchema }),
  controller.actualizar
);

router.patch(
  '/:id/estado',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema, body: estadoVeterinarioSchema }),
  controller.cambiarEstado
);

module.exports = router;
