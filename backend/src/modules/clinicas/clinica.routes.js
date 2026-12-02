'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { subirLogo } = require('../../middlewares/subirArchivo');
const { ROLES } = require('../../constants/roles');
const controller = require('./clinica.controller');
const {
  marcaSchema,
  especialidadesSchema,
  crearClinicaSchema,
  estadoClinicaSchema,
  listarClinicasQuerySchema,
  idParamsSchema,
} = require('./clinica.schema');

const { SUPER_ADMIN, ADMIN_CLINICA, VETERINARIO } = ROLES;

// --- Rutas autenticadas: /api/clinicas ---------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> tenantScope (clínica) -> validate.
// authorize va SIEMPRE antes que validate: un rol no permitido recibe 403, nunca 400/404.
const router = Router();
router.use(authenticate);

// Personal de la clínica: el tenant sale del JWT (la URL no lleva id).
router.get('/mia', authorize(ADMIN_CLINICA, VETERINARIO), tenantScope, controller.obtenerMia);

router.put(
  '/mia/marca',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ body: marcaSchema }),
  controller.actualizarMarca
);

// Logo: multipart (campo `logo`). subirLogo va DESPUÉS de authenticate/authorize/tenantScope: el cuerpo de quien no
// tiene permiso nunca se procesa. La subida no usa validate (no hay body JSON); sus errores salen del middleware.
router.post('/mia/logo', authorize(ADMIN_CLINICA), tenantScope, subirLogo(), controller.subirLogo);
router.delete('/mia/logo', authorize(ADMIN_CLINICA), tenantScope, controller.eliminarLogo);

router.put(
  '/mia/especialidades',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ body: especialidadesSchema }),
  controller.actualizarEspecialidades
);

// SUPER_ADMIN: operan de forma global (sin tenantScope).
router.get('/', authorize(SUPER_ADMIN), validate({ query: listarClinicasQuerySchema }), controller.listar);

router.post('/', authorize(SUPER_ADMIN), validate({ body: crearClinicaSchema }), controller.crear);

router.patch(
  '/:id/estado',
  authorize(SUPER_ADMIN),
  validate({ params: idParamsSchema, body: estadoClinicaSchema }),
  controller.cambiarEstado
);

module.exports = router;
