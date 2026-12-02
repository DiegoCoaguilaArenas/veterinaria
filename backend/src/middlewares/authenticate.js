'use strict';

const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { resolverSesion } = require('../utils/sesion');

/**
 * Autenticación por JWT (Authorization: Bearer <token>).
 *
 * El token SOLO identifica al usuario (sub). El rol y la clínica se recargan siempre desde la
 * base de datos (ver utils/sesion.js), de modo que un cambio de rol, una baja o la suspensión de
 * una clínica surten efecto de inmediato aunque el token siga vigente.
 *
 * Errores:
 *  - 401 TOKEN_INVALIDO       token ausente, malformado, con firma errónea o expirado
 *  - 401 USUARIO_INACTIVO     el usuario ya no existe o está desactivado
 *  - 403 CLINICA_SUSPENDIDA   personal de una clínica suspendida
 *
 * Deja: req.user = { id, rol, clinicaId }
 */
const authenticate = asyncHandler(async (req, _res, next) => {
  const [esquema, token] = (req.headers.authorization || '').split(' ');
  if (esquema !== 'Bearer' || !token) {
    throw new AppError(401, 'TOKEN_INVALIDO', 'Debes iniciar sesión para acceder a este recurso');
  }

  req.user = await resolverSesion(token);
  next();
});

module.exports = authenticate;
