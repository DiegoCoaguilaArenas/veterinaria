'use strict';

/**
 * Reglas de negocio PURAS de la disponibilidad del veterinario (sin Prisma, sin Express): reciben datos y
 * devuelven datos, así que se prueban sin base de datos.
 *
 * Modelo: «semana tipo» (bloques por día de la semana, que se repiten) + «excepciones» por fecha (día libre
 * o bloques que REEMPLAZAN la semana tipo de ese día). Las horas son minutos desde la medianoche local.
 *
 * Un veterinario sin ninguna fila de semana tipo ni excepción NO tiene restricciones (comportamiento anterior).
 */

const { MAX_BLOQUES_POR_DIA, PASO_MIN, MINUTOS_DIA } = require('../../constants/horario');

const HORA = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** 'HH:MM' (o '24:00' para el fin del día) -> minutos; null si el formato no es válido. */
function horaAMinutos(texto) {
  if (texto === '24:00') return MINUTOS_DIA;
  if (typeof texto !== 'string' || !HORA.test(texto)) return null;
  const [h, m] = texto.split(':').map(Number);
  return h * 60 + m;
}

/** Minutos -> 'HH:MM' (1440 -> '24:00'). */
function minutosAHora(minutos) {
  const dos = (n) => String(n).padStart(2, '0');
  return `${dos(Math.floor(minutos / 60))}:${dos(minutos % 60)}`;
}

/**
 * Valida los bloques de UN día (cada uno { inicioMin, finMin }): 0 <= inicio < fin <= 1440, múltiplos de 15 min,
 * máximo MAX_BLOQUES_POR_DIA y sin solaparse (que uno termine donde empieza otro está permitido).
 * @returns {string|null} mensaje del primer problema o null si son válidos.
 */
function validarBloquesDia(bloques) {
  if (bloques.length > MAX_BLOQUES_POR_DIA) {
    return `Como máximo ${MAX_BLOQUES_POR_DIA} bloques por día`;
  }
  for (const b of bloques) {
    if (!Number.isInteger(b.inicioMin) || !Number.isInteger(b.finMin)) return 'Hora no válida';
    if (b.inicioMin < 0 || b.finMin > MINUTOS_DIA) return 'Las horas deben estar entre 00:00 y 24:00';
    if (b.finMin <= b.inicioMin) return 'La hora de fin debe ser posterior a la de inicio';
    if (b.inicioMin % PASO_MIN !== 0 || b.finMin % PASO_MIN !== 0) {
      return `Las horas deben ser múltiplos de ${PASO_MIN} minutos`;
    }
  }
  const ordenados = ordenar(bloques);
  for (let i = 1; i < ordenados.length; i += 1) {
    if (ordenados[i].inicioMin < ordenados[i - 1].finMin) return 'Los bloques del mismo día no pueden solaparse';
  }
  return null;
}

/** Copia ordenada por hora de inicio, solo con { inicioMin, finMin } (sin día ni fecha). */
function ordenar(bloques) {
  return bloques
    .map((b) => ({ inicioMin: b.inicioMin, finMin: b.finMin }))
    .sort((a, b) => a.inicioMin - b.inicioMin || a.finMin - b.finMin);
}

/**
 * Horario aplicable a una fecha concreta.
 *
 * @param {{ semana: { diaSemana: number, inicioMin: number, finMin: number }[],
 *           excepciones: { fecha: string, libre: boolean, inicioMin: number|null, finMin: number|null }[] }} horario
 * @param {string} fecha 'YYYY-MM-DD' (local de la clínica)
 * @param {number} diaSemana 0 (domingo) ... 6 (sábado) de esa fecha
 * @returns {null | { inicioMin: number, finMin: number }[]}
 *   null  -> sin restricciones (el veterinario no definió horario para ese día);
 *   []    -> día sin atención (libre, o la semana tipo no incluye ese día);
 *   [...] -> bloques de atención ordenados.
 */
function horarioDelDia(horario, fecha, diaSemana) {
  const delDia = horario.excepciones.filter((e) => e.fecha === fecha);
  if (delDia.length > 0) {
    if (delDia.some((e) => e.libre)) return [];
    return ordenar(delDia);
  }
  if (horario.semana.length === 0) return null;
  return ordenar(horario.semana.filter((b) => b.diaSemana === diaSemana));
}

/** ¿El tramo [inicioMin, finMin) cabe ENTERO dentro de alguno de los bloques? */
function tramoDentroDeBloques(bloques, inicioMin, finMin) {
  return bloques.some((b) => inicioMin >= b.inicioMin && finMin <= b.finMin);
}

/**
 * Evalúa una cita contra el horario del día en que empieza.
 * @param {null | { inicioMin: number, finMin: number }[]} bloques  resultado de horarioDelDia
 * @param {number} inicioMin  minuto local de inicio
 * @param {number} duracionMin  duración de la cita (fechaFin - fechaHora)
 * @returns {boolean} true si no hay restricción o la cita cabe en un bloque.
 */
function citaDentroDeHorario(bloques, inicioMin, duracionMin) {
  if (bloques === null) return true;
  return tramoDentroDeBloques(bloques, inicioMin, inicioMin + duracionMin);
}

/** Bloque de la API ({ inicio: 'HH:MM', fin: 'HH:MM' }) desde el interno. */
const bloqueAApi = (b) => ({ inicio: minutosAHora(b.inicioMin), fin: minutosAHora(b.finMin) });

module.exports = {
  horaAMinutos,
  minutosAHora,
  validarBloquesDia,
  ordenar,
  horarioDelDia,
  tramoDentroDeBloques,
  citaDentroDeHorario,
  bloqueAApi,
};
