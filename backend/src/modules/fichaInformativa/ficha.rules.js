'use strict';

// Reglas puras de la ficha informativa de una clínica (sin acceso a BD).

const { contieneHtml } = require('../recomendaciones/recomendacion.rules');

const CAMPOS_FICHA = Object.freeze(['descripcion', 'sitioWeb', 'facebook', 'instagram', 'horarioTexto']);

/** Vista de la ficha: siempre los cinco campos (null si no hay fila o el campo está vacío). */
function serializarFicha(fila) {
  const salida = {};
  for (const campo of CAMPOS_FICHA) salida[campo] = fila?.[campo] ?? null;
  return salida;
}

module.exports = { CAMPOS_FICHA, contieneHtml, serializarFicha };
