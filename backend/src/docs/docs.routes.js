'use strict';

/**
 * Documentación de la API, montada en app.js bajo /api SOLO si DOCS_ENABLED:
 *   GET /api/docs.json   especificación OpenAPI cruda (sin envoltorio { success, data }),
 *                        pensada para importar en Postman u otras herramientas.
 *   GET /api/docs        Swagger UI (sirve sus propios estáticos bajo /api/docs/*).
 *
 * El documento se construye UNA sola vez al cargar este módulo.
 *
 * Se usa swaggerUi.serveFiles (con el spec) y no swaggerUi.serve: `serve` comparte estado global
 * entre todas las apps del proceso y los tests crean varias apps de Express con jest.isolateModules.
 */

const { Router } = require('express');
const swaggerUi = require('swagger-ui-express');
const env = require('../config/env');
const { crearEspecificacion } = require('./openapi');

const spec = crearEspecificacion({ serverUrl: env.DOCS_SERVER_URL });

const opcionesUi = {
  customSiteTitle: 'Clinipet API — Docs',
  swaggerOptions: {
    persistAuthorization: true, // conserva el token al recargar la página
    docExpansion: 'list', // grupos desplegados, operaciones plegadas
    displayRequestDuration: true,
    filter: true, // caja de búsqueda por tag
  },
};

const router = Router();

router.get('/docs.json', (_req, res) => res.json(spec));
router.use('/docs', swaggerUi.serveFiles(spec, opcionesUi), swaggerUi.setup(spec, opcionesUi));

module.exports = router;
