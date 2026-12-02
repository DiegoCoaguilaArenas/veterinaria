'use strict';

const jwt = require('jsonwebtoken');
const env = require('../config/env');
const prisma = require('../config/prisma');
const AppError = require('./AppError');
const { ESTADO_CLINICA } = require('../constants/estados');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resuelve la sesión de un JWT (el mismo que usa el middleware `authenticate` y el handshake del chat).
 *
 * El token SOLO identifica al usuario (sub). El rol y la clínica se recargan siempre desde la
 * base de datos, de modo que un cambio de rol, una baja o la suspensión de una clínica
 * surten efecto de inmediato aunque el token siga vigente.
 *
 * Errores (AppError):
 *  - 401 TOKEN_INVALIDO       token malformado, con firma errónea, algoritmo distinto o expirado
 *  - 401 USUARIO_INACTIVO     el usuario ya no existe o está desactivado
 *  - 403 CLINICA_SUSPENDIDA   personal de una clínica suspendida
 *
 * @param {string} token JWT sin el prefijo "Bearer ".
 * @returns {Promise<{ id: string, rol: string, clinicaId: string|null }>}
 */
async function resolverSesion(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    const mensaje = err.name === 'TokenExpiredError'
      ? 'Tu sesión expiró, inicia sesión nuevamente'
      : 'Token de autenticación inválido';
    throw new AppError(401, 'TOKEN_INVALIDO', mensaje);
  }

  if (typeof payload.sub !== 'string' || !UUID_RE.test(payload.sub)) {
    throw new AppError(401, 'TOKEN_INVALIDO', 'Token de autenticación inválido');
  }

  // Usuario es una entidad global (no un recurso de tenant): se busca por su id.
  const usuario = await prisma.usuario.findUnique({
    where: { id: payload.sub },
    select: {
      id: true,
      rol: true,
      clinicaId: true,
      activo: true,
      clinica: { select: { estado: true } },
    },
  });

  if (!usuario || !usuario.activo) {
    throw new AppError(401, 'USUARIO_INACTIVO', 'Tu usuario no existe o está desactivado');
  }

  if (usuario.clinica && usuario.clinica.estado === ESTADO_CLINICA.SUSPENDIDA) {
    throw new AppError(403, 'CLINICA_SUSPENDIDA', 'La clínica a la que perteneces está suspendida');
  }

  return { id: usuario.id, rol: usuario.rol, clinicaId: usuario.clinicaId };
}

module.exports = { resolverSesion };
