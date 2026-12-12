import { describe, expect, it } from 'vitest';
import {
  DIAS_SEMANA,
  aHora,
  aMinutos,
  bloquesDelDia,
  businessHoursDe,
  editorAPayload,
  estadoDeHora,
  hayProblemas,
  horarioAEditor,
  problemaDeBloques,
  problemasDelEditor,
  textoBloques,
} from './disponibilidad';

const bloque = (inicio, fin) => ({ inicio, fin });

describe('aMinutos / aHora', () => {
  it.each([
    ['00:00', 0],
    ['09:30', 570],
    ['23:59', 1439],
    ['24:00', 1440],
  ])('%s <-> %i', (hora, minutos) => {
    expect(aMinutos(hora)).toBe(minutos);
    expect(aHora(minutos)).toBe(hora);
  });

  it.each(['9:00', '24:30', '25:00', '12:60', '', null, undefined, 'abc'])('aMinutos(%j) no es una hora válida', (hora) => {
    expect(aMinutos(hora)).toBeNaN();
  });
});

describe('estadoDeHora', () => {
  const restringido = { restringido: true, bloques: [bloque('09:00', '13:00'), bloque('15:00', '19:00')], ocupados: [bloque('10:00', '10:30')] };

  it('sin datos (aún no se conoce el horario) no restringe nada', () => {
    expect(estadoDeHora(null, '03:00')).toBe('LIBRE');
    expect(estadoDeHora(undefined, '03:00', 90)).toBe('LIBRE');
  });

  it('sin restricción todo está libre salvo lo ocupado', () => {
    const libre = { restringido: false, bloques: [], ocupados: [bloque('10:00', '10:30')] };
    expect(estadoDeHora(libre, '03:00')).toBe('LIBRE');
    expect(estadoDeHora(libre, '10:00')).toBe('OCUPADA');
  });

  it('dentro de un bloque y sin choque está LIBRE (incluido el último tramo)', () => {
    expect(estadoDeHora(restringido, '09:00')).toBe('LIBRE');
    expect(estadoDeHora(restringido, '12:30')).toBe('LIBRE'); // termina justo a las 13:00
    expect(estadoDeHora(restringido, '18:30')).toBe('LIBRE');
  });

  it('fuera de los bloques es FUERA (antes, en el hueco, después o si la cita no cabe)', () => {
    expect(estadoDeHora(restringido, '08:30')).toBe('FUERA');
    expect(estadoDeHora(restringido, '13:00')).toBe('FUERA');
    expect(estadoDeHora(restringido, '14:30')).toBe('FUERA');
    expect(estadoDeHora(restringido, '19:00')).toBe('FUERA');
    expect(estadoDeHora(restringido, '12:45', 30)).toBe('FUERA'); // 12:45-13:15 se sale
    expect(estadoDeHora(restringido, '12:00', 90)).toBe('FUERA'); // un servicio largo no cabe en lo que queda
  });

  it('un día que no atiende (bloques vacíos) deja todo FUERA', () => {
    expect(estadoDeHora({ restringido: true, bloques: [], ocupados: [] }, '10:00')).toBe('FUERA');
  });

  it('un choque con una cita ocupada gana a «fuera de horario» y se calcula con la duración', () => {
    expect(estadoDeHora(restringido, '10:00')).toBe('OCUPADA');
    expect(estadoDeHora(restringido, '09:30', 60)).toBe('OCUPADA'); // 09:30-10:30 pisa 10:00-10:30
    expect(estadoDeHora(restringido, '10:30')).toBe('LIBRE'); // empieza justo cuando termina la ocupada
    expect(estadoDeHora(restringido, '09:30')).toBe('LIBRE'); // termina justo cuando empieza la ocupada
    expect(estadoDeHora({ ...restringido, ocupados: [bloque('03:00', '04:00')] }, '03:30')).toBe('OCUPADA');
  });

  it('una hora mal formada no restringe', () => {
    expect(estadoDeHora(restringido, 'xx')).toBe('LIBRE');
  });
});

describe('textoBloques', () => {
  it('lista los bloques o avisa de que no atiende', () => {
    expect(textoBloques([bloque('09:00', '13:00'), bloque('15:00', '19:00')])).toBe('09:00–13:00 · 15:00–19:00');
    expect(textoBloques([])).toBe('No atiende ese día');
    expect(textoBloques()).toBe('No atiende ese día');
  });
});

describe('editor: conversión', () => {
  const horario = {
    semana: [
      { diaSemana: 1, inicio: '15:00', fin: '19:00' },
      { diaSemana: 1, inicio: '09:00', fin: '13:00' },
      { diaSemana: 0, inicio: '10:00', fin: '12:00' },
    ],
    excepciones: [
      { fecha: '2030-02-05', libre: true, bloques: [] },
      { fecha: '2030-02-06', libre: false, bloques: [bloque('10:00', '12:00')] },
    ],
  };

  it('horarioAEditor agrupa por día y ordena los bloques por hora', () => {
    const editor = horarioAEditor(horario);
    expect(editor.semana[1]).toEqual([bloque('09:00', '13:00'), bloque('15:00', '19:00')]);
    expect(editor.semana[0]).toEqual([bloque('10:00', '12:00')]);
    expect(editor.excepciones).toEqual(horario.excepciones);
  });

  it('un horario vacío o nulo da un editor vacío', () => {
    expect(horarioAEditor(null)).toEqual({ semana: {}, excepciones: [] });
    expect(horarioAEditor({ semana: [], excepciones: [] })).toEqual({ semana: {}, excepciones: [] });
  });

  it('editorAPayload va de lunes a domingo, ordena las excepciones por fecha y omite los bloques de un día libre', () => {
    const payload = editorAPayload({
      semana: { 0: [bloque('10:00', '12:00')], 1: [bloque('09:00', '13:00')] },
      excepciones: [
        { fecha: '2030-02-06', libre: false, bloques: [bloque('10:00', '12:00')] },
        { fecha: '2030-02-05', libre: true, bloques: [] },
      ],
    });
    expect(payload.semana.map((b) => b.diaSemana)).toEqual([1, 0]);
    expect(payload.excepciones).toEqual([
      { fecha: '2030-02-05', libre: true },
      { fecha: '2030-02-06', libre: false, bloques: [bloque('10:00', '12:00')] },
    ]);
  });

  it('ida y vuelta: lo que sale del editor, al volver a entrar, es lo mismo', () => {
    const editor = horarioAEditor(horario);
    expect(horarioAEditor({ ...editorAPayload(editor), excepciones: editorAPayload(editor).excepciones.map((e) => ({ bloques: [], ...e })) })).toEqual(editor);
  });

  it('DIAS_SEMANA presenta de lunes (1) a domingo (0)', () => {
    expect(DIAS_SEMANA).toEqual([1, 2, 3, 4, 5, 6, 0]);
  });
});

describe('problemaDeBloques', () => {
  it('acepta uno, dos separados y dos pegados', () => {
    expect(problemaDeBloques([bloque('09:00', '13:00')])).toBeNull();
    expect(problemaDeBloques([bloque('15:00', '19:00'), bloque('09:00', '13:00')])).toBeNull();
    expect(problemaDeBloques([bloque('09:00', '13:00'), bloque('13:00', '17:00')])).toBeNull();
    expect(problemaDeBloques([])).toBeNull();
  });

  it('rechaza fin <= inicio, horas vacías y solapes', () => {
    expect(problemaDeBloques([bloque('13:00', '09:00')])).toMatch(/posterior/);
    expect(problemaDeBloques([bloque('09:00', '09:00')])).toMatch(/posterior/);
    expect(problemaDeBloques([bloque('', '09:00')])).toMatch(/Elige/);
    expect(problemaDeBloques([bloque('09:00', '13:00'), bloque('12:00', '15:00')])).toMatch(/solapar/);
  });
});

describe('problemasDelEditor', () => {
  const hoy = '2030-01-14';

  it('un editor correcto no tiene problemas', () => {
    const p = problemasDelEditor(
      { semana: { 1: [bloque('09:00', '13:00')] }, excepciones: [{ fecha: '2030-02-05', libre: true, bloques: [] }] },
      hoy
    );
    expect(hayProblemas(p)).toBe(false);
  });

  it('detecta bloques de la semana mal puestos, por día', () => {
    const p = problemasDelEditor({ semana: { 2: [bloque('13:00', '09:00')] }, excepciones: [] }, hoy);
    expect(p.semana[2]).toMatch(/posterior/);
    expect(hayProblemas(p)).toBe(true);
  });

  it.each([
    ['sin fecha', { fecha: '', libre: true, bloques: [] }, /Elige la fecha/],
    ['con fecha pasada', { fecha: '2030-01-13', libre: true, bloques: [] }, /anterior a hoy/],
    ['sin bloques y sin ser libre', { fecha: '2030-02-05', libre: false, bloques: [] }, /Añade un bloque/],
    ['con bloques solapados', { fecha: '2030-02-05', libre: false, bloques: [bloque('09:00', '12:00'), bloque('11:00', '14:00')] }, /solapar/],
  ])('una excepción %s', (_nombre, excepcion, mensaje) => {
    const p = problemasDelEditor({ semana: {}, excepciones: [excepcion] }, hoy);
    expect(p.excepciones[0]).toMatch(mensaje);
  });

  it('una fecha repetida marca la segunda; hoy sí vale', () => {
    const p = problemasDelEditor(
      {
        semana: {},
        excepciones: [
          { fecha: hoy, libre: true, bloques: [] },
          { fecha: hoy, libre: true, bloques: [] },
        ],
      },
      hoy
    );
    expect(p.excepciones[0]).toBeUndefined();
    expect(p.excepciones[1]).toMatch(/ya está/);
  });

  it('sin `hoy` no valida fechas pasadas', () => {
    const p = problemasDelEditor({ semana: {}, excepciones: [{ fecha: '2000-01-01', libre: true, bloques: [] }] });
    expect(hayProblemas(p)).toBe(false);
  });
});

describe('businessHoursDe', () => {
  it('convierte la semana tipo al formato de FullCalendar', () => {
    expect(businessHoursDe([{ diaSemana: 1, inicio: '09:00', fin: '13:00' }, { diaSemana: 3, inicio: '15:00', fin: '19:00' }])).toEqual([
      { daysOfWeek: [1], startTime: '09:00', endTime: '13:00' },
      { daysOfWeek: [3], startTime: '15:00', endTime: '19:00' },
    ]);
    expect(businessHoursDe()).toEqual([]);
  });
});

describe('bloquesDelDia', () => {
  const horario = {
    definido: true,
    semana: [
      { diaSemana: 1, inicio: '15:00', fin: '19:00' },
      { diaSemana: 1, inicio: '09:00', fin: '13:00' },
    ],
    excepciones: [
      { fecha: '2026-11-23', libre: true, bloques: [] },
      { fecha: '2026-11-24', libre: false, bloques: [{ inicio: '10:00', fin: '12:00' }] },
    ],
  };

  it('sin horario definido devuelve null (sin restricción)', () => {
    expect(bloquesDelDia({ definido: false, semana: [], excepciones: [] }, '2026-11-16')).toBeNull();
    expect(bloquesDelDia(undefined, '2026-11-16')).toBeNull();
  });

  it('usa la semana tipo, con los bloques ordenados', () => {
    expect(bloquesDelDia(horario, '2026-11-16')).toEqual([
      { inicio: '09:00', fin: '13:00' },
      { inicio: '15:00', fin: '19:00' },
    ]);
    expect(bloquesDelDia(horario, '2026-11-17')).toEqual([]);
  });

  it('una fecha especial reemplaza la semana tipo', () => {
    expect(bloquesDelDia(horario, '2026-11-23')).toEqual([]);
    expect(bloquesDelDia(horario, '2026-11-24')).toEqual([{ inicio: '10:00', fin: '12:00' }]);
  });
});
