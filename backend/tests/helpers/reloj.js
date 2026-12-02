'use strict';

/**
 * Reloj congelado SOLO para `Date` (suites HTTP y reglas que usan "ahora" por defecto).
 *
 * Se mantienen REALES los temporizadores (setTimeout, setImmediate, nextTick, ...): así bcrypt,
 * supertest y el servidor HTTP no se cuelgan. Solo se falsea la hora (Date / Date.now).
 *
 * IMPORTANTE para las suites HTTP: firma los tokens (bearer/tokenDe) DESPUÉS de congelar o mover
 * el reloj, en el mismo test que hace la petición. Un token firmado a las 12:00 (exp = +1 h) y
 * usado tras `moverReloj` varios días adelante llegaría expirado (401 TOKEN_INVALIDO).
 *
 * Uso típico:
 *   beforeEach(() => { congelarReloj(); db.$reset(); esc = crearEscenario(db); });
 *   afterEach(() => restaurarReloj());
 */

// Lunes 14 de enero de 2030, 12:00 UTC. Sirve de "ahora" en las pruebas de citas.
const AHORA = new Date('2030-01-14T12:00:00.000Z');

const MS_MIN = 60 * 1000;
const MS_DIA = 24 * 60 * MS_MIN;

// Todo lo que NO es la hora: se deja con su implementación real.
const NO_FALSEAR = [
  'nextTick',
  'setImmediate',
  'clearImmediate',
  'setTimeout',
  'clearTimeout',
  'setInterval',
  'clearInterval',
  'queueMicrotask',
  'hrtime',
  'performance',
];

/** Congela `Date` en `fecha` (por defecto AHORA). Llamar de nuevo reinstala el reloj. */
function congelarReloj(fecha = AHORA) {
  jest.useFakeTimers({ now: fecha, doNotFake: NO_FALSEAR });
}

/** Mueve el reloj congelado a otra fecha (Date, ISO o ms). Requiere congelarReloj() previo. */
function moverReloj(fechaOMs) {
  jest.setSystemTime(fechaOMs);
}

/** Devuelve el reloj real. Llamar en afterEach. */
function restaurarReloj() {
  jest.useRealTimers();
}

/** ISO de AHORA + n minutos (n puede ser negativo). */
function enMin(n) {
  return new Date(AHORA.getTime() + n * MS_MIN).toISOString();
}

/** ISO de (AHORA + n días) a las hh:mm UTC (segundos y milisegundos a cero). */
function enDias(n, hh = 10, mm = 0) {
  const fecha = new Date(AHORA.getTime() + n * MS_DIA);
  fecha.setUTCHours(hh, mm, 0, 0);
  return fecha.toISOString();
}

module.exports = { AHORA, congelarReloj, moverReloj, restaurarReloj, enMin, enDias };
