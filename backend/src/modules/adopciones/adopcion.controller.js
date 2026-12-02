'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created, noContent } = require('../../utils/response');
const { enviarImagen } = require('../../utils/enviarImagen');
const adopcionService = require('./adopcion.service');

// Controladores delgados: leen req.validated / req.tenantId, delegan en el servicio y responden.

const listar = asyncHandler(async (req, res) => {
  const { mascotas, meta } = await adopcionService.listar(req.tenantId, req.validated.query);
  return ok(res, mascotas, 'Mascotas en adopción obtenidas', meta);
});

const obtener = asyncHandler(async (req, res) => {
  const data = await adopcionService.obtener(req.tenantId, req.validated.params.id);
  return ok(res, data, 'Mascota en adopción obtenida');
});

const crear = asyncHandler(async (req, res) => {
  const data = await adopcionService.crear(req.tenantId, req.validated.body);
  return created(res, data, 'Mascota publicada en adopción');
});

const actualizar = asyncHandler(async (req, res) => {
  const data = await adopcionService.actualizar(req.tenantId, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Mascota en adopción actualizada');
});

const eliminar = asyncHandler(async (req, res) => {
  await adopcionService.eliminar(req.tenantId, req.validated.params.id);
  return noContent(res);
});

// El archivo lo dejó en req.file el middleware subirFotoAdopcion (Buffer en memoria, ya acotado a 1 MiB).
const subirFoto = asyncHandler(async (req, res) => {
  const data = await adopcionService.subirFoto(req.tenantId, req.validated.params.id, { contenido: req.file.buffer });
  return ok(res, data, 'Foto agregada');
});

const eliminarFoto = asyncHandler(async (req, res) => {
  const { id, fotoId } = req.validated.params;
  const data = await adopcionService.eliminarFoto(req.tenantId, id, fotoId);
  return ok(res, data, 'Foto eliminada');
});

const ordenarFotos = asyncHandler(async (req, res) => {
  const data = await adopcionService.ordenarFotos(req.tenantId, req.validated.params.id, req.validated.body.fotoIds);
  return ok(res, data, 'Orden de las fotos actualizado');
});

const listarPublicas = asyncHandler(async (req, res) => {
  const { mascotas, meta } = await adopcionService.listarPublicas(req.validated.query);
  return ok(res, mascotas, 'Mascotas en adopción', meta);
});

const obtenerPublica = asyncHandler(async (req, res) => {
  const data = await adopcionService.obtenerPublica(req.validated.params.id);
  return ok(res, data, 'Mascota en adopción obtenida');
});

// Foto binaria con las cabeceras defensivas comunes a toda imagen (ver utils/enviarImagen.js).
const obtenerFotoPublica = asyncHandler(async (req, res) => {
  const { id, fotoId } = req.validated.params;
  const archivo = await adopcionService.obtenerFotoPublica(id, fotoId);
  return enviarImagen(res, archivo, 'foto');
});

module.exports = {
  listar,
  obtener,
  crear,
  actualizar,
  eliminar,
  subirFoto,
  eliminarFoto,
  ordenarFotos,
  listarPublicas,
  obtenerPublica,
  obtenerFotoPublica,
};
