'use strict';

// Utilidades de tiempo (src/utils/time.js) y helpers de reloj de las pruebas (tests/helpers/reloj.js).

const {
  MS_POR_MIN,
  MS_POR_DIA,
  addMinutes,
  addDays,
  semanaActualUTC,
  SOLO_FECHA,
  esDiaReal,
  hoyUTC,
} = require('../../src/utils/time');
const { AHORA, congelarReloj, moverReloj, restaurarReloj, enMin, enDias } = require('../helpers/reloj');

describe('utils/time', () => {
  it('constantes: minuto y día en milisegundos', () => {
    expect(MS_POR_MIN).toBe(60000);
    expect(MS_POR_DIA).toBe(86400000);
  });

  it('addMinutes suma (o resta) minutos y no muta la fecha original', () => {
    const base = new Date('2030-01-15T10:00:00Z');
    expect(addMinutes(base, 30).toISOString()).toBe('2030-01-15T10:30:00.000Z');
    expect(addMinutes(base, -15).toISOString()).toBe('2030-01-15T09:45:00.000Z');
    expect(addMinutes(base, 0).getTime()).toBe(base.getTime());
    expect(base.toISOString()).toBe('2030-01-15T10:00:00.000Z');
  });

  it('addDays suma días de 24 h en UTC (cruza meses y años)', () => {
    expect(addDays('2030-01-31T10:00:00Z', 1).toISOString()).toBe('2030-02-01T10:00:00.000Z');
    expect(addDays('2029-12-31T23:00:00Z', 1).toISOString()).toBe('2030-01-01T23:00:00.000Z');
    expect(addDays(new Date('2030-03-01T00:00:00Z'), -1).toISOString()).toBe('2030-02-28T00:00:00.000Z');
  });

  describe('semanaActualUTC: lunes 00:00 (incluido) a lunes siguiente 00:00 (excluido)', () => {
    it.each([
      ['lunes', '2030-01-14T12:00:00Z', '2030-01-14', '2030-01-21'],
      ['martes', '2030-01-15T00:00:00Z', '2030-01-14', '2030-01-21'],
      ['sábado', '2030-01-19T23:59:59.999Z', '2030-01-14', '2030-01-21'],
      ['domingo', '2030-01-20T10:00:00Z', '2030-01-14', '2030-01-21'],
      ['lunes siguiente a las 00:00', '2030-01-21T00:00:00Z', '2030-01-21', '2030-01-28'],
      ['domingo previo a un cambio de mes', '2030-03-03T12:00:00Z', '2030-02-25', '2030-03-04'],
      ['cruce de año', '2030-01-01T08:00:00Z', '2029-12-31', '2030-01-07'],
    ])('%s (%s)', (_nombre, ahora, desde, hasta) => {
      const semana = semanaActualUTC(new Date(ahora));
      expect(semana.desde.toISOString()).toBe(`${desde}T00:00:00.000Z`);
      expect(semana.hasta.toISOString()).toBe(`${hasta}T00:00:00.000Z`);
      expect(semana.desde.getUTCDay()).toBe(1); // lunes
      expect(semana.hasta.getTime() - semana.desde.getTime()).toBe(7 * MS_POR_DIA);
    });

    it('sin argumentos usa la hora del sistema', () => {
      congelarReloj();
      try {
        expect(semanaActualUTC().desde.toISOString()).toBe('2030-01-14T00:00:00.000Z');
      } finally {
        restaurarReloj();
      }
    });
  });
});

describe('utils/time: SOLO_FECHA, esDiaReal y hoyUTC', () => {
  afterEach(() => restaurarReloj());

  it('SOLO_FECHA acepta YYYY-MM-DD y rechaza otros formatos', () => {
    expect(SOLO_FECHA.test('2030-01-14')).toBe(true);
    for (const mal of ['15/03/2021', '2030-1-14', '2030-01-14T00:00:00Z', ' 2030-01-14', '2030-01-141', '']) {
      expect(SOLO_FECHA.test(mal)).toBe(false);
    }
  });

  it.each([
    ['2030-01-14', true],
    ['2030-02-28', true],
    ['2028-02-29', true], // bisiesto
    ['2030-12-31', true],
    ['2030-02-29', false], // no bisiesto
    ['2030-02-31', false],
    ['2030-04-31', false],
    ['2030-13-01', false],
    ['2030-00-10', false],
    ['2030-01-32', false],
    ['2030-01-00', false],
  ])('esDiaReal(%s) = %s', (fecha, esperado) => {
    expect(esDiaReal(fecha)).toBe(esperado);
  });

  it('hoyUTC devuelve YYYY-MM-DD del reloj congelado', () => {
    congelarReloj();
    expect(hoyUTC()).toBe('2030-01-14');
    expect(SOLO_FECHA.test(hoyUTC())).toBe(true);
  });

  it('hoyUTC lee el reloj en cada llamada y usa UTC', () => {
    congelarReloj(new Date('2030-01-14T23:59:59.999Z'));
    expect(hoyUTC()).toBe('2030-01-14');
    moverReloj(new Date('2030-01-15T00:00:00.000Z'));
    expect(hoyUTC()).toBe('2030-01-15');
    moverReloj(new Date('2031-12-31T23:30:00-05:00')); // = 2032-01-01T04:30Z
    expect(hoyUTC()).toBe('2032-01-01');
  });

  it('sin reloj falso devuelve la fecha real de hoy', () => {
    expect(hoyUTC()).toBe(new Date().toISOString().slice(0, 10));
  });
});

describe('helpers de reloj (tests/helpers/reloj.js)', () => {
  afterEach(() => restaurarReloj());

  it('AHORA es el lunes 2030-01-14 12:00 UTC', () => {
    expect(AHORA.toISOString()).toBe('2030-01-14T12:00:00.000Z');
    expect(AHORA.getUTCDay()).toBe(1);
  });

  it('congelarReloj fija Date (new Date() y Date.now()) y el tiempo no avanza', async () => {
    congelarReloj();
    expect(new Date().toISOString()).toBe(AHORA.toISOString());
    const t0 = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 15));
    expect(Date.now()).toBe(t0);
  });

  it('acepta otra fecha; moverReloj la cambia (Date, ms o ISO)', () => {
    congelarReloj(new Date('2031-05-05T05:05:05Z'));
    expect(new Date().toISOString()).toBe('2031-05-05T05:05:05.000Z');
    moverReloj(new Date('2031-05-06T00:00:00Z'));
    expect(new Date().toISOString()).toBe('2031-05-06T00:00:00.000Z');
    moverReloj(Date.parse('2032-01-01T00:00:00Z'));
    expect(new Date().toISOString()).toBe('2032-01-01T00:00:00.000Z');
  });

  it('los temporizadores siguen siendo REALES (setTimeout, setImmediate, nextTick, promesas)', async () => {
    congelarReloj();
    const orden = [];
    await new Promise((resolve) => {
      setTimeout(() => {
        orden.push('timeout');
        resolve();
      }, 5);
      setImmediate(() => orden.push('immediate'));
      process.nextTick(() => orden.push('tick'));
      Promise.resolve().then(() => orden.push('microtask'));
    });
    expect(orden.slice(0, 3).sort()).toEqual(['immediate', 'microtask', 'tick']);
    expect(orden[3]).toBe('timeout'); // el temporizador real (5 ms) es lo último
  });

  it('restaurarReloj devuelve la hora real', () => {
    congelarReloj();
    restaurarReloj();
    const real = Date.now();
    expect(Math.abs(real - new Date().getTime())).toBeLessThan(1000);
    expect(new Date().getUTCFullYear()).not.toBe(2030);
  });

  it('enMin suma minutos a AHORA (también negativos)', () => {
    expect(enMin(0)).toBe('2030-01-14T12:00:00.000Z');
    expect(enMin(15)).toBe('2030-01-14T12:15:00.000Z');
    expect(enMin(-30)).toBe('2030-01-14T11:30:00.000Z');
    expect(enMin(24 * 60)).toBe('2030-01-15T12:00:00.000Z');
  });

  it('enDias suma días a AHORA y fija la hora UTC (10:00 por defecto)', () => {
    expect(enDias(0)).toBe('2030-01-14T10:00:00.000Z');
    expect(enDias(1)).toBe('2030-01-15T10:00:00.000Z');
    expect(enDias(5, 15, 30)).toBe('2030-01-19T15:30:00.000Z');
    expect(enDias(-1, 9)).toBe('2030-01-13T09:00:00.000Z');
    expect(enDias(90)).toBe('2030-04-14T10:00:00.000Z');
  });

  it('las fechas de enMin/enDias no dependen del reloj del sistema', () => {
    const antes = [enMin(10), enDias(3)];
    congelarReloj(new Date('2040-01-01T00:00:00Z'));
    expect([enMin(10), enDias(3)]).toEqual(antes);
  });
});
