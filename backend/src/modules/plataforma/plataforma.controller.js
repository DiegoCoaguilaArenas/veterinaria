'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created, noContent } = require('../../utils/response');
const plataformaService = require('./plataforma.service');

const listar = asyncHandler(async (req, res) => ok(res, await plataformaService.listar(), 'Usuarios de la plataforma'));
const invitar = asyncHandler(async (req, res) =>
  created(res, await plataformaService.invitar(req.user, req.validated.body), 'Invitación creada')
);
const revocar = asyncHandler(async (req, res) => {
  await plataformaService.revocar(req.validated.params.id);
  return noContent(res);
});
const cambiarEstado = asyncHandler(async (req, res) =>
  ok(res, await plataformaService.cambiarEstado(req.user, req.validated.params.id, req.validated.body), 'Estado de la cuenta actualizado')
);
const consultar = asyncHandler(async (req, res) => ok(res, await plataformaService.consultar(req.validated.params.token), 'Invitación válida'));
const aceptar = asyncHandler(async (req, res) =>
  created(res, await plataformaService.aceptar(req.validated.params.token, req.validated.body), 'Cuenta creada')
);

module.exports = { listar, invitar, revocar, cambiarEstado, consultar, aceptar };
