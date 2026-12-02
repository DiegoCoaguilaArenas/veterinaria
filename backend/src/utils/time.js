'use strict';

// Utilidades de tiempo (todo en UTC; las fechas viajan como ISO 8601 con offset).

const MS_POR_MIN = 60 * 1000;
const MS_POR_DIA = 24 * 60 * MS_POR_MIN;

const addMinutes = (fecha, minutos) => new Date(new Date(fecha).getTime() + minutos * MS_POR_MIN);
const addDays = (fecha, dias) => new Date(new Date(fecha).getTime() + dias * MS_POR_DIA);

/**
 * Semana actual en UTC: de lunes 00:00 (incluido) a lunes siguiente 00:00 (excluido).
 * Es solo el valor por defecto del listado de citas; el frontend envía desde/hasta.
 */
function semanaActualUTC(ahora = new Date()) {
  const inicioDia = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), ahora.getUTCDate()));
  const diasDesdeLunes = (inicioDia.getUTCDay() + 6) % 7; // lunes = 0 ... domingo = 6
  const desde = addDays(inicioDia, -diasDesdeLunes);
  return { desde, hasta: addDays(desde, 7) };
}

// Fecha sin hora: YYYY-MM-DD.
const SOLO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

// `new Date('2030-02-31')` NO da "Invalid Date" en V8: desborda a 2030-03-03. Se comprueba que
// el día exista reconstruyendo la fecha y comparando año/mes/día.
function esDiaReal(valor) {
  const [anio, mes, dia] = valor.split('-').map(Number);
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  return f.getUTCFullYear() === anio && f.getUTCMonth() === mes - 1 && f.getUTCDate() === dia;
}

/** Hoy en UTC como 'YYYY-MM-DD'. Lee el reloj en cada llamada (respeta el reloj falso de Jest). */
function hoyUTC() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = { MS_POR_MIN, MS_POR_DIA, addMinutes, addDays, semanaActualUTC, SOLO_FECHA, esDiaReal, hoyUTC };
