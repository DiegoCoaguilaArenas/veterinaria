'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created } = require('../../utils/response');
const solicitudService = require('./solicitudAdopcion.service');

// Controladores delgados. Las rutas son mixtas (CLIENTE y personal): el servicio resuelve el alcance según el rol de req.user.

const crear = asyncHandler(async (req, res) => {
  const data = await solicitudService.crear(req.user, req.validated.params.id, req.validated.body);
  return created(res, data, 'Solicitud de adopción enviada: la clínica la revisará');
});

const listar = asyncHandler(async (req, res) => {
  const { solicitudes, meta } = await solicitudService.listar(req.user, req.validated.query);
  return ok(res, solicitudes, 'Solicitudes de adopción obtenidas', meta);
});

const resumen = asyncHandler(async (req, res) => {
  const data = await solicitudService.resumen(req.tenantId);
  return ok(res, data, 'Resumen de solicitudes de adopción');
});

const marcarLeida = asyncHandler(async (req, res) => {
  const data = await solicitudService.marcarLeida(req.user, req.validated.params.id);
  return ok(res, data, 'Solicitud marcada como leída');
});

const cambiarEstado = asyncHandler(async (req, res) => {
  const data = await solicitudService.cambiarEstado(req.user, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Estado de la solicitud actualizado');
});

module.exports = { crear, listar, resumen, marcarLeida, cambiarEstado };
