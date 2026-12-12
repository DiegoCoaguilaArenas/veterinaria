'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./recomendacion.controller');
const {
  crearRecomendacionSchema,
  actualizarRecomendacionSchema,
  listarRecomendacionesQuerySchema,
  listarRecomendacionesPublicasQuerySchema,
  idParamsSchema,
  clinicaIdParamsSchema,
} = require('./recomendacion.schema');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;
const PERSONAL = [ADMIN_CLINICA, VETERINARIO];

// --- Rutas autenticadas: /api/recomendaciones -------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> tenantScope (clínica) -> validate. authorize va SIEMPRE antes
// que validate: un rol no permitido recibe 403, nunca 400/404. Quién puede modificar cada una lo decide el servicio.
const router = Router();
router.use(authenticate);

router.get('/', authorize(...PERSONAL), tenantScope, validate({ query: listarRecomendacionesQuerySchema }), controller.listar);
router.post('/', authorize(...PERSONAL), tenantScope, validate({ body: crearRecomendacionSchema }), controller.crear);
router.patch(
  '/:id',
  authorize(...PERSONAL),
  tenantScope,
  validate({ params: idParamsSchema, body: actualizarRecomendacionSchema }),
  controller.actualizar
);
router.delete('/:id', authorize(...PERSONAL), tenantScope, validate({ params: idParamsSchema }), controller.eliminar);

// --- Ruta pública: /api/public/clinicas/:clinicaId/recomendaciones -----------
const publicRouter = Router({ mergeParams: true });
publicRouter.get(
  '/',
  validate({ params: clinicaIdParamsSchema, query: listarRecomendacionesPublicasQuerySchema }),
  controller.listarPublicas
);


// --- Ruta pública general: /api/public/recomendaciones (consejos de todas las clínicas activas) ---
const generalRouter = Router();
generalRouter.get('/', validate({ query: listarRecomendacionesPublicasQuerySchema }), controller.listarGenerales);

module.exports = router;
module.exports.publicRouter = publicRouter;
module.exports.generalRouter = generalRouter;
