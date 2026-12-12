'use strict';

const { Router } = require('express');
const validate = require('../../middlewares/validate');
const controller = require('./clinica.controller');
const {
  cercanasQuerySchema,
  buscarQuerySchema,
  slugParamsSchema,
  clinicaIdParamsSchema,
  listarClinicasPublicasQuerySchema,
} = require('./clinica.schema');

// --- Rutas públicas (sin autenticación): /api/public/clinicas ---------------
// El orden importa: '/cercanas' y '/buscar' van antes de '/:slug' (por eso "cercanas" y "buscar" son slugs reservados).
// '/:slug' solo casa con un segmento, así que no choca con '/:clinicaId/veterinarios' ni con
// '/:clinicaId/servicios' (montado antes, en routes/index.js).
const router = Router();

router.get('/', validate({ query: listarClinicasPublicasQuerySchema }), controller.listarPublicas);
router.get('/cercanas', validate({ query: cercanasQuerySchema }), controller.cercanas);
router.get('/buscar', validate({ query: buscarQuerySchema }), controller.buscar);
router.get('/:slug', validate({ params: slugParamsSchema }), controller.obtenerPorSlug);
router.get('/:clinicaId/veterinarios', validate({ params: clinicaIdParamsSchema }), controller.listarVeterinarios);
// Logo subido (binario): dos segmentos, así que tampoco choca con '/cercanas', '/buscar' ni '/:slug'.
router.get('/:clinicaId/logo', validate({ params: clinicaIdParamsSchema }), controller.obtenerLogo);

// --- Catálogo de etiquetas: /api/public/etiquetas ---------------------------
const etiquetasRouter = Router();
etiquetasRouter.get('/', controller.listarEtiquetas);

module.exports = router;
module.exports.etiquetasRouter = etiquetasRouter;
