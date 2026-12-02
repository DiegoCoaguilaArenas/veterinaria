'use strict';

/**
 * datos-hito1.js — cifras del sistema base el 19-11-2026, ANTES de implementar las mejoras v2.
 *
 * El documento de la sesión 2 (Hito 1) es una propuesta de diseño: sus tablas de «lo existente» deben
 * mostrar el estado de esa fecha, no el actual. `../datos.js` se actualiza con cada medición (hoy 53
 * operaciones, 8 entidades…), así que aquí se congelan SOLO los valores que cambiaron; el resto se hereda.
 * Para las cifras vigentes (nota de actualización) se usa `../datos` directamente.
 */

const d = require('../datos');

module.exports = {
  ...d,
  FECHA_MEDICION: '19-11-2026',
  backend: { ...d.backend, suites: 35, tests: 4885 },
  frontend: { ...d.frontend, archivosTest: 77, tests: 1038, chunkInicialKbGzip: 94 },
  newman: { ...d.newman, requests: 270 },
  openapi: { ...d.openapi, operaciones: 42, publicas: 7, tags: 10 },
  bd: { ...d.bd, modelos: 6, enums: 4 },
};
