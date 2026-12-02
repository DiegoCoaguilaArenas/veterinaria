'use strict';

// Utilidades de zona horaria (src/utils/zonaHoraria.js). La clínica usa America/Lima (UTC-5, sin horario de verano);
// también se prueba una zona con horario de verano para que la lógica no dependa de un desfase fijo.

const { partesLocales, desfaseMs, inicioDiaLocalUTC, rangoDiaUTC, minutosDesdeInicioDia } = require('../../src/utils/zonaHoraria');

const LIMA = 'America/Lima';
const MS_HORA = 3600 * 1000;

describe('partesLocales', () => {
  it('convierte un instante UTC a fecha, minutos y día de la semana locales', () => {
    // 2030-01-15 10:00Z = 05:00 en Lima, martes (2).
    expect(partesLocales(new Date('2030-01-15T10:00:00Z'), LIMA)).toEqual({ fecha: '2030-01-15', minutos: 300, diaSemana: 2 });
  });

  it('cruza al día anterior cuando la hora UTC es temprana', () => {
    // 2030-01-15 03:30Z = 22:30 del lunes 14 en Lima.
    expect(partesLocales('2030-01-15T03:30:00Z', LIMA)).toEqual({ fecha: '2030-01-14', minutos: 22 * 60 + 30, diaSemana: 1 });
  });

  it('la medianoche local es el minuto 0 (no 24:00) y un domingo es 0', () => {
    expect(partesLocales('2030-01-20T05:00:00Z', LIMA)).toEqual({ fecha: '2030-01-20', minutos: 0, diaSemana: 0 });
  });

  it('acepta cadenas ISO además de Date', () => {
    expect(partesLocales('2030-06-01T17:15:00Z', LIMA).minutos).toBe(12 * 60 + 15);
  });
});

describe('desfaseMs', () => {
  it('Lima está 5 horas por detrás de UTC todo el año', () => {
    expect(desfaseMs(new Date('2030-01-15T10:00:00Z'), LIMA)).toBe(-5 * MS_HORA);
    expect(desfaseMs(new Date('2030-07-15T10:00:00Z'), LIMA)).toBe(-5 * MS_HORA);
  });

  it('una zona con horario de verano cambia de desfase entre invierno y verano', () => {
    expect(desfaseMs(new Date('2030-01-15T12:00:00Z'), 'Europe/Madrid')).toBe(1 * MS_HORA);
    expect(desfaseMs(new Date('2030-07-15T12:00:00Z'), 'Europe/Madrid')).toBe(2 * MS_HORA);
  });
});

describe('inicioDiaLocalUTC y rangoDiaUTC', () => {
  it('las 00:00 de Lima son las 05:00 UTC', () => {
    expect(inicioDiaLocalUTC('2030-01-15', LIMA).toISOString()).toBe('2030-01-15T05:00:00.000Z');
  });

  it('el rango de un día de Lima dura 24 h y termina donde empieza el siguiente', () => {
    const { desde, hasta } = rangoDiaUTC('2030-01-15', LIMA);
    expect(desde.toISOString()).toBe('2030-01-15T05:00:00.000Z');
    expect(hasta.toISOString()).toBe('2030-01-16T05:00:00.000Z');
  });

  it('cruza fin de mes y de año', () => {
    expect(rangoDiaUTC('2030-12-31', LIMA).hasta.toISOString()).toBe('2031-01-01T05:00:00.000Z');
    expect(rangoDiaUTC('2028-02-29', LIMA).hasta.toISOString()).toBe('2028-03-01T05:00:00.000Z');
  });

  it('en una zona con horario de verano el día del cambio dura 23 h', () => {
    // Madrid, 2030-03-31: a las 02:00 locales los relojes pasan a las 03:00.
    const { desde, hasta } = rangoDiaUTC('2030-03-31', 'Europe/Madrid');
    expect((hasta - desde) / MS_HORA).toBe(23);
  });
});

describe('minutosDesdeInicioDia', () => {
  it('mide desde la medianoche local, con valores fuera de 0..1440 si el instante cae en otro día', () => {
    expect(minutosDesdeInicioDia('2030-01-15T14:30:00Z', '2030-01-15', LIMA)).toBe(9 * 60 + 30);
    expect(minutosDesdeInicioDia('2030-01-15T04:00:00Z', '2030-01-15', LIMA)).toBe(-60);
    expect(minutosDesdeInicioDia('2030-01-16T06:00:00Z', '2030-01-15', LIMA)).toBe(24 * 60 + 60);
  });
});
