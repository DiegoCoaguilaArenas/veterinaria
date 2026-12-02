'use strict';

// Especies de las mascotas en adopción (lista cerrada: permite filtrar de forma fiable). La columna es VarChar, no un
// enum de PostgreSQL: una especie nueva no exige migración, solo añadirla aquí.
const ESPECIES_ADOPCION = Object.freeze({
  PERRO: 'Perro',
  GATO: 'Gato',
  CONEJO: 'Conejo',
  AVE: 'Ave',
  OTRO: 'Otro',
});

const CLAVES_ESPECIE = Object.freeze(Object.keys(ESPECIES_ADOPCION));

// Catálogo para la interfaz (filtros y formularios): [{ clave, nombre }].
const catalogoEspecies = () => CLAVES_ESPECIE.map((clave) => ({ clave, nombre: ESPECIES_ADOPCION[clave] }));

module.exports = { ESPECIES_ADOPCION, CLAVES_ESPECIE, catalogoEspecies };
