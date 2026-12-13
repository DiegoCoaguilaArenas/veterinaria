'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok } = require('../../utils/response');
const fichaService = require('./ficha.service');

const obtenerPublica = asyncHandler(async (req, res) => {
  const data = await fichaService.obtener(req.validated.params.clinicaId, { soloActivas: true });
  return ok(res, data, 'Ficha informativa de la clínica');
});

const obtenerAdmin = asyncHandler(async (req, res) => {
  const data = await fichaService.obtener(req.validated.params.id, { soloActivas: false });
  return ok(res, data, 'Ficha informativa de la clínica');
});

const guardar = asyncHandler(async (req, res) => {
  const data = await fichaService.guardar(req.validated.params.id, req.validated.body);
  return ok(res, data, 'Ficha informativa guardada');
});

module.exports = { obtenerPublica, obtenerAdmin, guardar };
