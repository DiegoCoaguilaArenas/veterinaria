'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, noContent } = require('../../utils/response');
const favoritoService = require('./favorito.service');

// Controladores delgados: el cliente sale SIEMPRE del JWT (req.user.id); leen req.validated, delegan y responden.

const listar = asyncHandler(async (req, res) => {
  const data = await favoritoService.listar(req.user.id);
  return ok(res, data, 'Clínicas favoritas obtenidas');
});

const agregar = asyncHandler(async (req, res) => {
  const data = await favoritoService.agregar(req.user.id, req.validated.params.clinicaId);
  return ok(res, data, 'Clínica marcada como favorita');
});

const quitar = asyncHandler(async (req, res) => {
  await favoritoService.quitar(req.user.id, req.validated.params.clinicaId);
  return noContent(res);
});

module.exports = { listar, agregar, quitar };
