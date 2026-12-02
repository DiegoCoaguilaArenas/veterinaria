'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created } = require('../../utils/response');
const citaService = require('./cita.service');

// Controladores delgados: las citas son una ruta mixta (varios roles), así que el servicio
// recibe req.user y resuelve el tenant él mismo; iniciar-virtual y la bandeja de solicitudes sí usan
// tenantScope (req.tenantId).

const crear = asyncHandler(async (req, res) => {
  const data = await citaService.crear(req.user, req.validated.body);
  return created(res, data, 'Cita creada');
});

const listar = asyncHandler(async (req, res) => {
  const { citas, meta } = await citaService.listar(req.user, req.validated.query);
  return ok(res, citas, 'Citas obtenidas', meta);
});

const obtener = asyncHandler(async (req, res) => {
  const data = await citaService.obtener(req.user, req.validated.params.id);
  return ok(res, data, 'Cita obtenida');
});

const cambiarEstado = asyncHandler(async (req, res) => {
  const data = await citaService.cambiarEstado(req.user, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Estado de la cita actualizado');
});

const iniciarVirtual = asyncHandler(async (req, res) => {
  const data = await citaService.iniciarVirtual(req.tenantId, req.user, req.validated.params.id);
  return ok(res, data, 'Videollamada iniciada');
});

const listarSolicitudes = asyncHandler(async (req, res) => {
  const { solicitudes, meta } = await citaService.listarSolicitudes(req.tenantId, req.user, req.validated.query);
  return ok(res, solicitudes, 'Solicitudes obtenidas', meta);
});

const resumenSolicitudes = asyncHandler(async (req, res) => {
  const data = await citaService.resumenSolicitudes(req.tenantId, req.user);
  return ok(res, data, 'Resumen de solicitudes obtenido');
});

const marcarLeida = asyncHandler(async (req, res) => {
  const data = await citaService.marcarLeida(req.user, req.validated.params.id);
  return ok(res, data, 'Solicitud marcada como leída');
});

module.exports = {
  crear,
  listar,
  obtener,
  cambiarEstado,
  iniciarVirtual,
  listarSolicitudes,
  resumenSolicitudes,
  marcarLeida,
};
