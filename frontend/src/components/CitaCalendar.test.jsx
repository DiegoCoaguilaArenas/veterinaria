import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CitaCalendar from './CitaCalendar';

// "Ahora" = 18/11/2026 10:00 en Lima: el calendario abre en el día (vista móvil en jsdom) de esa fecha.
const AHORA = new Date('2026-11-18T15:00:00.000Z');

const crearCita = (id, extras = {}) => ({
  id,
  estado: 'CONFIRMADA',
  modalidad: 'PRESENCIAL',
  fechaHora: '2026-11-18T15:00:00.000Z', // 10:00 Lima
  fechaFin: '2026-11-18T15:30:00.000Z',
  servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
  veterinario: { id: 'v1', nombre: 'Dra. Ríos' },
  ...extras,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CitaCalendar', () => {
  it('informa el rango visible una sola vez al montar (máximo 366 días)', async () => {
    const onRangoCambiado = vi.fn();
    render(<CitaCalendar citas={[]} onRangoCambiado={onRangoCambiado} />);

    await waitFor(() => expect(onRangoCambiado).toHaveBeenCalledTimes(1));
    const { desde, hasta } = onRangoCambiado.mock.calls[0][0];
    const dias = (new Date(hasta) - new Date(desde)) / 86_400_000;
    expect(dias).toBeGreaterThan(0);
    expect(dias).toBeLessThanOrEqual(366);
  });

  it('pinta cada cita con su mascota, servicio y el icono del servicio', async () => {
    const citas = [
      crearCita('c1'),
      crearCita('c2', { fechaHora: '2026-11-18T17:00:00.000Z', fechaFin: '2026-11-18T17:30:00.000Z', mascota: { id: 'm2', nombre: 'Michi', especie: 'Gato' }, servicio: { id: 's2', nombre: 'Peluquería', nombreIcono: 'Scissors' } }),
    ];
    const { container } = render(<CitaCalendar citas={citas} />);

    expect(await screen.findByText('Firulais')).toBeInTheDocument();
    expect(screen.getByText('Michi')).toBeInTheDocument();
    expect(container.querySelector('svg.lucide-stethoscope')).toBeInTheDocument();
    expect(container.querySelector('svg.lucide-scissors')).toBeInTheDocument();
  });

  it('una cita VIRTUAL muestra el icono de videoconsulta y una CANCELADA va tachada', async () => {
    const citas = [
      crearCita('c1', { modalidad: 'VIRTUAL' }),
      crearCita('c2', { estado: 'CANCELADA', fechaHora: '2026-11-18T17:00:00.000Z', fechaFin: '2026-11-18T17:30:00.000Z', mascota: { id: 'm2', nombre: 'Michi' } }),
    ];
    const { container } = render(<CitaCalendar citas={citas} />);

    // En jsdom FullCalendar no calcula la maquetación y deja los eventos ocultos (visibility), por eso se consulta el DOM.
    await screen.findByText('Firulais');
    expect(container.querySelectorAll('svg.lucide-video')).toHaveLength(1);
    expect(container.querySelector('svg.lucide-video')).toHaveAttribute('aria-label', 'Videoconsulta');
    expect(screen.getByText('Michi')).toHaveClass('line-through');
  });

  it('al hacer clic en una cita llama a onCitaClick con la cita original', async () => {
    const user = userEvent.setup();
    const cita = crearCita('c1');
    const onCitaClick = vi.fn();
    render(<CitaCalendar citas={[cita]} onCitaClick={onCitaClick} />);

    await user.click(await screen.findByText('Firulais'));

    expect(onCitaClick).toHaveBeenCalledTimes(1);
    expect(onCitaClick).toHaveBeenCalledWith(cita);
  });

  it('muestra el estado de carga, el vacío y el error con reintento', async () => {
    const onReintentar = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<CitaCalendar citas={[]} loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando citas…');
    expect(screen.queryByText('No hay citas en este rango de fechas.')).not.toBeInTheDocument();

    rerender(<CitaCalendar citas={[]} />);
    expect(screen.getByText('No hay citas en este rango de fechas.')).toBeInTheDocument();

    rerender(<CitaCalendar citas={[]} error={{ mensaje: 'Servidor caído' }} onReintentar={onReintentar} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Servidor caído');
    expect(screen.queryByText('No hay citas en este rango de fechas.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(onReintentar).toHaveBeenCalledTimes(1);
  });

  it('no provoca avisos de React (flushSync) al pintar ni al repintar con los mismos datos', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const citas = [crearCita('c1', { modalidad: 'VIRTUAL' })];
    const onCitaClick = vi.fn();
    const { rerender } = render(<CitaCalendar citas={citas} onCitaClick={onCitaClick} />);
    await screen.findByText('Firulais');
    rerender(<CitaCalendar citas={citas} onCitaClick={onCitaClick} loading />);

    expect(error.mock.calls.flat().join(' ')).not.toMatch(/flushSync/);
    error.mockRestore();
  });
});
