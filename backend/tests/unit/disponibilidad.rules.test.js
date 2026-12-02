'use strict';

// Reglas puras de la disponibilidad del veterinario (src/modules/disponibilidad/disponibilidad.rules.js).

const rules = require('../../src/modules/disponibilidad/disponibilidad.rules');

const b = (inicioMin, finMin) => ({ inicioMin, finMin });
const sem = (diaSemana, inicioMin, finMin) => ({ diaSemana, inicioMin, finMin });
const exc = (fecha, inicioMin = null, finMin = null, libre = false) => ({ fecha, libre, inicioMin, finMin });

describe('horaAMinutos / minutosAHora', () => {
  it.each([
    ['00:00', 0],
    ['09:30', 570],
    ['23:59', 1439],
    ['24:00', 1440],
  ])('%s <-> %i', (texto, minutos) => {
    expect(rules.horaAMinutos(texto)).toBe(minutos);
    expect(rules.minutosAHora(minutos)).toBe(texto);
  });

  it.each(['9:00', '24:01', '25:00', '12:60', '', 'abc', '12-30', null, undefined, 900])('rechaza %p', (texto) => {
    expect(rules.horaAMinutos(texto)).toBeNull();
  });
});

describe('validarBloquesDia', () => {
  it('acepta un bloque, dos bloques separados y dos pegados', () => {
    expect(rules.validarBloquesDia([b(540, 780)])).toBeNull();
    expect(rules.validarBloquesDia([b(540, 780), b(900, 1140)])).toBeNull();
    expect(rules.validarBloquesDia([b(540, 780), b(780, 1140)])).toBeNull(); // uno termina donde empieza el otro
    expect(rules.validarBloquesDia([])).toBeNull();
  });

  it('acepta los bloques en cualquier orden', () => {
    expect(rules.validarBloquesDia([b(900, 1140), b(540, 780)])).toBeNull();
  });

  it('rechaza más de dos bloques', () => {
    expect(rules.validarBloquesDia([b(0, 60), b(120, 180), b(240, 300)])).toMatch(/máximo 2/);
  });

  it('rechaza bloques solapados', () => {
    expect(rules.validarBloquesDia([b(540, 780), b(720, 900)])).toMatch(/solapar/);
  });

  it('rechaza fin <= inicio y horas fuera del día', () => {
    expect(rules.validarBloquesDia([b(600, 600)])).toMatch(/posterior/);
    expect(rules.validarBloquesDia([b(700, 600)])).toMatch(/posterior/);
    expect(rules.validarBloquesDia([b(-15, 60)])).toMatch(/00:00 y 24:00/);
    expect(rules.validarBloquesDia([b(0, 1455)])).toMatch(/00:00 y 24:00/);
  });

  it('rechaza horas que no son múltiplo de 15 minutos y valores no enteros', () => {
    expect(rules.validarBloquesDia([b(545, 600)])).toMatch(/15 minutos/);
    expect(rules.validarBloquesDia([b(540, 610)])).toMatch(/15 minutos/);
    expect(rules.validarBloquesDia([b(540.5, 600)])).toBe('Hora no válida');
    expect(rules.validarBloquesDia([b(null, 600)])).toBe('Hora no válida');
  });
});

describe('horarioDelDia', () => {
  const semana = [sem(1, 540, 780), sem(1, 900, 1140), sem(3, 540, 780)]; // lunes (dos bloques) y miércoles
  const vacio = { semana: [], excepciones: [] };

  it('sin semana tipo ni excepciones no hay restricciones (null)', () => {
    expect(rules.horarioDelDia(vacio, '2030-01-15', 2)).toBeNull();
  });

  it('con semana tipo devuelve los bloques del día de la semana, ordenados', () => {
    const horario = { semana: [sem(1, 900, 1140), sem(1, 540, 780)], excepciones: [] };
    expect(rules.horarioDelDia(horario, '2030-01-14', 1)).toEqual([b(540, 780), b(900, 1140)]);
  });

  it('un día que la semana tipo no incluye es un día sin atención ([])', () => {
    expect(rules.horarioDelDia({ semana, excepciones: [] }, '2030-01-15', 2)).toEqual([]); // martes
    expect(rules.horarioDelDia({ semana, excepciones: [] }, '2030-01-20', 0)).toEqual([]); // domingo
  });

  it('una excepción con bloques REEMPLAZA la semana tipo de esa fecha, sin tocar las demás', () => {
    const horario = { semana, excepciones: [exc('2030-01-14', 600, 720)] };
    expect(rules.horarioDelDia(horario, '2030-01-14', 1)).toEqual([b(600, 720)]);
    expect(rules.horarioDelDia(horario, '2030-01-21', 1)).toEqual([b(540, 780), b(900, 1140)]); // otro lunes
  });

  it('una excepción «libre» deja el día sin atención aunque la semana tipo lo incluya', () => {
    const horario = { semana, excepciones: [exc('2030-01-14', null, null, true)] };
    expect(rules.horarioDelDia(horario, '2030-01-14', 1)).toEqual([]);
  });

  it('una excepción con bloques abre un día que la semana tipo no incluye', () => {
    const horario = { semana, excepciones: [exc('2030-01-15', 600, 720)] };
    expect(rules.horarioDelDia(horario, '2030-01-15', 2)).toEqual([b(600, 720)]);
  });

  it('sin semana tipo, una excepción solo afecta a su fecha; el resto de días sigue sin restricción', () => {
    const horario = { semana: [], excepciones: [exc('2030-01-15', 600, 720), exc('2030-01-16', null, null, true)] };
    expect(rules.horarioDelDia(horario, '2030-01-15', 2)).toEqual([b(600, 720)]);
    expect(rules.horarioDelDia(horario, '2030-01-16', 3)).toEqual([]);
    expect(rules.horarioDelDia(horario, '2030-01-17', 4)).toBeNull();
  });

  it('dos bloques en la misma fecha excepcional se devuelven ordenados', () => {
    const horario = { semana: [], excepciones: [exc('2030-01-15', 900, 1000), exc('2030-01-15', 540, 600)] };
    expect(rules.horarioDelDia(horario, '2030-01-15', 2)).toEqual([b(540, 600), b(900, 1000)]);
  });
});

describe('tramoDentroDeBloques y citaDentroDeHorario', () => {
  const bloques = [b(540, 780), b(900, 1140)]; // 09:00-13:00 y 15:00-19:00

  it('un tramo que cabe entero en un bloque está dentro (los extremos incluidos)', () => {
    expect(rules.tramoDentroDeBloques(bloques, 540, 570)).toBe(true);
    expect(rules.tramoDentroDeBloques(bloques, 750, 780)).toBe(true); // termina justo al cierre
    expect(rules.tramoDentroDeBloques(bloques, 900, 1140)).toBe(true);
  });

  it('un tramo que se sale del bloque, cae en el hueco o abarca dos bloques está fuera', () => {
    expect(rules.tramoDentroDeBloques(bloques, 765, 795)).toBe(false); // termina 15 min tarde
    expect(rules.tramoDentroDeBloques(bloques, 525, 555)).toBe(false); // empieza antes
    expect(rules.tramoDentroDeBloques(bloques, 800, 830)).toBe(false); // hueco del almuerzo
    expect(rules.tramoDentroDeBloques(bloques, 720, 960)).toBe(false); // une los dos
  });

  it('citaDentroDeHorario: null (sin restricción) siempre es true; [] (sin atención) siempre es false', () => {
    expect(rules.citaDentroDeHorario(null, 3 * 60, 30)).toBe(true);
    expect(rules.citaDentroDeHorario([], 600, 30)).toBe(false);
  });

  it('citaDentroDeHorario suma la duración al inicio', () => {
    expect(rules.citaDentroDeHorario(bloques, 750, 30)).toBe(true); // 12:30-13:00
    expect(rules.citaDentroDeHorario(bloques, 750, 45)).toBe(false); // 12:30-13:15
    expect(rules.citaDentroDeHorario([b(1320, 1440)], 1410, 30)).toBe(true); // termina justo a medianoche
    expect(rules.citaDentroDeHorario([b(1320, 1440)], 1425, 30)).toBe(false); // cruzaría la medianoche
  });
});

describe('ordenar y bloqueAApi', () => {
  it('ordenar no muta la lista original', () => {
    const original = [b(900, 1000), b(540, 600)];
    expect(rules.ordenar(original)).toEqual([b(540, 600), b(900, 1000)]);
    expect(original[0]).toEqual(b(900, 1000));
  });

  it('bloqueAApi devuelve inicio y fin como HH:MM', () => {
    expect(rules.bloqueAApi(b(540, 1440))).toEqual({ inicio: '09:00', fin: '24:00' });
  });
});
