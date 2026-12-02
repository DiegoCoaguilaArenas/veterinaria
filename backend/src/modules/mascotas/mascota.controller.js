'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created, noContent } = require('../../utils/response');
const mascotaService = require('./mascota.service');

// Controladores delgados: el dueño (usuarioId) sale SIEMPRE del JWT (req.user.id); leen
// req.validated, delegan en el servicio y responden.

const listar = asyncHandler(async (req, res) => {
  const data = await mascotaService.listar(req.user.id);
  return ok(res, data, 'Mascotas obtenidas');
});

const obtener = asyncHandler(async (req, res) => {
  const data = await mascotaService.obtener(req.user, req.validated.params.id);
  return ok(res, data, 'Mascota obtenida');
});

const crear = asyncHandler(async (req, res) => {
  const data = await mascotaService.crear(req.user.id, req.validated.body);
  return created(res, data, 'Mascota creada');
});

const actualizar = asyncHandler(async (req, res) => {
  const data = await mascotaService.actualizar(req.user.id, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Mascota actualizada');
});

const eliminar = asyncHandler(async (req, res) => {
  await mascotaService.eliminar(req.user.id, req.validated.params.id);
  return noContent(res);
});

module.exports = { listar, obtener, crear, actualizar, eliminar };
