'use strict';

const bcrypt = require('bcryptjs');
const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { ROLES_PLATAFORMA } = require('../../constants/plataforma');
const { BCRYPT_COST, serializeUsuario, USUARIO_SELECT } = require('../auth/auth.service');
const rules = require('./plataforma.rules');

// Cuentas de la plataforma (SUPER_ADMIN y EDITOR_CONTENIDO): no pertenecen a ninguna clínica, así que no hay tenant. Solo el
// SUPER_ADMIN las gestiona. Las cuentas nuevas nacen de una invitación: del token solo se guarda su hash y se muestra una vez.

const invitacionNoEncontrada = () => new AppError(404, 'INVITACION_NO_ENCONTRADA', 'La invitación no existe o ya se usó');
const emailDuplicado = () => new AppError(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo');

/** Invitaciones vigentes: sin aceptar y sin vencer. */
const vigentes = (ahora) => ({ aceptadaEn: null, expiraEn: { gt: ahora } });

/** GET /plataforma/usuarios — { usuarios, invitaciones }: las cuentas de la plataforma y las invitaciones pendientes. */
async function listar() {
  const ahora = new Date();
  const [usuarios, invitaciones] = await Promise.all([
    prisma.usuario.findMany({ where: { rol: { in: [...ROLES_PLATAFORMA] } }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    prisma.invitacion.findMany({ where: vigentes(ahora), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }),
  ]);
  return { usuarios: usuarios.map(rules.serializarUsuarioPlataforma), invitaciones: invitaciones.map(rules.serializarInvitacion) };
}

/** POST /plataforma/invitaciones — crea la invitación y devuelve { invitacion, token } (el token no se vuelve a mostrar). */
async function invitar(usuario, { nombre, email, rol }) {
  if (await prisma.usuario.findUnique({ where: { email }, select: { id: true } })) throw emailDuplicado();
  const ahora = new Date();
  if (await prisma.invitacion.findFirst({ where: { email, ...vigentes(ahora) }, select: { id: true } })) {
    throw new AppError(409, 'INVITACION_PENDIENTE', 'Ya hay una invitación pendiente para ese correo');
  }
  const token = rules.nuevoToken();
  const creada = await prisma.invitacion.create({
    data: { nombre, email, rol, tokenHash: rules.hashToken(token), expiraEn: rules.expiracion(ahora), creadaPorId: usuario.id },
  });
  return { invitacion: rules.serializarInvitacion(creada), token };
}

/** DELETE /plataforma/invitaciones/:id — revoca una invitación pendiente. */
async function revocar(id) {
  const { count } = await prisma.invitacion.deleteMany({ where: { id, aceptadaEn: null } });
  if (count === 0) throw invitacionNoEncontrada();
}

/**
 * PATCH /plataforma/usuarios/:id/estado — activa o desactiva una cuenta de la plataforma. No se puede desactivar la propia: así siempre
 * queda al menos un SUPER_ADMIN activo (quien llama lo es, porque authenticate rechaza las cuentas inactivas).
 */
async function cambiarEstado(usuario, id, { activo }) {
  const objetivo = await prisma.usuario.findFirst({ where: { id, rol: { in: [...ROLES_PLATAFORMA] } } });
  if (!objetivo) throw new AppError(404, 'USUARIO_NO_ENCONTRADO', 'La cuenta no existe');
  if (!activo && objetivo.id === usuario.id) throw new AppError(422, 'AUTOACCION_NO_PERMITIDA', 'No puedes desactivar tu propia cuenta');
  await prisma.usuario.updateMany({ where: { id }, data: { activo } });
  return rules.serializarUsuarioPlataforma(await prisma.usuario.findFirst({ where: { id } }));
}

/** Invitación por su token (para mostrar y aceptar): 404 si no existe o ya se aceptó, 410 si venció. */
async function buscarPorToken(token) {
  const invitacion = await prisma.invitacion.findFirst({ where: { tokenHash: rules.hashToken(token), aceptadaEn: null } });
  if (!invitacion) throw invitacionNoEncontrada();
  if (rules.haExpirado(invitacion, new Date())) throw new AppError(410, 'INVITACION_EXPIRADA', 'La invitación venció: pide una nueva');
  return invitacion;
}

/** GET /public/invitaciones/:token — lo justo para saludar al invitado (sin ids). */
async function consultar(token) {
  const { nombre, email, rol, expiraEn } = await buscarPorToken(token);
  return { nombre, email, rol, expiraEn };
}

/** POST /public/invitaciones/:token/aceptar — crea la cuenta (sin clínica) con la contraseña elegida y cierra la invitación. */
async function aceptar(token, { password }) {
  const invitacion = await buscarPorToken(token);
  if (await prisma.usuario.findUnique({ where: { email: invitacion.email }, select: { id: true } })) throw emailDuplicado();
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  const creado = await prisma.$transaction(async (tx) => {
    // Cierra la invitación primero: si dos personas la aceptan a la vez, solo una encuentra la fila abierta.
    const { count } = await tx.invitacion.updateMany({ where: { id: invitacion.id, aceptadaEn: null }, data: { aceptadaEn: new Date() } });
    if (count === 0) throw invitacionNoEncontrada();
    return tx.usuario.create({
      data: { nombre: invitacion.nombre, email: invitacion.email, password: hash, rol: invitacion.rol, clinicaId: null },
      select: USUARIO_SELECT,
    });
  });
  return { usuario: serializeUsuario(creado) };
}

module.exports = { listar, invitar, revocar, cambiarEstado, consultar, aceptar };
