'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./ficha.controller');
const { guardarFichaSchema, clinicaIdParamsSchema, idParamsSchema } = require('./ficha.schema');

// --- Autenticadas, solo SUPER_ADMIN: /api/clinicas/:id/ficha-informativa (sin tenantScope: opera sobre cualquier clínica) ---
const router = Router({ mergeParams: true });
router.use(authenticate);
router.get('/', authorize(ROLES.SUPER_ADMIN), validate({ params: idParamsSchema }), controller.obtenerAdmin);
router.put('/', authorize(ROLES.SUPER_ADMIN), validate({ params: idParamsSchema, body: guardarFichaSchema }), controller.guardar);

// --- Pública: /api/public/clinicas/:clinicaId/ficha-informativa (solo clínicas ACTIVAS) ---
const publicRouter = Router({ mergeParams: true });
publicRouter.get('/', validate({ params: clinicaIdParamsSchema }), controller.obtenerPublica);

module.exports = router;
module.exports.publicRouter = publicRouter;
