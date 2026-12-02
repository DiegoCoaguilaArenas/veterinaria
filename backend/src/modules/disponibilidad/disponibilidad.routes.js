'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./disponibilidad.controller');
const {
  guardarHorarioSchema,
  veterinarioIdParamsSchema,
  publicaParamsSchema,
  publicaQuerySchema,
} = require('./disponibilidad.schema');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;

// --- /api/disponibilidad ------------------------------------------------------
// ADMIN_CLINICA (cualquier veterinario de su clínica) y VETERINARIO (solo el suyo: lo decide el servicio).
// Orden de middlewares: authenticate -> authorize (rol) -> tenantScope -> validate.
const router = Router();
router.use(authenticate);

router.get(
  '/veterinarios/:id',
  authorize(ADMIN_CLINICA, VETERINARIO),
  tenantScope,
  validate({ params: veterinarioIdParamsSchema }),
  controller.obtener
);

router.put(
  '/veterinarios/:id',
  authorize(ADMIN_CLINICA, VETERINARIO),
  tenantScope,
  validate({ params: veterinarioIdParamsSchema, body: guardarHorarioSchema }),
  controller.guardar
);

// --- Ruta pública: /api/public/clinicas/:clinicaId/veterinarios/:id/disponibilidad -----------
const publicRouter = Router({ mergeParams: true });
publicRouter.get('/:id/disponibilidad', validate({ params: publicaParamsSchema, query: publicaQuerySchema }), controller.obtenerPublica);

module.exports = router;
module.exports.publicRouter = publicRouter;
