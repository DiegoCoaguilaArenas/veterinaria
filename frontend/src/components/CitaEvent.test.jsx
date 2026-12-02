import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CitaEvent from './CitaEvent';

const base = { nombreIcono: 'Stethoscope', servicio: 'Consulta general', mascota: 'Firulais', horaTexto: '10:00' };

describe('CitaEvent (presentacional)', () => {
  it('muestra mascota, servicio y estado accesible, sin botones', () => {
    render(<CitaEvent {...base} modalidad="PRESENCIAL" estado="PENDIENTE" />);
    expect(screen.getByText('Firulais')).toBeInTheDocument();
    expect(screen.getByText('Consulta general')).toBeInTheDocument();
    expect(screen.getByText('Pendiente')).toHaveClass('sr-only');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Videoconsulta' })).not.toBeInTheDocument();
  });

  it('una cita VIRTUAL lleva el icono de videoconsulta, pero nunca un botón (aunque esté CONFIRMADA)', () => {
    render(<CitaEvent {...base} modalidad="VIRTUAL" estado="CONFIRMADA" />);
    expect(screen.getByRole('img', { name: 'Videoconsulta' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('muestra el icono del servicio y, si el nombre es desconocido, PawPrint', () => {
    const { container, rerender } = render(<CitaEvent {...base} modalidad="PRESENCIAL" estado="PENDIENTE" />);
    expect(container.querySelector('svg.lucide-stethoscope')).toBeInTheDocument();

    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {}); // iconRegistry avisa del nombre desconocido
    rerender(<CitaEvent {...base} nombreIcono="IconoInexistente" modalidad="PRESENCIAL" estado="PENDIENTE" />);
    expect(container.querySelector('svg.lucide-paw-print')).toBeInTheDocument();
    aviso.mockRestore();
  });

  it('CANCELADA va tachada', () => {
    render(<CitaEvent {...base} modalidad="PRESENCIAL" estado="CANCELADA" />);
    expect(screen.getByText('Firulais')).toHaveClass('line-through');
  });
});
