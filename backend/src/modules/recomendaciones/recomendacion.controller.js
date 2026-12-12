'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created, noContent } = require('../../utils/response');
const recomendacionService = require('./recomendacion.service');

// Controladores delgados: el tenant sale SIEMPRE del JWT (req.tenantId, fijado por tenantScope); leen req.validated,
// delegan en el servicio y responden.

const listar = asyncHandler(async (req, res) => {
  const { recomendaciones, meta } = await recomendacionService.listar(req.tenantId, req.user, req.validated.query);
  return ok(res, recomendaciones, 'Recomendaciones obtenidas', meta);
});

const crear = asyncHandler(async (req, res) => {
  const data = await recomendacionService.crear(req.tenantId, req.user, req.validated.body);
  return created(res, data, 'Recomendación creada');
});

const actualizar = asyncHandler(async (req, res) => {
  const data = await recomendacionService.actualizar(req.tenantId, req.user, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Recomendación actualizada');
});

const eliminar = asyncHandler(async (req, res) => {
  await recomendacionService.eliminar(req.tenantId, req.user, req.validated.params.id);
  return noContent(res);
});

const listarPublicas = asyncHandler(async (req, res) => {
  const { recomendaciones, meta } = await recomendacionService.listarPublicas(req.validated.params.clinicaId, req.validated.query);
  return ok(res, recomendaciones, 'Recomendaciones de la clínica', meta);
});

// Consejos de toda la plataforma (sin clínica en la ruta): los más recientes de las clínicas activas.
const listarGenerales = asyncHandler(async (req, res) => {
  const { recomendaciones, meta } = await recomendacionService.listarGenerales(req.validated.query);
  return ok(res, recomendaciones, 'Recomendaciones de las clínicas', meta);
});

module.exports = { listar, crear, actualizar, eliminar, listarPublicas, listarGenerales };
