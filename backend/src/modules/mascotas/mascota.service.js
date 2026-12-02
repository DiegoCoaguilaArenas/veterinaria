'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { ROLES } = require('../../constants/roles');

// Reglas del módulo:
//  - La mascota pertenece a un CLIENTE (usuarioId) y NO tiene clinicaId: el dueño es el "tenant"
//    de la mascota. Toda función recibe `usuarioId` (siempre del JWT) como PRIMER parámetro y
//    llama a assertTenant.
//  - Las mascotas se buscan SIEMPRE con findFirst({ where: { id, usuarioId } }): la de otro dueño
//    responde 404 (no se revela que existe). Las escrituras usan updateMany/deleteMany con
//    usuarioId en el where como segunda barrera.
//  - El personal de una clínica solo puede LEER una mascota si tiene alguna cita en su clínica.

/** Date (columna @db.Date) -> 'YYYY-MM-DD' | null. */
const fechaAISO = (fecha) => (fecha ? fecha.toISOString().slice(0, 10) : null);

/** 'YYYY-MM-DD' -> Date a medianoche UTC | null. */
const fechaADate = (valor) => (valor ? new Date(`${valor}T00:00:00.000Z`) : null);

/** Texto libre opcional: vacío o ausente -> null. */
const textoONull = (valor) => (valor && valor.length > 0 ? valor : null);

/** Forma pública de una mascota: exactamente estos 8 campos. */
function serializeMascota(mascota) {
  return {
    id: mascota.id,
    usuarioId: mascota.usuarioId,
    nombre: mascota.nombre,
    especie: mascota.especie,
    raza: mascota.raza,
    fechaNacimiento: fechaAISO(mascota.fechaNacimiento),
    createdAt: mascota.createdAt,
    updatedAt: mascota.updatedAt,
  };
}

const noEncontrada = () => new AppError(404, 'MASCOTA_NO_ENCONTRADA', 'La mascota no existe');

/** Busca una mascota por `where`; si no existe, 404. */
async function buscar(where) {
  const mascota = await prisma.mascota.findFirst({ where });
  if (!mascota) throw noEncontrada();
  return mascota;
}

async function listar(usuarioId) {
  assertTenant(usuarioId);
  const mascotas = await prisma.mascota.findMany({
    where: { usuarioId },
    orderBy: { nombre: 'asc' },
  });
  return mascotas.map(serializeMascota);
}

async function crear(usuarioId, datos) {
  assertTenant(usuarioId);
  const mascota = await prisma.mascota.create({
    data: {
      usuarioId, // siempre del JWT, nunca del body
      nombre: datos.nombre,
      especie: datos.especie,
      raza: textoONull(datos.raza),
      fechaNacimiento: fechaADate(datos.fechaNacimiento),
    },
  });
  return serializeMascota(mascota);
}

/**
 * Ruta mixta (como citas):
 *  - CLIENTE: solo sus mascotas.
 *  - Personal (ADMIN_CLINICA / VETERINARIO): cualquier mascota que tenga al menos una cita en SU
 *    clínica. Una mascota sin citas allí, o de la que no hay rastro, responde 404 (nunca 403).
 */
async function obtener(user, id) {
  if (user.rol === ROLES.CLIENTE) {
    return serializeMascota(await buscar({ id, usuarioId: user.id }));
  }

  const tenantId = assertTenant(user.clinicaId);
  const mascota = await buscar({ id });
  const cita = await prisma.cita.findFirst({
    where: { mascotaId: id, clinicaId: tenantId },
    select: { id: true },
  });
  if (!cita) throw noEncontrada();
  return serializeMascota(mascota);
}

/** PUT = reemplazo: los campos opcionales que no vengan quedan en null. */
async function actualizar(usuarioId, id, datos) {
  assertTenant(usuarioId);
  const { count } = await prisma.mascota.updateMany({
    where: { id, usuarioId },
    data: {
      nombre: datos.nombre,
      especie: datos.especie,
      raza: textoONull(datos.raza),
      fechaNacimiento: fechaADate(datos.fechaNacimiento),
    },
  });
  if (count === 0) throw noEncontrada();
  return serializeMascota(await buscar({ id, usuarioId }));
}

/** Borrado físico solo si la mascota nunca tuvo citas; si no, 409. */
async function eliminar(usuarioId, id) {
  assertTenant(usuarioId);
  const mascota = await prisma.mascota.findFirst({ where: { id, usuarioId }, select: { id: true } });
  if (!mascota) throw noEncontrada();

  const citas = await prisma.cita.count({ where: { mascotaId: id } });
  const conCitas = () =>
    new AppError(
      409,
      'MASCOTA_CON_CITAS',
      'La mascota tiene citas asociadas y no puede eliminarse.'
    );
  if (citas > 0) throw conCitas();

  try {
    await prisma.mascota.deleteMany({ where: { id, usuarioId } });
  } catch (err) {
    // Si justo se creó una cita entre el conteo y el borrado, la FK (Restrict) lo impide.
    if (err.code === 'P2003') throw conCitas();
    throw err;
  }
}

module.exports = { serializeMascota, listar, crear, obtener, actualizar, eliminar };
