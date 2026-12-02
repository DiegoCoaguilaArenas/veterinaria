'use strict';

const AppError = require('../utils/AppError');

// Cualquier ruta no registrada termina aquí -> 404 con el formato estándar de error.
function notFound(req, _res, next) {
  next(new AppError(404, 'RUTA_NO_ENCONTRADA', `Ruta no encontrada: ${req.method} ${req.originalUrl}`));
}

module.exports = notFound;
