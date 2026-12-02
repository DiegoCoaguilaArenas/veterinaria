'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { subirFotoAdopcion } = require('../../middlewares/subirArchivo');
const { ROLES } = require('../../constants/roles');
const controller = require('./adopcion.controller');
const {
  crearAdopcionSchema,
  actualizarAdopcionSchema,
  ordenFotosSchema,
  listarAdopcionesQuerySchema,
  listarAdopcionesPublicasQuerySchema,
  idParamsSchema,
  fotoParamsSchema,
} = require('./adopcion.schema');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;
const PERSONAL = [ADMIN_CLINICA, VETERINARIO]; // el veterinario conoce la salud del animal: también publica

// --- Rutas autenticadas: /api/adopciones --------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> tenantScope (clínica) -> validate.
// authorize va SIEMPRE antes que validate: un rol no permitido recibe 403, nunca 400/404.
const router = Router();
router.use(authenticate);

router.get('/', authorize(...PERSONAL), tenantScope, validate({ query: listarAdopcionesQuerySchema }), controller.listar);
router.post('/', authorize(...PERSONAL), tenantScope, validate({ body: crearAdopcionSchema }), controller.crear);

router.get('/:id', authorize(...PERSONAL), tenantScope, validate({ params: idParamsSchema }), controller.obtener);
router.patch(
  '/:id',
  authorize(...PERSONAL),
  tenantScope,
  validate({ params: idParamsSchema, body: actualizarAdopcionSchema }),
  controller.actualizar
);
router.delete('/:id', authorize(...PERSONAL), tenantScope, validate({ params: idParamsSchema }), controller.eliminar);

// Fotos. subirFotoAdopcion (multipart, campo `foto`) va DESPUÉS de authorize/tenantScope/validate: el cuerpo de quien
// no tiene permiso nunca se procesa. IMPORTANTE: '/:id/fotos/orden' (PUT) y '/:id/fotos/:fotoId' (DELETE) tienen métodos
// distintos, así que no chocan.
router.post(
  '/:id/fotos',
  authorize(...PERSONAL),
  tenantScope,
  validate({ params: idParamsSchema }),
  subirFotoAdopcion(),
  controller.subirFoto
);
router.put(
  '/:id/fotos/orden',
  authorize(...PERSONAL),
  tenantScope,
  validate({ params: idParamsSchema, body: ordenFotosSchema }),
  controller.ordenarFotos
);
router.delete(
  '/:id/fotos/:fotoId',
  authorize(...PERSONAL),
  tenantScope,
  validate({ params: fotoParamsSchema }),
  controller.eliminarFoto
);

// --- Rutas públicas: /api/public/adopciones -------------------------------------
const publicRouter = Router();
publicRouter.get('/', validate({ query: listarAdopcionesPublicasQuerySchema }), controller.listarPublicas);
publicRouter.get('/:id', validate({ params: idParamsSchema }), controller.obtenerPublica);
publicRouter.get('/:id/fotos/:fotoId', validate({ params: fotoParamsSchema }), controller.obtenerFotoPublica);

module.exports = router;
module.exports.publicRouter = publicRouter;
