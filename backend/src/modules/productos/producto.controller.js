'use strict';

const asyncHandler = require('../../utils/asyncHandler');
const { ok, created, noContent } = require('../../utils/response');
const { enviarImagen } = require('../../utils/enviarImagen');
const productoService = require('./producto.service');

// Controladores delgados: leen req.validated / req.tenantId, delegan en el servicio y responden.

const listar = asyncHandler(async (req, res) => {
  const { productos, meta } = await productoService.listar(req.tenantId, req.validated.query);
  return ok(res, productos, 'Productos obtenidos', meta);
});

const obtener = asyncHandler(async (req, res) => {
  const data = await productoService.obtener(req.tenantId, req.validated.params.id);
  return ok(res, data, 'Producto obtenido');
});

const crear = asyncHandler(async (req, res) => {
  const data = await productoService.crear(req.tenantId, req.validated.body);
  return created(res, data, 'Producto creado');
});

const reemplazar = asyncHandler(async (req, res) => {
  const data = await productoService.reemplazar(req.tenantId, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Producto actualizado');
});

const actualizar = asyncHandler(async (req, res) => {
  const data = await productoService.actualizar(req.tenantId, req.validated.params.id, req.validated.body);
  return ok(res, data, 'Producto actualizado');
});

const eliminar = asyncHandler(async (req, res) => {
  await productoService.eliminar(req.tenantId, req.validated.params.id);
  return noContent(res);
});

// El archivo lo dejó en req.file el middleware subirImagenProducto (Buffer en memoria, ya acotado a 1 MiB).
const subirImagen = asyncHandler(async (req, res) => {
  const data = await productoService.subirImagen(req.tenantId, req.validated.params.id, { contenido: req.file.buffer });
  return ok(res, data, 'Imagen del producto actualizada');
});

const eliminarImagen = asyncHandler(async (req, res) => {
  const data = await productoService.eliminarImagen(req.tenantId, req.validated.params.id);
  return ok(res, data, 'Imagen del producto eliminada');
});

const listarPublicos = asyncHandler(async (req, res) => {
  const { productos, meta } = await productoService.listarPublicos(req.validated.params.clinicaId, req.validated.query);
  return ok(res, productos, 'Productos de la clínica', meta);
});

// Imagen binaria con las cabeceras defensivas comunes a toda imagen (ver utils/enviarImagen.js).
const obtenerImagenPublica = asyncHandler(async (req, res) => {
  const { clinicaId, id } = req.validated.params;
  const archivo = await productoService.obtenerImagenPublica(clinicaId, id);
  return enviarImagen(res, archivo, 'producto');
});

// Tienda de toda la plataforma (sin clínica en la ruta) y detalle de un producto.
const listarGeneralesPublicos = asyncHandler(async (req, res) => {
  const { productos, meta } = await productoService.listarGeneralesPublicos(req.validated.query);
  return ok(res, productos, 'Productos de las clínicas', meta);
});

const obtenerPublico = asyncHandler(async (req, res) => {
  const data = await productoService.obtenerPublico(req.validated.params.id);
  return ok(res, data, 'Producto obtenido');
});

module.exports = { listarGeneralesPublicos, obtenerPublico, listar, obtener, crear, reemplazar, actualizar, eliminar, subirImagen, eliminarImagen, listarPublicos, obtenerImagenPublica };
