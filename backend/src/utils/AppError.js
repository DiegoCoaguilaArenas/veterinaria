'use strict';

/**
 * Error de negocio/HTTP controlado. El errorHandler lo convierte en la respuesta:
 *   { success:false, message, error:{ code, details? } }
 *
 * Uso: throw new AppError(409, 'HORARIO_NO_DISPONIBLE', 'El veterinario ya tiene una cita en ese horario');
 */
class AppError extends Error {
  /**
   * @param {number} status  Código HTTP.
   * @param {string} code    Código estable para el frontend (p. ej. 'SERVICIO_INACTIVO').
   * @param {string} message Mensaje legible, en español.
   * @param {*} [details]    Información adicional (p. ej. lista de campos inválidos).
   */
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

module.exports = AppError;
