'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created } = require('../../utils/response');
const historiaService = require('./historia.service');

// Controladores delgados. La lectura es mixta (varios roles): el servicio recibe req.user y resuelve
// el alcance. POST/PUT son solo del veterinario: el tenant sale de tenantScope (req.tenantId).

const obtener = asyncHandler(async (req, res) => {
  const data = await historiaService.obtener(req.user, req.validated.params.id);
  return ok(res, data, 'Historia clínica obtenida');
});

const crear = asyncHandler(async (req, res) => {
  const data = await historiaService.crear(req.tenantId, req.user, req.validated.params.id, req.validated.body);
  return created(res, data, 'Historia clínica registrada');
});

const actualizar = asyncHandler(async (req, res) => {
  const data = await historiaService.actualizar(req.tenantId, req.user, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Historia clínica actualizada');
});

const historialMascota = asyncHandler(async (req, res) => {
  const data = await historiaService.historialMascota(req.user, req.validated.params.id);
  return ok(res, data, 'Historial clínico obtenido', { total: data.length });
});

module.exports = { obtener, crear, actualizar, historialMascota };
