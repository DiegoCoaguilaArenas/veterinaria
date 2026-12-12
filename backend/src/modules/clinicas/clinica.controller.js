'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created } = require('../../utils/response');
const { ESTADO_CLINICA } = require('../../constants/estados');
const clinicaService = require('./clinica.service');
const { enviarImagen } = require('../../utils/enviarImagen');

// Controladores delgados: leen req.validated / req.tenantId, delegan en el servicio y responden.

// --- Públicas ---------------------------------------------------------------

const cercanas = asyncHandler(async (req, res) => {
  const { data, meta } = await clinicaService.buscarCercanas(req.validated.query);
  return ok(res, data, 'Clínicas cercanas', meta);
});

const buscar = asyncHandler(async (req, res) => {
  const { data, meta } = await clinicaService.buscarPorNecesidad(req.validated.query);
  return ok(res, data, 'Clínicas encontradas', meta);
});

const listarPublicas = asyncHandler(async (req, res) => {
  const { clinicas, meta } = await clinicaService.listarPublicas(req.validated.query);
  return ok(res, clinicas, 'Clínicas activas', meta);
});

const listarEtiquetas = (_req, res) => ok(res, clinicaService.listarEtiquetas(), 'Etiquetas disponibles');

const obtenerPorSlug = asyncHandler(async (req, res) => {
  const data = await clinicaService.obtenerPorSlug(req.validated.params.slug);
  return ok(res, data, 'Clínica obtenida');
});

const listarVeterinarios = asyncHandler(async (req, res) => {
  const data = await clinicaService.listarVeterinarios(req.validated.params.clinicaId);
  return ok(res, data, 'Veterinarios de la clínica');
});

// Logo subido: binario con las cabeceras defensivas comunes a toda imagen (ver utils/enviarImagen.js).
const obtenerLogo = asyncHandler(async (req, res) => {
  const archivo = await clinicaService.obtenerLogo(req.validated.params.clinicaId);
  return enviarImagen(res, archivo, 'logo');
});

// --- Personal ---------------------------------------------------------------

const obtenerMia = asyncHandler(async (req, res) => {
  const data = await clinicaService.obtenerMia(req.tenantId);
  return ok(res, data, 'Clínica obtenida');
});

const actualizarMarca = asyncHandler(async (req, res) => {
  const data = await clinicaService.actualizarMarca(req.tenantId, req.validated.body);
  return ok(res, data, 'Marca actualizada');
});

// El archivo lo dejó en req.file el middleware subirLogo (Buffer en memoria, ya acotado a 1 MiB).
const subirLogo = asyncHandler(async (req, res) => {
  const data = await clinicaService.subirLogo(req.tenantId, { contenido: req.file.buffer, tamano: req.file.size });
  return ok(res, data, 'Logo actualizado');
});

const eliminarLogo = asyncHandler(async (req, res) => {
  const data = await clinicaService.eliminarLogo(req.tenantId);
  return ok(res, data, 'Logo eliminado');
});

const actualizarEspecialidades = asyncHandler(async (req, res) => {
  const data = await clinicaService.actualizarEspecialidades(req.tenantId, req.validated.body.etiquetas);
  return ok(res, data, 'Especialidades actualizadas');
});

// --- SUPER_ADMIN (sin tenantId: operan de forma global) ---------------------

const listar = asyncHandler(async (req, res) => {
  const { data, meta } = await clinicaService.listar(req.validated.query);
  return ok(res, data, 'Clínicas obtenidas', meta);
});

const crear = asyncHandler(async (req, res) => {
  const data = await clinicaService.crear(req.validated.body);
  return created(res, data, 'Clínica creada');
});

const cambiarEstado = asyncHandler(async (req, res) => {
  const { estado } = req.validated.body;
  const data = await clinicaService.cambiarEstado(req.validated.params.id, estado);
  return ok(res, data, estado === ESTADO_CLINICA.SUSPENDIDA ? 'Clínica suspendida' : 'Clínica reactivada');
});

module.exports = {
  listarPublicas,
  cercanas,
  buscar,
  listarEtiquetas,
  obtenerPorSlug,
  listarVeterinarios,
  obtenerLogo,
  obtenerMia,
  actualizarMarca,
  subirLogo,
  eliminarLogo,
  actualizarEspecialidades,
  listar,
  crear,
  cambiarEstado,
};
