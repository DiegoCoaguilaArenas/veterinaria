'use strict';

const AppError = require('../utils/AppError');

/**
 * Fija el tenant de la petición. Debe ir DESPUÉS de authenticate.
 * Exige que el usuario pertenezca a una clínica (ADMIN_CLINICA / VETERINARIO); SUPER_ADMIN y
 * CLIENTE tienen clinicaId = null y reciben 403 SIN_CLINICA.
 *
 * El tenant sale SIEMPRE del usuario autenticado (recargado desde BD), nunca del body ni de la
 * URL. Las rutas mixtas (citas) no lo usan y resuelven el tenant dentro del servicio.
 *
 * Deja: req.tenantId
 */
function tenantScope(req, _res, next) {
  if (!req.user || !req.user.clinicaId) {
    return next(new AppError(403, 'SIN_CLINICA', 'Tu usuario no está asociado a ninguna clínica'));
  }
  req.tenantId = req.user.clinicaId;
  return next();
}

module.exports = tenantScope;
