'use strict';

// Constantes de las recomendaciones por especie (coinciden con el enum categoria_recomendacion de Prisma).

const CATEGORIA_RECOMENDACION = Object.freeze({
  LIMPIEZA: 'LIMPIEZA',
  CUIDADO: 'CUIDADO',
  ALIMENTACION: 'ALIMENTACION',
  COMPORTAMIENTO: 'COMPORTAMIENTO',
});

// Nombre legible de cada categoría (interfaz y respuestas).
const NOMBRE_CATEGORIA_RECOMENDACION = Object.freeze({
  LIMPIEZA: 'Limpieza',
  CUIDADO: 'Cuidado',
  ALIMENTACION: 'Alimentación',
  COMPORTAMIENTO: 'Comportamiento',
});

const TITULO_MIN = 3;
const TITULO_MAX = 100;
const CONTENIDO_MIN = 10;
const CONTENIDO_MAX = 2000;

module.exports = {
  CATEGORIA_RECOMENDACION,
  NOMBRE_CATEGORIA_RECOMENDACION,
  TITULO_MIN,
  TITULO_MAX,
  CONTENIDO_MIN,
  CONTENIDO_MAX,
};
