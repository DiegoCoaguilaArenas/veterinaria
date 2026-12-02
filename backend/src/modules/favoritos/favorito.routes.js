'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./favorito.controller');
const { clinicaIdParamsSchema } = require('./favorito.schema');

const { CLIENTE } = ROLES;

// --- /api/favoritos ----------------------------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> validate. Los favoritos son del CLIENTE y no pertenecen a una
// clínica (sin tenantScope): el cliente sale del JWT.
const router = Router();
router.use(authenticate);

router.get('/', authorize(CLIENTE), controller.listar);
router.post('/:clinicaId', authorize(CLIENTE), validate({ params: clinicaIdParamsSchema }), controller.agregar);
router.delete('/:clinicaId', authorize(CLIENTE), validate({ params: clinicaIdParamsSchema }), controller.quitar);

module.exports = router;
