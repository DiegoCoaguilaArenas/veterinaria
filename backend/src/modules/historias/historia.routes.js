'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./historia.controller');
const { historiaSchema, idParamsSchema } = require('./historia.schema');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;

// /api/citas/:id/historia (este router) y /api/mascotas/:id/historial (mascotaRouter).
// mergeParams para ver el :id del montaje. Orden de middlewares: authenticate -> authorize (rol) ->
// tenantScope (solo escritura) -> validate. SUPER_ADMIN queda fuera de todo: son datos sensibles.
const router = Router({ mergeParams: true });
router.use(authenticate);

// Lectura mixta: el servicio resuelve el alcance según el rol (el CLIENTE solo con la cita COMPLETADA).
router.get('/', authorize(ADMIN_CLINICA, VETERINARIO, CLIENTE), validate({ params: idParamsSchema }), controller.obtener);

// Escritura: solo el veterinario (de una clínica); el servicio comprueba que sea el asignado.
router.post(
  '/',
  authorize(VETERINARIO),
  tenantScope,
  validate({ params: idParamsSchema, body: historiaSchema }),
  controller.crear
);

router.put(
  '/',
  authorize(VETERINARIO),
  tenantScope,
  validate({ params: idParamsSchema, body: historiaSchema }),
  controller.actualizar
);

const mascotaRouter = Router({ mergeParams: true });
mascotaRouter.use(authenticate);

mascotaRouter.get(
  '/',
  authorize(ADMIN_CLINICA, VETERINARIO, CLIENTE),
  validate({ params: idParamsSchema }),
  controller.historialMascota
);

module.exports = router;
module.exports.mascotaRouter = mascotaRouter;
