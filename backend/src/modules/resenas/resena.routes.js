'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./resena.controller');
const {
  crearResenaSchema,
  actualizarResenaSchema,
  listarResenasQuerySchema,
  popularesQuerySchema,
  idParamsSchema,
  clinicaIdParamsSchema,
} = require('./resena.schema');

// --- Autenticadas, solo CLIENTE (global, sin clínica): /api/resenas -------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> validate. authorize va ANTES que validate (403 antes que 400/404).
const router = Router();
router.use(authenticate);
router.post('/', authorize(ROLES.CLIENTE), validate({ body: crearResenaSchema }), controller.crear);
router.get('/mias', authorize(ROLES.CLIENTE), controller.listarMias);
router.patch('/:id', authorize(ROLES.CLIENTE), validate({ params: idParamsSchema, body: actualizarResenaSchema }), controller.actualizar);
router.delete('/:id', authorize(ROLES.CLIENTE), validate({ params: idParamsSchema }), controller.eliminar);

// --- Públicas ---------------------------------------------------------------------------------------
const publicRouter = Router({ mergeParams: true });
publicRouter.get('/', validate({ params: clinicaIdParamsSchema, query: listarResenasQuerySchema }), controller.listarPublicas);

const popularesRouter = Router();
popularesRouter.get('/', validate({ query: popularesQuerySchema }), controller.populares);

module.exports = router;
module.exports.publicRouter = publicRouter;
module.exports.popularesRouter = popularesRouter;
