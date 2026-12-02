'use strict';

/**
 * Rutas del sistema (paths relativos a servers[0] = /api).
 * Código real: src/app.js (GET /api/health).
 */

const { ref, respuestaExito } = require('../utils');

const paths = {
  '/health': {
    get: {
      tags: ['Sistema'],
      summary: 'Comprobar que el servicio está en marcha',
      description:
        'Comprobación de vida. **No consulta la base de datos**, así que responde aunque PostgreSQL esté caído: ' +
        'sirve para monitoreo y balanceadores de carga, no como prueba de que toda la API funciona.\n\n' +
        '**Acceso:** público (no requiere token).',
      operationId: 'comprobarSalud',
      security: [],
      responses: {
        200: respuestaExito(
          'Servicio operativo',
          ref('Health'),
          {
            data: { status: 'ok', uptime: 3725, timestamp: '2026-11-17T14:32:10.512Z' },
            message: 'Servicio operativo',
          }
        ),
      },
    },
  },
};

module.exports = paths;
