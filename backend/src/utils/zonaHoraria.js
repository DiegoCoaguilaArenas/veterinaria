'use strict';

// Utilidades de zona horaria (IANA) sin dependencias: usan Intl. Puras: reciben fecha y zona, devuelven datos.

const { MS_POR_MIN, MS_POR_DIA } = require('./time');

const formateadores = new Map();

function formateador(zona) {
  if (!formateadores.has(zona)) {
    formateadores.set(
      zona,
      new Intl.DateTimeFormat('en-US', {
        timeZone: zona,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    );
  }
  return formateadores.get(zona);
}

function partes(instante, zona) {
  const p = {};
  for (const { type, value } of formateador(zona).formatToParts(instante)) p[type] = Number(value);
  return p;
}

/** Fecha y hora LOCAL (en `zona`) de un instante: { fecha: 'YYYY-MM-DD', minutos: 0..1439, diaSemana: 0 (domingo)..6 }. */
function partesLocales(instante, zona) {
  const f = new Date(instante);
  const p = partes(f, zona);
  const dos = (n) => String(n).padStart(2, '0');
  return {
    fecha: `${String(p.year).padStart(4, '0')}-${dos(p.month)}-${dos(p.day)}`,
    minutos: p.hour * 60 + p.minute,
    diaSemana: new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay(),
  };
}

/** Desfase de la zona respecto a UTC (ms) en un instante: positivo al este de Greenwich. */
function desfaseMs(instante, zona) {
  const f = new Date(instante);
  const p = partes(f, zona);
  const comoUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return comoUtc - Math.floor(f.getTime() / 1000) * 1000;
}

/** Instante UTC de las 00:00 locales de `fecha` ('YYYY-MM-DD') en `zona`. */
function inicioDiaLocalUTC(fecha, zona) {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const medianocheComoUtc = Date.UTC(anio, mes - 1, dia);
  // Dos pasadas: el desfase puede cambiar entre la medianoche «UTC» y la medianoche local (horario de verano).
  let inicio = medianocheComoUtc - desfaseMs(new Date(medianocheComoUtc), zona);
  inicio = medianocheComoUtc - desfaseMs(new Date(inicio), zona);
  return new Date(inicio);
}

/** Intervalo UTC [desde, hasta) que cubre el día local `fecha` en `zona`. */
function rangoDiaUTC(fecha, zona) {
  const desde = inicioDiaLocalUTC(fecha, zona);
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const siguiente = new Date(Date.UTC(anio, mes - 1, dia) + MS_POR_DIA);
  const hasta = inicioDiaLocalUTC(siguiente.toISOString().slice(0, 10), zona);
  return { desde, hasta };
}

/** Minutos desde la medianoche local de `fecha` hasta `instante` (puede ser < 0 o > 1440 si cae en otro día). */
function minutosDesdeInicioDia(instante, fecha, zona) {
  return Math.round((new Date(instante).getTime() - inicioDiaLocalUTC(fecha, zona).getTime()) / MS_POR_MIN);
}

module.exports = { partesLocales, desfaseMs, inicioDiaLocalUTC, rangoDiaUTC, minutosDesdeInicioDia };
