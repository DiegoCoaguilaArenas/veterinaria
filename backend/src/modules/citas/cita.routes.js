'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { ROLES } = require('../../constants/roles');
const controller = require('./cita.controller');
const {
  crearCitaSchema,
  listarCitasQuerySchema,
  listarSolicitudesQuerySchema,
  cambiarEstadoSchema,
  idParamsSchema,
} = require('./cita.schema');

const { ADMIN_CLINICA, VETERINARIO, CLIENTE } = ROLES;

const router = Router();
router.use(authenticate);

// Rutas mixtas: no usan tenantScope (el CLIENTE y el SUPER_ADMIN no tienen clínica);
// el servicio resuelve el tenant según el rol de req.user.
// CLIENTE envía una solicitud (PENDIENTE); ADMIN_CLINICA y VETERINARIO programan una cita CONFIRMADA.
router.post(
  '/',
  authorize(CLIENTE, ADMIN_CLINICA, VETERINARIO),
  validate({ body: crearCitaSchema }),
  controller.crear
);

router.get('/', validate({ query: listarCitasQuerySchema }), controller.listar);

// Bandeja de solicitudes del personal. IMPORTANTE: estas rutas van ANTES de '/:id'; si no, Express
// interpretaría "solicitudes" como un id de cita y respondería 400 por UUID inválido.
router.get(
  '/solicitudes',
  authorize(ADMIN_CLINICA, VETERINARIO),
  tenantScope,
  validate({ query: listarSolicitudesQuerySchema }),
  controller.listarSolicitudes
);

router.get('/solicitudes/resumen', authorize(ADMIN_CLINICA, VETERINARIO), tenantScope, controller.resumenSolicitudes);

router.get('/:id', validate({ params: idParamsSchema }), controller.obtener);

router.patch(
  '/:id/estado',
  authorize(CLIENTE, ADMIN_CLINICA, VETERINARIO),
  validate({ params: idParamsSchema, body: cambiarEstadoSchema }),
  controller.cambiarEstado
);

// Solo el veterinario asignado marca una solicitud como leída (el ADMIN_CLINICA no).
router.patch('/:id/leida', authorize(VETERINARIO), tenantScope, validate({ params: idParamsSchema }), controller.marcarLeida);

// Solo el veterinario (de una clínica): aquí sí hay tenant.
router.post(
  '/:id/iniciar-virtual',
  authorize(VETERINARIO),
  tenantScope,
  validate({ params: idParamsSchema }),
  controller.iniciarVirtual
);

module.exports = router;
