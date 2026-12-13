'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./plataforma.controller');
const {
  crearInvitacionSchema,
  estadoUsuarioSchema,
  aceptarInvitacionSchema,
  idParamsSchema,
  tokenParamsSchema,
} = require('./plataforma.schema');

// --- Autenticadas, solo SUPER_ADMIN (global, sin tenantScope): /api/plataforma -----------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> validate. authorize va ANTES que validate (403 antes que 400/404).
const router = Router();
router.use(authenticate);
router.get('/usuarios', authorize(ROLES.SUPER_ADMIN), controller.listar);
router.patch(
  '/usuarios/:id/estado',
  authorize(ROLES.SUPER_ADMIN),
  validate({ params: idParamsSchema, body: estadoUsuarioSchema }),
  controller.cambiarEstado
);
router.post('/invitaciones', authorize(ROLES.SUPER_ADMIN), validate({ body: crearInvitacionSchema }), controller.invitar);
router.delete('/invitaciones/:id', authorize(ROLES.SUPER_ADMIN), validate({ params: idParamsSchema }), controller.revocar);

// --- Públicas: /api/public/invitaciones/:token -------------------------------------------------------------
const publicRouter = Router();
publicRouter.get('/:token', validate({ params: tokenParamsSchema }), controller.consultar);
publicRouter.post('/:token/aceptar', validate({ params: tokenParamsSchema, body: aceptarInvitacionSchema }), controller.aceptar);

module.exports = router;
module.exports.publicRouter = publicRouter;
