'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created, noContent } = require('../../utils/response');
const { ICONOS } = require('../../constants/iconos');
const servicioService = require('./servicio.service');

// Controladores delgados: leen req.validated / req.tenantId, delegan en el servicio y responden.

const listar = asyncHandler(async (req, res) => {
  const data = await servicioService.listar(req.tenantId, req.validated.query);
  return ok(res, data, 'Servicios obtenidos');
});

const obtener = asyncHandler(async (req, res) => {
  const data = await servicioService.obtener(req.tenantId, req.validated.params.id);
  return ok(res, data, 'Servicio obtenido');
});

const crear = asyncHandler(async (req, res) => {
  const data = await servicioService.crear(req.tenantId, req.validated.body);
  return created(res, data, 'Servicio creado');
});

const actualizar = asyncHandler(async (req, res) => {
  const data = await servicioService.actualizar(req.tenantId, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Servicio actualizado');
});

const cambiarEstado = asyncHandler(async (req, res) => {
  const { activo } = req.validated.body;
  const data = await servicioService.cambiarEstado(req.tenantId, req.validated.params.id, activo);
  return ok(res, data, activo ? 'Servicio activado' : 'Servicio desactivado');
});

const eliminar = asyncHandler(async (req, res) => {
  await servicioService.eliminar(req.tenantId, req.validated.params.id);
  return noContent(res);
});

// Lista blanca de iconos (no depende de la base de datos).
const iconos = (_req, res) => ok(res, ICONOS, 'Iconos disponibles');

const listarPublicos = asyncHandler(async (req, res) => {
  const data = await servicioService.listarPublicos(req.validated.params.clinicaId);
  return ok(res, data, 'Servicios de la clínica');
});

module.exports = { listar, obtener, crear, actualizar, cambiarEstado, eliminar, iconos, listarPublicos };
