'use strict';

/** Datos de ejemplo de la documentación de las recomendaciones por especie (Patitas Felices). */

const { IDS } = require('./ejemplos');

const ID_RECOMENDACION = '3c8e5a14-7b92-4d06-a1f3-9e2d4b7c6a58';
const ID_RECOMENDACION_2 = 'b17d2f90-4e63-4a8c-8d15-6c9a0e3f5b21';

const RECOMENDACION = {
  id: ID_RECOMENDACION,
  especie: 'PERRO',
  especieNombre: 'Perro',
  categoria: 'CUIDADO',
  categoriaNombre: 'Cuidado',
  titulo: 'Paseos diarios',
  contenido: 'Un perro adulto necesita al menos dos paseos al día para gastar energía y mantener un peso saludable.',
  activa: true,
  autor: { id: IDS.vet1Patitas, nombre: 'Dra. Lucía Fernández' },
  esMia: true,
  puedeModificar: true,
  createdAt: '2026-11-28T09:00:00.000Z',
  updatedAt: '2026-11-28T09:00:00.000Z',
};

const RECOMENDACION_DE_OTRO = {
  ...RECOMENDACION,
  id: ID_RECOMENDACION_2,
  especie: 'GATO',
  especieNombre: 'Gato',
  categoria: 'LIMPIEZA',
  categoriaNombre: 'Limpieza',
  titulo: 'Limpieza del arenero',
  contenido: 'Retira los residuos del arenero a diario y cámbialo por completo una vez por semana.',
  autor: { id: IDS.vet2Patitas, nombre: 'Dr. Carlos Ramírez' },
  esMia: false,
  puedeModificar: false,
};

const aPublica = ({ activa, autor, esMia, puedeModificar, createdAt, ...resto }) => resto;

const META = { total: 2, pagina: 1, limite: 12, paginas: 1 };

module.exports = { RECOMENDACION, RECOMENDACION_DE_OTRO, aPublica, META, ID_RECOMENDACION };
