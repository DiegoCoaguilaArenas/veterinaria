'use strict';

const { logger } = require('../../src/config/logger');

/**
 * Espía los errores que la aplicación registra (`logger.error`). Con LOG_LEVEL=silent (tests/setup/env.js) no sale nada por
 * consola, pero las llamadas se siguen contando. Funciona también para `req.log` (el logger hijo de cada petición hereda el
 * método del logger base mientras no se cree con otro nivel). Jest lo restaura solo tras cada test (restoreMocks).
 *
 *   const errores = espiarErrores();
 *   ...
 *   expect(errores).toHaveBeenCalledWith(expect.objectContaining({ err: expect.any(Error) }), 'Error no controlado');
 */
function espiarErrores() {
  return jest.spyOn(logger, 'error');
}

module.exports = { espiarErrores };
