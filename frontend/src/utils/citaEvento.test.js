import { describe, expect, it } from 'vitest';
import { citaAEvento, ESTADO_CITA, estiloDeEstado } from './citaEvento';

describe('citaEvento', () => {
  it('define estilo para los 7 estados de la cita', () => {
    expect(Object.keys(ESTADO_CITA).sort()).toEqual(
      ['CANCELADA', 'COMPLETADA', 'CONFIRMADA', 'EN_CURSO', 'NO_ASISTIO', 'PENDIENTE', 'RECHAZADA'].sort(),
    );
  });

  it('un estado desconocido usa el estilo neutro', () => {
    expect(estiloDeEstado('RARO').etiqueta).toBe('Sin estado');
  });

  it('citaAEvento mapea la cita al evento de FullCalendar', () => {
    const cita = {
      id: 'c1',
      fechaHora: '2026-11-20T15:00:00.000Z',
      fechaFin: '2026-11-20T15:30:00.000Z',
      modalidad: 'VIRTUAL',
      estado: 'CONFIRMADA',
      servicio: { nombre: 'Teleconsulta', nombreIcono: 'Video' },
      mascota: { nombre: 'Firulais' },
    };
    const evento = citaAEvento(cita);
    expect(evento).toMatchObject({
      id: 'c1',
      title: 'Teleconsulta - Firulais',
      start: cita.fechaHora,
      end: cita.fechaFin,
    });
    expect(evento.extendedProps).toMatchObject({ nombreIcono: 'Video', modalidad: 'VIRTUAL', estado: 'CONFIRMADA', cita });
  });

  it('tolera citas incompletas', () => {
    const evento = citaAEvento({ id: 'c2', fechaHora: '2026-11-20T15:00:00.000Z', estado: 'CANCELADA' });
    expect(evento.title).toBe('Cita - Mascota');
    expect(evento.extendedProps.modalidad).toBe('PRESENCIAL');
    expect(evento.classNames).toContain('opacity-60');
  });
});
