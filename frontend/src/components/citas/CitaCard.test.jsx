import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import CitaCard from './CitaCard';

const cita = {
  id: 'c1',
  estado: 'CONFIRMADA',
  modalidad: 'VIRTUAL',
  fechaHora: '2026-11-20T15:00:00.000Z', // 10:00 Lima
  servicio: { nombre: 'Teleconsulta', nombreIcono: 'Video' },
  mascota: { nombre: 'Firulais', especie: 'Perro' },
  veterinario: { nombre: 'Dra. Ríos' },
};

describe('CitaCard', () => {
  it('resume mascota, servicio, fecha, veterinario, modalidad y estado', () => {
    render(
      <ul>
        <CitaCard cita={cita} />
      </ul>,
    );
    expect(screen.getByText('Firulais')).toBeInTheDocument();
    expect(screen.getByText('Teleconsulta')).toBeInTheDocument();
    expect(screen.getByText(/10:00 · Dra\. Ríos · Virtual/)).toBeInTheDocument();
    expect(screen.getByText('Confirmada')).toBeInTheDocument();
  });

  it('al pulsarla llama a onAbrir con la cita', async () => {
    const onAbrir = vi.fn();
    render(
      <ul>
        <CitaCard cita={cita} onAbrir={onAbrir} />
      </ul>,
    );
    await userEvent.click(screen.getByRole('button', { name: /Ver detalle: Teleconsulta de Firulais/ }));
    expect(onAbrir).toHaveBeenCalledWith(cita);
  });
});
