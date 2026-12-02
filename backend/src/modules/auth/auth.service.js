'use strict';

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CLINICA } = require('../../constants/estados');

const BCRYPT_COST = 10;

// Hash de relleno: si el email no existe se compara igual contra este hash para que el
// tiempo de respuesta no delate qué emails están registrados.
const HASH_RELLENO = bcrypt.hashSync('relleno-para-igualar-tiempos', BCRYPT_COST);

// Campos del usuario que se pueden exponer. NUNCA incluye `password`.
const USUARIO_SELECT = {
  id: true,
  nombre: true,
  email: true,
  telefono: true,
  rol: true,
  clinicaId: true,
  activo: true,
  clinica: {
    select: {
      id: true,
      nombre: true,
      slug: true,
      logoUrl: true,
      colorPrimario: true,
      colorSecundario: true,
      estado: true,
    },
  },
};

const credencialesInvalidas = () =>
  new AppError(401, 'CREDENCIALES_INVALIDAS', 'Correo o contraseña incorrectos');

/** Payload del plan: { sub, rol, clinicaId } (clinicaId null para SUPER_ADMIN y CLIENTE). */
function firmarToken(usuario) {
  return jwt.sign({ sub: usuario.id, rol: usuario.rol, clinicaId: usuario.clinicaId }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN,
  });
}

/** Usuario listo para la respuesta (sin password). */
function serializeUsuario(usuario) {
  return {
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    telefono: usuario.telefono,
    rol: usuario.rol,
    clinicaId: usuario.clinicaId,
    activo: usuario.activo,
    clinica: usuario.clinica ?? null,
  };
}

/** Registro público: SIEMPRE crea un CLIENTE global (sin clínica). */
async function register({ nombre, email, password, telefono }) {
  const existente = await prisma.usuario.findUnique({ where: { email }, select: { id: true } });
  if (existente) throw new AppError(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo');

  const hash = await bcrypt.hash(password, BCRYPT_COST);
  let usuario;
  try {
    usuario = await prisma.usuario.create({
      data: { nombre, email, password: hash, telefono: telefono ?? null, rol: ROLES.CLIENTE, clinicaId: null },
      select: USUARIO_SELECT,
    });
  } catch (err) {
    // Carrera entre dos registros simultáneos con el mismo email.
    if (err.code === 'P2002') throw new AppError(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo');
    throw err;
  }
  return { token: firmarToken(usuario), usuario: serializeUsuario(usuario) };
}

/**
 * Login. Credenciales malas -> 401 CREDENCIALES_INVALIDAS (mismo mensaje exista o no el
 * email). Solo con la contraseña correcta se informa de usuario inactivo / clínica suspendida
 * (403), para no revelar el estado de cuentas ajenas.
 */
async function login({ email, password }) {
  const usuario = await prisma.usuario.findUnique({
    where: { email },
    select: { ...USUARIO_SELECT, password: true },
  });

  const coincide = await bcrypt.compare(password, usuario ? usuario.password : HASH_RELLENO);
  if (!usuario || !coincide) throw credencialesInvalidas();

  if (!usuario.activo) {
    throw new AppError(403, 'USUARIO_INACTIVO', 'Tu usuario está desactivado. Contacta al administrador');
  }
  if (usuario.clinica && usuario.clinica.estado === ESTADO_CLINICA.SUSPENDIDA) {
    throw new AppError(403, 'CLINICA_SUSPENDIDA', 'La clínica a la que perteneces está suspendida');
  }

  return { token: firmarToken(usuario), usuario: serializeUsuario(usuario) };
}

/** Perfil del usuario autenticado (rol y clínica recargados desde la BD). */
async function me(userId) {
  const usuario = await prisma.usuario.findUnique({ where: { id: userId }, select: USUARIO_SELECT });
  if (!usuario) throw new AppError(401, 'USUARIO_INACTIVO', 'Tu usuario no existe o está desactivado');
  return serializeUsuario(usuario);
}

/**
 * Cambia la contraseña del usuario autenticado y devuelve su perfil (como me()).
 * Los dos rechazos son 400 VALIDATION_ERROR (por campo) y NO 401 a propósito: el interceptor del
 * frontend cierra la sesión ante cualquier 401. Los JWT ya emitidos siguen siendo válidos.
 */
async function cambiarPassword(userId, { passwordActual, passwordNueva }) {
  const usuario = await prisma.usuario.findUnique({
    where: { id: userId },
    select: { id: true, password: true },
  });
  if (!usuario) throw new AppError(401, 'USUARIO_INACTIVO', 'Tu usuario no existe o está desactivado');

  if (!(await bcrypt.compare(passwordActual, usuario.password))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
      { campo: 'passwordActual', mensaje: 'La contraseña actual no es correcta' },
    ]);
  }
  if (await bcrypt.compare(passwordNueva, usuario.password)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
      { campo: 'passwordNueva', mensaje: 'La nueva contraseña debe ser distinta de la actual' },
    ]);
  }

  const hash = await bcrypt.hash(passwordNueva, BCRYPT_COST);
  await prisma.usuario.updateMany({ where: { id: userId }, data: { password: hash } });
  return me(userId);
}

module.exports = { register, login, me, cambiarPassword, serializeUsuario, USUARIO_SELECT, BCRYPT_COST };
