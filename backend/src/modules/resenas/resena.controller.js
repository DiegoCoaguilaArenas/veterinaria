'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created, noContent } = require('../../utils/response');
const resenaService = require('./resena.service');

const crear = asyncHandler(async (req, res) => created(res, await resenaService.crear(req.user, req.validated.body), 'Reseña publicada'));
const listarMias = asyncHandler(async (req, res) => ok(res, await resenaService.listarMias(req.user), 'Tus reseñas'));
const actualizar = asyncHandler(async (req, res) =>
  ok(res, await resenaService.actualizar(req.user, req.validated.params.id, req.validated.body), 'Reseña actualizada')
);
const eliminar = asyncHandler(async (req, res) => {
  await resenaService.eliminar(req.user, req.validated.params.id);
  return noContent(res);
});

const listarPublicas = asyncHandler(async (req, res) => {
  const { data, meta } = await resenaService.listarPublicas(req.validated.params.clinicaId, req.validated.query);
  return ok(res, data, 'Reseñas de la clínica', meta);
});
const populares = asyncHandler(async (req, res) => ok(res, await resenaService.listarPopulares(req.validated.query), 'Clínicas más populares'));

module.exports = { crear, listarMias, actualizar, eliminar, listarPublicas, populares };
