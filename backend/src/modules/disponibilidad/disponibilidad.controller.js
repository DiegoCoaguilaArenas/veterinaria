'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok } = require('../../utils/response');
const disponibilidadService = require('./disponibilidad.service');

// Controladores delgados: el tenant sale SIEMPRE del JWT (req.user.clinicaId, comprobado por tenantScope);
// leen req.validated, delegan en el servicio y responden.

const obtener = asyncHandler(async (req, res) => {
  const data = await disponibilidadService.obtener(req.user, req.validated.params.id);
  return ok(res, data, 'Horario obtenido');
});

const guardar = asyncHandler(async (req, res) => {
  const data = await disponibilidadService.guardar(req.user, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Horario guardado');
});

const obtenerPublica = asyncHandler(async (req, res) => {
  const { clinicaId, id } = req.validated.params;
  const data = await disponibilidadService.disponibilidadPublica(clinicaId, id, req.validated.query.fecha);
  return ok(res, data, 'Disponibilidad obtenida');
});

module.exports = { obtener, guardar, obtenerPublica };
