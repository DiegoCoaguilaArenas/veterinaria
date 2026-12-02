'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./mascota.controller');
const { crearMascotaSchema, actualizarMascotaSchema, idParamsSchema } = require('./mascota.schema');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;

// --- /api/mascotas ------------------------------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> validate. Las mascotas no pertenecen a
// una clínica sino a su dueño (CLIENTE), así que no hay tenantScope: el dueño sale del JWT.
const router = Router();
router.use(authenticate);

// CRUD del dueño: solo CLIENTE y solo sobre sus propias mascotas.
router.get('/', authorize(CLIENTE), controller.listar);

router.post('/', authorize(CLIENTE), validate({ body: crearMascotaSchema }), controller.crear);

// Ruta mixta (como citas): el personal la lee si la mascota tiene alguna cita en su clínica.
router.get(
  '/:id',
  authorize(CLIENTE, ADMIN_CLINICA, VETERINARIO),
  validate({ params: idParamsSchema }),
  controller.obtener
);

router.put(
  '/:id',
  authorize(CLIENTE),
  validate({ params: idParamsSchema, body: actualizarMascotaSchema }),
  controller.actualizar
);

router.delete('/:id', authorize(CLIENTE), validate({ params: idParamsSchema }), controller.eliminar);

module.exports = router;
