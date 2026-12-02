'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created } = require('../../utils/response');
const veterinarioService = require('./veterinario.service');

// Controladores delgados: el tenant sale SIEMPRE del JWT (req.tenantId, fijado por tenantScope);
// leen req.validated, delegan en el servicio y responden.

const listar = asyncHandler(async (req, res) => {
  const data = await veterinarioService.listar(req.tenantId);
  return ok(res, data, 'Veterinarios obtenidos', { total: data.length });
});

const obtener = asyncHandler(async (req, res) => {
  const data = await veterinarioService.obtener(req.tenantId, req.validated.params.id);
  return ok(res, data, 'Veterinario obtenido');
});

const crear = asyncHandler(async (req, res) => {
  const data = await veterinarioService.crear(req.tenantId, req.validated.body);
  return created(res, data, 'Veterinario creado');
});

const actualizar = asyncHandler(async (req, res) => {
  const data = await veterinarioService.actualizar(req.tenantId, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Veterinario actualizado');
});

const cambiarEstado = asyncHandler(async (req, res) => {
  const { activo } = req.validated.body;
  const data = await veterinarioService.cambiarEstado(req.tenantId, req.validated.params.id, activo);
  return ok(res, data, activo ? 'Veterinario activado' : 'Veterinario desactivado');
});

module.exports = { listar, obtener, crear, actualizar, cambiarEstado };
