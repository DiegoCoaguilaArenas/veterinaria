'use strict';

// Constantes de la disponibilidad (horario) de los veterinarios.

// Zona horaria en la que se interpretan las horas del horario («09:00» = 09:00 en Lima). La clínica no guarda
// zona propia: todas las clínicas del proyecto están en el mismo huso. Las citas se guardan en UTC.
const ZONA_HORARIA = 'America/Lima';

const MAX_BLOQUES_POR_DIA = 2; // p. ej. mañana y tarde
const MAX_EXCEPCIONES = 60; // fechas puntuales por veterinario
const PASO_MIN = 15; // las horas del horario son múltiplos de 15 min
const MINUTOS_DIA = 24 * 60;

module.exports = { ZONA_HORARIA, MAX_BLOQUES_POR_DIA, MAX_EXCEPCIONES, PASO_MIN, MINUTOS_DIA };
