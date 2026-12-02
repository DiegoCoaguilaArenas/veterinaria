import { render } from '@testing-library/react';
import FullCalendar from '@fullcalendar/react';
import { describe, expect, it, vi } from 'vitest';
import CitaCalendar from './CitaCalendar';

// FullCalendar no pinta el horario laboral en jsdom (no hay maquetación): se sustituye por un doble que deja ver
// las propiedades que recibe.
vi.mock('@fullcalendar/react', () => ({
  default: vi.fn(() => <div data-testid="fullcalendar" />),
}));

const BLOQUES = [{ daysOfWeek: [1], startTime: '09:00', endTime: '13:00' }];

/** Propiedades de la última pintura de FullCalendar (React llama una vez sin argumentos al avisar de que no admite refs: se ignora). */
const propsDeFullCalendar = () => {
  const llamadas = vi.mocked(FullCalendar).mock.calls.filter((c) => c.length > 0);
  return llamadas[llamadas.length - 1][0];
};

describe('CitaCalendar: businessHours', () => {
  it('entrega los bloques a FullCalendar para sombrear lo que queda fuera del horario', () => {
    vi.mocked(FullCalendar).mockImplementation(() => <div data-testid="fullcalendar" />);
    render(<CitaCalendar citas={[]} businessHours={BLOQUES} />);
    expect(propsDeFullCalendar().businessHours).toBe(BLOQUES);
  });

  it.each([[undefined], [[]]])('sin bloques (%j) no se sombrea nada: businessHours = false', (businessHours) => {
    vi.mocked(FullCalendar).mockImplementation(() => <div data-testid="fullcalendar" />);
    render(<CitaCalendar citas={[]} businessHours={businessHours} />);
    expect(propsDeFullCalendar().businessHours).toBe(false);
  });
});
