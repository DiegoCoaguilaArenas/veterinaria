'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created } = require('../../utils/response');
const pedidoService = require('./pedido.service');

// Controladores delgados: leen req.validated / req.user / req.tenantId, delegan en el servicio y responden.
// Las rutas de pedidos son mixtas (CLIENTE y personal): el servicio resuelve el alcance según el rol de req.user.

const crear = asyncHandler(async (req, res) => {
  const data = await pedidoService.crear(req.user, req.validated.body);
  return created(res, data, 'Pedido enviado: la clínica lo confirmará');
});

const listar = asyncHandler(async (req, res) => {
  const { pedidos, meta } = await pedidoService.listar(req.user, req.validated.query);
  return ok(res, pedidos, 'Pedidos obtenidos', meta);
});

const obtener = asyncHandler(async (req, res) => {
  const data = await pedidoService.obtener(req.user, req.validated.params.id);
  return ok(res, data, 'Pedido obtenido');
});

const resumen = asyncHandler(async (req, res) => {
  const data = await pedidoService.resumen(req.tenantId);
  return ok(res, data, 'Resumen de pedidos');
});

const marcarLeido = asyncHandler(async (req, res) => {
  const data = await pedidoService.marcarLeido(req.user, req.validated.params.id);
  return ok(res, data, 'Pedido marcado como leído');
});

const cambiarEstado = asyncHandler(async (req, res) => {
  const data = await pedidoService.cambiarEstado(req.user, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Estado del pedido actualizado');
});

module.exports = { crear, listar, obtener, resumen, marcarLeido, cambiarEstado };
