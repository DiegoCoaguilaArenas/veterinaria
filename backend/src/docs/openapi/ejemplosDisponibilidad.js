'use strict';

/** Datos de ejemplo de la documentación de la disponibilidad del veterinario (Dra. Lucía Fernández, Patitas Felices). */

const { IDS } = require('./ejemplos');

const SEMANA = [
  { diaSemana: 1, inicio: '09:00', fin: '13:00' },
  { diaSemana: 1, inicio: '15:00', fin: '19:00' },
  { diaSemana: 3, inicio: '09:00', fin: '13:00' },
  { diaSemana: 5, inicio: '09:00', fin: '13:00' },
];

const EXCEPCIONES = [
  { fecha: '2026-12-25', libre: true, bloques: [] },
  { fecha: '2026-12-31', libre: false, bloques: [{ inicio: '09:00', fin: '12:00' }] },
];

const HORARIO_GUARDAR = { semana: SEMANA, excepciones: EXCEPCIONES };

const HORARIO_VETERINARIO = {
  veterinarioId: IDS.vet1Patitas,
  zonaHoraria: 'America/Lima',
  definido: true,
  semana: SEMANA,
  excepciones: EXCEPCIONES,
};

const HORARIO_SIN_DEFINIR = { semana: [], excepciones: [] };

const DISPONIBILIDAD_PUBLICA = {
  fecha: '2026-12-01',
  zonaHoraria: 'America/Lima',
  restringido: true,
  bloques: [
    { inicio: '09:00', fin: '13:00' },
    { inicio: '15:00', fin: '19:00' },
  ],
  ocupados: [{ inicio: '10:00', fin: '10:30' }],
};

module.exports = { HORARIO_GUARDAR, HORARIO_VETERINARIO, HORARIO_SIN_DEFINIR, DISPONIBILIDAD_PUBLICA };
