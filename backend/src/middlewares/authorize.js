'use strict';

const AppError = require('../utils/AppError');

/**
 * Autorización por rol. Debe ir DESPUÉS de authenticate.
 * authorize('ADMIN_CLINICA', 'VETERINARIO') -> 403 ROL_NO_PERMITIDO si el rol no está en la lista.
 */
function authorize(...roles) {
  const permitidos = roles.flat();
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'TOKEN_INVALIDO', 'Debes iniciar sesión para acceder a este recurso'));
    }
    if (!permitidos.includes(req.user.rol)) {
      return next(new AppError(403, 'ROL_NO_PERMITIDO', 'Tu rol no tiene permiso para realizar esta acción'));
    }
    return next();
  };
}

module.exports = authorize;
