'use strict';

/**
 * datos2.js — cifras de las secciones 8 a 14 tras las «mejoras v2» (medidas el 21-11-2026).
 *
 * Toma de datos.js (fuente única mantenida por otro agente) todo lo que ya existe allí y solo define aquí lo que
 * datos.js no tiene: las 27 mutaciones documentadas de la primera versión, los códigos de error, los umbrales de
 * seguridad y el tamaño del bloque de la agenda. Así, una cifra se corrige en un solo sitio.
 */

const d = require('./datos');

const FECHA = d.FECHA_MEDICION;

// Backend (npx jest, 28-11-2026): 68 suites / 8469 pruebas; cobertura 100 / 99,4 / 100 / 100.
const backend = {
  suites: d.backend.suites,
  tests: d.backend.tests,
  cobertura: d.backend.cobertura,
  umbralGlobal: d.backend.umbralGlobal,
  eslintAvisos: d.backend.lintAvisos,
};

// Pruebas contra PostgreSQL 16 real (tests/db): 9 suites / 80 pruebas ejecutadas, todas correctas (7 / 59 el 26-11; 9 / 80 el 27-11; también en el CI de GitHub el 1-12).
const db = { suites: d.backend.testsDb.suites, tests: d.backend.testsDb.tests };

const ch = d.frontend.chunksNuevos;
const frontend = {
  archivosTest: d.frontend.archivosTest,
  tests: d.frontend.tests,
  lintAvisos: d.frontend.lintAvisos,
  buildAvisos: d.frontend.buildAvisos,
  chunkInicialKbGzip: d.frontend.chunkInicialKbGzip,
  desglose: d.frontend.desglose,
  chatKbGzip: d.frontend.chatKbGzip,
  fullcalendarKbGzip: d.frontend.fullcalendarKbGzip,
  chunks: {
    clasica: ch.fichaClasica,
    editorial: ch.fichaEditorial,
    mosaico: ch.fichaMosaico,
    solicitudes: ch.solicitudes,
    buscador: ch.buscador,
    marca: ch.marca,
    agenda: d.frontend.chunksNuevos.agenda, // vite build, 28-11-2026 (calendario compacto)
    ...d.frontend.chunksTienda,
    ...d.frontend.chunksHorarios,
  },
};

const newman = { requests: d.newman.requests, fallos: d.newman.fallos, chatComprobaciones: d.newman.chatComprobaciones };

// Mutaciones manuales: 27 documentadas en backend/tests/README.md + las de las fases v2 (copias por fase).
const mv2 = d.backend.mutaciones;
const mutaciones = {
  documentadas: 27,
  v2: { f2a: mv2.f2a, f2b: mv2.f2b, f2c: mv2.f2c, endurecimiento: mv2.endurecimiento },
  v2Total: mv2.total,
  modulosNuevos: d.backend.mutacionesModulosNuevos,
};
mutaciones.total = mutaciones.documentadas + mutaciones.v2Total + mutaciones.modulosNuevos;

const bd = { modelos: d.bd.modelos, enums: d.bd.enums };

// Spec OpenAPI real (script contra crearEspecificacion): 96 operaciones, 70 rutas, 17 públicas, 18 módulos, 74 códigos de error.
const openapi = {
  version: d.openapi.version,
  operaciones: d.openapi.operaciones,
  paths: d.openapi.paths,
  publicas: d.openapi.publicas,
  restringidasPorRol: d.openapi.restringidasPorRol,
  cualquierAutenticado: d.openapi.cualquierAutenticado,
  protegidas: d.openapi.protegidas,
  tags: d.openapi.tags,
  codigosError: 74, // CATALOGO_ERRORES de backend/src/docs/openapi/errores.js
  nuevasOperaciones: 11,
  nuevasOperacionesTienda: d.ext.operacionesNuevas,
  nuevasOperacionesHorarios: d.ext2.operacionesNuevas,
};

// Reglas de negocio y seguridad (constantes reales de env.js, cita.rules.js, subirArchivo.js).
const reglas = {
  ...d.reglas,
  motivoRechazoMin: 5,
  motivoRechazoMax: 500,
  maxEspecialidades: 5,
  etiquetas: 18,
  limiteSolicitudes: 200,
  logoMaxMiB: 1,
  loginMaxIntentos: 5,
  loginVentanaMin: 15,
  registroMultiplicador: 3,
  jwtExpiraPorDefecto: '8h',
};

module.exports = { FECHA, backend, db, bd, frontend, newman, mutaciones, openapi, reglas };
