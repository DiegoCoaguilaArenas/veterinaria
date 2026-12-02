'use strict';

const AppError = require('./AppError');

/**
 * Patrón anti-olvido de tenant: toda función de servicio que toca datos de una clínica
 * recibe `tenantId` como PRIMER parámetro y llama a assertTenant(tenantId) al inicio.
 * Si por un bug llega undefined/null, falla con 500 en vez de consultar sin filtro.
 */
function assertTenant(tenantId) {
  if (!tenantId) {
    throw new AppError(
      500,
      'TENANT_REQUERIDO',
      'Error interno del servidor: falta el contexto de clínica (tenantId)'
    );
  }
  return tenantId;
}

module.exports = { assertTenant };
