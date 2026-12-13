'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./inicio.controller');
const {
  crearBannerSchema,
  actualizarBannerSchema,
  destacadasSchema,
  destacadasPublicasQuerySchema,
  idParamsSchema,
} = require('./inicio.schema');

// El contenido del inicio es global (sin clínica): lo gestionan el SUPER_ADMIN y el EDITOR_CONTENIDO, sin tenantScope.
// Orden de middlewares: authenticate -> authorize (rol) -> validate. authorize va ANTES que validate (403 antes que 400/404).
const { SUPER_ADMIN, EDITOR_CONTENIDO } = ROLES;
const GESTION = [SUPER_ADMIN, EDITOR_CONTENIDO];

// --- /api/banners ---------------------------------------------------------------------------
const bannersRouter = Router();
bannersRouter.use(authenticate);
bannersRouter.get('/', authorize(...GESTION), controller.bannersListar);
bannersRouter.post('/', authorize(...GESTION), validate({ body: crearBannerSchema }), controller.bannersCrear);
bannersRouter.patch(
  '/:id',
  authorize(...GESTION),
  validate({ params: idParamsSchema, body: actualizarBannerSchema }),
  controller.bannersActualizar
);
bannersRouter.delete('/:id', authorize(...GESTION), validate({ params: idParamsSchema }), controller.bannersEliminar);

// --- /api/destacados/clinicas -----------------------------------------------------------------
const destacadosRouter = Router();
destacadosRouter.use(authenticate);
destacadosRouter.get('/', authorize(...GESTION), controller.destacadasListar);
destacadosRouter.put('/', authorize(...GESTION), validate({ body: destacadasSchema }), controller.destacadasGuardar);

// --- Públicas ---------------------------------------------------------------------------------
const publicBannersRouter = Router();
publicBannersRouter.get('/', controller.bannersPublicos);

const publicDestacadasRouter = Router();
publicDestacadasRouter.get('/', validate({ query: destacadasPublicasQuerySchema }), controller.destacadasPublicas);

module.exports = {
  bannersRouter,
  destacadosRouter,
  publicBannersRouter,
  publicDestacadasRouter,
  GESTION,
};
