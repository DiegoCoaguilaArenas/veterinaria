'use strict';

const { Router } = require('express');
const authenticate = require('../../middlewares/authenticate');
const authorize = require('../../middlewares/authorize');
const tenantScope = require('../../middlewares/tenantScope');
const validate = require('../../middlewares/validate');
const { subirImagenProducto } = require('../../middlewares/subirArchivo');
const { ROLES } = require('../../constants/roles');
const controller = require('./producto.controller');
const {
  crearProductoSchema,
  actualizarProductoSchema,
  reemplazarProductoSchema,
  listarProductosQuerySchema,
  listarProductosPublicosQuerySchema,
  idParamsSchema,
  clinicaIdParamsSchema,
  imagenPublicaParamsSchema,
} = require('./producto.schema');

const { ADMIN_CLINICA, VETERINARIO } = ROLES;

// --- Rutas autenticadas: /api/productos -------------------------------------
// Orden de middlewares: authenticate -> authorize (rol) -> tenantScope (clínica) -> validate.
// authorize va SIEMPRE antes que validate: un rol no permitido recibe 403, nunca 400/404.
const router = Router();
router.use(authenticate);

// Lectura: el personal de la clínica (el VETERINARIO solo consulta).
router.get(
  '/',
  authorize(ADMIN_CLINICA, VETERINARIO),
  tenantScope,
  validate({ query: listarProductosQuerySchema }),
  controller.listar
);

router.get('/:id', authorize(ADMIN_CLINICA, VETERINARIO), tenantScope, validate({ params: idParamsSchema }), controller.obtener);

// Escritura: solo ADMIN_CLINICA, siempre sobre su propia clínica.
router.post('/', authorize(ADMIN_CLINICA), tenantScope, validate({ body: crearProductoSchema }), controller.crear);

router.put(
  '/:id',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema, body: reemplazarProductoSchema }),
  controller.reemplazar
);

router.patch(
  '/:id',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema, body: actualizarProductoSchema }),
  controller.actualizar
);

router.delete('/:id', authorize(ADMIN_CLINICA), tenantScope, validate({ params: idParamsSchema }), controller.eliminar);

// Imagen: multipart (campo `imagen`). subirImagenProducto va DESPUÉS de authenticate/authorize/tenantScope/validate: el
// cuerpo de quien no tiene permiso nunca se procesa. Sus errores salen del middleware.
router.post(
  '/:id/imagen',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema }),
  subirImagenProducto(),
  controller.subirImagen
);

router.delete(
  '/:id/imagen',
  authorize(ADMIN_CLINICA),
  tenantScope,
  validate({ params: idParamsSchema }),
  controller.eliminarImagen
);

// --- Rutas públicas: /api/public/clinicas/:clinicaId/productos ---------------
const publicRouter = Router({ mergeParams: true });
publicRouter.get(
  '/',
  validate({ params: clinicaIdParamsSchema, query: listarProductosPublicosQuerySchema }),
  controller.listarPublicos
);
publicRouter.get('/:id/imagen', validate({ params: imagenPublicaParamsSchema }), controller.obtenerImagenPublica);


// --- Rutas públicas generales: /api/public/productos (tienda de todas las clínicas activas) ---
const generalRouter = Router();
generalRouter.get('/', validate({ query: listarProductosPublicosQuerySchema }), controller.listarGeneralesPublicos);
generalRouter.get('/:id', validate({ params: idParamsSchema }), controller.obtenerPublico);

module.exports = router;
module.exports.publicRouter = publicRouter;
module.exports.generalRouter = generalRouter;
