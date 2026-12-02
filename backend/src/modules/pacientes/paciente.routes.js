'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./paciente.controller');
const { listarPacientesQuerySchema, buscarPacienteQuerySchema } = require('./paciente.schema');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;

// --- /api/pacientes -----------------------------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> tenantScope -> validate. Solo el personal
// de una clínica; un CLIENTE o el SUPER_ADMIN reciben 403 ROL_NO_PERMITIDO.
const router = Router();
router.use(authenticate, authorize(ADMIN_CLINICA, VETERINARIO), tenantScope);

router.get('/', validate({ query: listarPacientesQuerySchema }), controller.listar);

router.get('/buscar', validate({ query: buscarPacienteQuerySchema }), controller.buscar);

module.exports = router;
