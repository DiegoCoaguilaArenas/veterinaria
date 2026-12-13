'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created, noContent } = require('../../utils/response');
const inicioService = require('./inicio.service');

const bannersPublicos = asyncHandler(async (req, res) => ok(res, await inicioService.listarPublicos(), 'Banners del inicio'));
const bannersListar = asyncHandler(async (req, res) => ok(res, await inicioService.listar(), 'Banners obtenidos'));
const bannersCrear = asyncHandler(async (req, res) => created(res, await inicioService.crear(req.validated.body), 'Banner creado'));
const bannersActualizar = asyncHandler(async (req, res) =>
  ok(res, await inicioService.actualizar(req.validated.params.id, req.validated.body), 'Banner actualizado')
);
const bannersEliminar = asyncHandler(async (req, res) => {
  await inicioService.eliminar(req.validated.params.id);
  return noContent(res);
});

const destacadasPublicas = asyncHandler(async (req, res) =>
  ok(res, await inicioService.listarDestacadasPublicas(req.validated.query), 'Clínicas destacadas')
);
const destacadasListar = asyncHandler(async (req, res) => ok(res, await inicioService.listarDestacadas(), 'Clínicas destacadas a mano'));
const destacadasGuardar = asyncHandler(async (req, res) =>
  ok(res, await inicioService.guardarDestacadas(req.validated.body), 'Clínicas destacadas guardadas')
);

module.exports = {
  bannersPublicos,
  bannersListar,
  bannersCrear,
  bannersActualizar,
  bannersEliminar,
  destacadasPublicas,
  destacadasListar,
  destacadasGuardar,
};
