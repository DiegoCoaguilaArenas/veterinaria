'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok } = require('../../utils/response');
const pacienteService = require('./paciente.service');
const { LIMITE_PACIENTES } = require('./paciente.rules');

// Controladores delgados: el tenant (clínica del personal) sale de tenantScope (req.tenantId).

const listar = asyncHandler(async (req, res) => {
  const data = await pacienteService.listar(req.tenantId, req.validated.query);
  return ok(res, data, 'Pacientes obtenidos', { total: data.length, limite: LIMITE_PACIENTES });
});

const buscar = asyncHandler(async (req, res) => {
  const data = await pacienteService.buscarPorEmail(req.tenantId, req.validated.query.email);
  return ok(res, data, 'Paciente encontrado');
});

module.exports = { listar, buscar };
