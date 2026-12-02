'use strict';

const bcrypt = require('bcryptjs');
const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { ROLES } = require('../../constants/roles');
const { ESTADOS_VIGENTES } = require('../../constants/estados');
const { BCRYPT_COST } = require('../auth/auth.service');

// Reglas del módulo:
//  - Toda función recibe `tenantId` (siempre del JWT) como PRIMER parámetro y llama a assertTenant.
//  - Un veterinario se busca SIEMPRE con findFirst({ where: { id, clinicaId: tenantId, rol: VETERINARIO } }):
//    el de otra clínica, un admin o un cliente responden 404 (no se revela que existe).
//  - Las escrituras usan updateMany con el mismo where como segunda barrera.
//  - El rol siempre es VETERINARIO y la clínica siempre es la del JWT, nunca la del body.
//  - NUNCA se expone `password`: toda lectura usa VETERINARIO_SELECT.

const VETERINARIO_SELECT = {
  id: true,
  nombre: true,
  email: true,
  telefono: true,
  rol: true,
  clinicaId: true,
  activo: true,
  createdAt: true,
  updatedAt: true,
};

/** Forma pública de un veterinario (explícita: nunca incluye `password`). */
function serializeVeterinario(usuario) {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    telefono: usuario.telefono,
    rol: usuario.rol,
    clinicaId: usuario.clinicaId,
    activo: usuario.activo,
    createdAt: usuario.createdAt,
    updatedAt: usuario.updatedAt,
  };
}

const noEncontrado = () =>
  new AppError(404, 'VETERINARIO_NO_ENCONTRADO', 'El veterinario no existe en tu clínica');

const emailDuplicado = () => new AppError(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo');

/** Filtro de pertenencia: veterinario de la clínica (nunca un admin o un cliente). */
const dondeVeterinario = (tenantId, id) => ({ id, clinicaId: tenantId, rol: ROLES.VETERINARIO });

/** Busca un veterinario de la clínica; si no existe, 404. */
async function buscar(tenantId, id) {
  const veterinario = await prisma.usuario.findFirst({
    where: dondeVeterinario(tenantId, id),
    select: VETERINARIO_SELECT,
  });
  if (!veterinario) throw noEncontrado();
  return veterinario;
}

/** 409 si otro usuario (de cualquier clínica o rol: el email es único global) ya usa ese correo. */
async function exigirEmailLibre(email, propioId) {
  const existente = await prisma.usuario.findUnique({ where: { email }, select: { id: true } });
  if (existente && existente.id !== propioId) throw emailDuplicado();
}

async function listar(tenantId) {
  assertTenant(tenantId);
  const veterinarios = await prisma.usuario.findMany({
    where: { clinicaId: tenantId, rol: ROLES.VETERINARIO },
    orderBy: { nombre: 'asc' },
    select: VETERINARIO_SELECT,
  });
  return veterinarios.map(serializeVeterinario);
}

async function obtener(tenantId, id) {
  assertTenant(tenantId);
  return serializeVeterinario(await buscar(tenantId, id));
}

async function crear(tenantId, datos) {
  assertTenant(tenantId);
  await exigirEmailLibre(datos.email);

  const hash = await bcrypt.hash(datos.password, BCRYPT_COST);
  try {
    const veterinario = await prisma.usuario.create({
      data: {
        clinicaId: tenantId, // siempre del JWT, nunca del body
        rol: ROLES.VETERINARIO, // fijo
        nombre: datos.nombre,
        email: datos.email,
        password: hash,
        telefono: datos.telefono ?? null,
      },
      select: VETERINARIO_SELECT,
    });
    return serializeVeterinario(veterinario);
  } catch (err) {
    // Carrera entre dos altas simultáneas con el mismo email.
    if (err.code === 'P2002') throw emailDuplicado();
    throw err;
  }
}

/**
 * PUT = reemplazo: `telefono` omitido -> null. `password` es opcional: si viene se restablece la
 * contraseña; si se omite, se conserva.
 */
async function actualizar(tenantId, id, datos) {
  assertTenant(tenantId);
  await buscar(tenantId, id); // 404 antes que cualquier otra comprobación
  await exigirEmailLibre(datos.email, id);

  const data = { nombre: datos.nombre, email: datos.email, telefono: datos.telefono ?? null };
  if (datos.password !== undefined) data.password = await bcrypt.hash(datos.password, BCRYPT_COST);

  let count;
  try {
    ({ count } = await prisma.usuario.updateMany({ where: dondeVeterinario(tenantId, id), data }));
  } catch (err) {
    // Carrera entre dos cambios simultáneos al mismo email.
    if (err.code === 'P2002') throw emailDuplicado();
    throw err;
  }
  if (count === 0) throw noEncontrado();
  return serializeVeterinario(await buscar(tenantId, id));
}

/**
 * Baja lógica (activo=false) o reactivación. Repetir el mismo estado es un 200. Desactivar con citas
 * en estados bloqueantes (de cualquier fecha) responde 409: un inactivo no puede iniciar sesión y
 * sus citas EN_CURSO quedarían bloqueadas.
 */
async function cambiarEstado(tenantId, id, activo) {
  assertTenant(tenantId);
  await buscar(tenantId, id);

  if (activo === false) {
    const citasPendientes = await prisma.cita.count({
      where: { veterinarioId: id, clinicaId: tenantId, estado: { in: [...ESTADOS_VIGENTES] } },
    });
    if (citasPendientes > 0) {
      throw new AppError(
        409,
        'VETERINARIO_CON_CITAS_PENDIENTES',
        'El veterinario tiene citas pendientes, confirmadas o en curso. Reasígnalas o cancélalas antes de desactivarlo',
        { citasPendientes }
      );
    }
  }

  const { count } = await prisma.usuario.updateMany({
    where: dondeVeterinario(tenantId, id),
    data: { activo },
  });
  if (count === 0) throw noEncontrado();
  return serializeVeterinario(await buscar(tenantId, id));
}

module.exports = {
  listar,
  obtener,
  crear,
  actualizar,
  cambiarEstado,
  serializeVeterinario,
  VETERINARIO_SELECT,
};
