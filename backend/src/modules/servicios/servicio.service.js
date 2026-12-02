'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { ESTADO_CLINICA } = require('../../constants/estados');

// Reglas del módulo:
//  - Toda función con datos de tenant recibe `tenantId` como PRIMER parámetro y llama a assertTenant.
//  - Los recursos se buscan SIEMPRE con findFirst({ where: { id, clinicaId: tenantId } }):
//    un servicio de otra clínica responde 404 (no se revela que existe).
//  - Las escrituras usan updateMany/deleteMany con clinicaId en el where, como segunda barrera.

/** Convierte Decimal -> Number para la respuesta JSON. */
function serializeServicio(servicio) {
  return { ...servicio, precio: servicio.precio === null ? null : Number(servicio.precio) };
}

const noEncontrado = () =>
  new AppError(404, 'SERVICIO_NO_ENCONTRADO', 'El servicio no existe en tu clínica');

const duplicado = () =>
  new AppError(409, 'SERVICIO_DUPLICADO', 'Ya existe un servicio con ese nombre en tu clínica');

/** Texto libre opcional: vacío o ausente -> null. */
const textoONull = (valor) => (valor && valor.length > 0 ? valor : null);

/** Busca un servicio por nombre ignorando mayúsculas/minúsculas, dentro de la clínica. */
async function existeNombre(tenantId, nombre, excluirId) {
  const encontrado = await prisma.servicio.findFirst({
    where: {
      clinicaId: tenantId,
      nombre: { equals: nombre, mode: 'insensitive' },
      ...(excluirId ? { NOT: { id: excluirId } } : {}),
    },
    select: { id: true },
  });
  return encontrado !== null;
}

async function listar(tenantId, { activo } = {}) {
  assertTenant(tenantId);
  const servicios = await prisma.servicio.findMany({
    where: { clinicaId: tenantId, ...(activo !== undefined ? { activo } : {}) },
    orderBy: { nombre: 'asc' },
  });
  return servicios.map(serializeServicio);
}

async function obtener(tenantId, id) {
  assertTenant(tenantId);
  const servicio = await prisma.servicio.findFirst({ where: { id, clinicaId: tenantId } });
  if (!servicio) throw noEncontrado();
  return serializeServicio(servicio);
}

async function crear(tenantId, datos) {
  assertTenant(tenantId);
  if (await existeNombre(tenantId, datos.nombre)) throw duplicado();

  try {
    const servicio = await prisma.servicio.create({
      data: {
        clinicaId: tenantId, // siempre del JWT, nunca del body
        nombre: datos.nombre,
        descripcion: textoONull(datos.descripcion),
        nombreIcono: datos.nombreIcono,
        etiqueta: datos.etiqueta ?? null,
        duracionMin: datos.duracionMin,
        precio: datos.precio ?? null,
        activo: datos.activo,
      },
    });
    return serializeServicio(servicio);
  } catch (err) {
    // Carrera entre dos altas simultáneas: la restricción única (clinicaId, nombre) las ataja.
    if (err.code === 'P2002') throw duplicado();
    throw err;
  }
}

/** PUT = reemplazo: los campos opcionales que no vengan (descripcion, precio, etiqueta) quedan en null. */
async function actualizar(tenantId, id, datos) {
  assertTenant(tenantId);
  const actual = await prisma.servicio.findFirst({ where: { id, clinicaId: tenantId }, select: { id: true } });
  if (!actual) throw noEncontrado();
  if (await existeNombre(tenantId, datos.nombre, id)) throw duplicado();

  try {
    const { count } = await prisma.servicio.updateMany({
      where: { id, clinicaId: tenantId },
      data: {
        nombre: datos.nombre,
        descripcion: textoONull(datos.descripcion),
        nombreIcono: datos.nombreIcono,
        etiqueta: datos.etiqueta ?? null,
        duracionMin: datos.duracionMin,
        precio: datos.precio ?? null,
      },
    });
    if (count === 0) throw noEncontrado();
  } catch (err) {
    if (err.code === 'P2002') throw duplicado();
    throw err;
  }
  return obtener(tenantId, id);
}

/**
 * Activar/desactivar. Desactivar NO cancela citas existentes: solo bloquea reservas nuevas
 * (la creación de citas rechaza servicios inactivos con 422 SERVICIO_INACTIVO).
 */
async function cambiarEstado(tenantId, id, activo) {
  assertTenant(tenantId);
  const { count } = await prisma.servicio.updateMany({
    where: { id, clinicaId: tenantId },
    data: { activo },
  });
  if (count === 0) throw noEncontrado();
  return obtener(tenantId, id);
}

/** Borrado físico solo si el servicio nunca se usó en una cita; si no, 409 (desactívalo). */
async function eliminar(tenantId, id) {
  assertTenant(tenantId);
  const servicio = await prisma.servicio.findFirst({ where: { id, clinicaId: tenantId }, select: { id: true } });
  if (!servicio) throw noEncontrado();

  const citas = await prisma.cita.count({ where: { servicioId: id, clinicaId: tenantId } });
  const conCitas = () =>
    new AppError(
      409,
      'SERVICIO_CON_CITAS',
      'El servicio tiene citas asociadas y no puede eliminarse. Desactívalo en su lugar.'
    );
  if (citas > 0) throw conCitas();

  try {
    await prisma.servicio.deleteMany({ where: { id, clinicaId: tenantId } });
  } catch (err) {
    // Si justo se creó una cita entre el conteo y el borrado, la FK (Restrict) lo impide.
    if (err.code === 'P2003') throw conCitas();
    throw err;
  }
}

/**
 * Catálogo público de una clínica (para reservar): solo servicios activos de clínicas ACTIVAS.
 * Clínica inexistente o suspendida -> 404.
 */
async function listarPublicos(clinicaId) {
  assertTenant(clinicaId);
  // Clinica es el tenant raíz (no un recurso de tenant): se busca por su propio id.
  const clinica = await prisma.clinica.findFirst({
    where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA },
    select: { id: true },
  });
  if (!clinica) throw new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');

  const servicios = await prisma.servicio.findMany({
    where: { clinicaId, activo: true },
    orderBy: { nombre: 'asc' },
    select: {
      id: true,
      nombre: true,
      descripcion: true,
      nombreIcono: true,
      etiqueta: true,
      duracionMin: true,
      precio: true,
    },
  });
  return servicios.map(serializeServicio);
}

module.exports = {
  serializeServicio,
  listar,
  obtener,
  crear,
  actualizar,
  cambiarEstado,
  eliminar,
  listarPublicos,
};
