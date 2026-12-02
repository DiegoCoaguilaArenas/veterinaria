import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import PasoFechaHora from './PasoFechaHora';

const AHORA = new Date('2026-11-18T15:00:00Z'); // 10:00 en Lima
const FECHA = '2026-11-20';

const DISP = {
  fecha: FECHA,
  zonaHoraria: 'America/Lima',
  restringido: true,
  bloques: [
    { inicio: '09:00', fin: '13:00' },
    { inicio: '15:00', fin: '19:00' },
  ],
  ocupados: [{ inicio: '10:00', fin: '10:30' }],
};

const hora = (h) => screen.getByRole('button', { name: new RegExp(`^${h}`) });

function montar(props = {}) {
  const onCambiar = vi.fn();
  render(<PasoFechaHora fecha={FECHA} hora="" ahora={AHORA} onCambiar={onCambiar} {...props} />);
  return { onCambiar };
}

describe('PasoFechaHora sin horario del veterinario (comportamiento de siempre)', () => {
  it('ofrece todas las horas de 07:00 a 20:30 habilitadas y elegir una avisa al padre', async () => {
    const { onCambiar } = montar();
    expect(screen.getAllByRole('button')).toHaveLength(28);
    expect(hora('07:00')).toBeEnabled();
    expect(hora('20:30')).toBeEnabled();

    await userEvent.click(hora('11:30'));
    expect(onCambiar).toHaveBeenCalledWith({ hora: '11:30' });
  });

  it('sin fecha pide elegirla y deshabilita las horas', () => {
    montar({ fecha: '' });
    expect(screen.getByText('Elige primero una fecha para ver las horas.')).toBeInTheDocument();
    expect(hora('10:00')).toBeDisabled();
  });
});

describe('PasoFechaHora con el horario del veterinario: CLIENTE', () => {
  const props = { disponibilidad: { data: DISP, loading: false, error: null }, nombreVeterinario: 'Dra. Rosa', duracionMin: 30 };

  it('deshabilita las horas fuera de su horario y las ocupadas, y deja las libres', () => {
    montar(props);
    expect(hora('09:00')).toBeEnabled();
    expect(hora('12:30')).toBeEnabled();
    expect(hora('15:00')).toBeEnabled();
    expect(hora('08:30')).toBeDisabled();
    expect(hora('13:00')).toBeDisabled(); // hueco entre bloques
    expect(hora('19:00')).toBeDisabled();
    expect(hora('10:00')).toBeDisabled(); // ocupada
    expect(hora('10:30')).toBeEnabled();
  });

  it('muestra el horario del día y explica cada hora deshabilitada con título y texto para lectores de pantalla', () => {
    montar(props);
    expect(screen.getByText(/Horario de/)).toHaveTextContent('Horario de Dra. Rosa ese día: 09:00–13:00 · 15:00–19:00.');
    expect(hora('08:30')).toHaveAttribute('title', 'Fuera del horario del veterinario');
    expect(hora('10:00')).toHaveAttribute('title', 'Ya hay una cita en este horario');
    expect(hora('08:30')).toHaveAccessibleName('08:30 (fuera del horario del veterinario)');
    expect(hora('10:00')).toHaveAccessibleName('10:00 (ya hay una cita en este horario)');
  });

  it('un día en que no atiende deshabilita todo y lo dice', () => {
    montar({ ...props, disponibilidad: { data: { ...DISP, bloques: [], ocupados: [] }, loading: false, error: null } });
    expect(screen.getByText(/no atiende ese día/i)).toBeInTheDocument();
    expect(screen.getByText(/Elige otra fecha/)).toBeInTheDocument();
    for (const b of screen.getAllByRole('button')) expect(b).toBeDisabled();
  });

  it('la duración del servicio cuenta: con 60 min la última hora de la mañana ya no cabe', () => {
    montar({ ...props, duracionMin: 60 });
    expect(hora('11:30')).toBeEnabled();
    expect(hora('12:00')).toBeEnabled();
    expect(hora('12:30')).toBeDisabled();
    expect(hora('09:30')).toBeDisabled(); // 09:30-10:30 pisa la cita de las 10:00
  });

  it('mientras consulta avisa y no bloquea; si la consulta falla ofrece todas las horas con un aviso', () => {
    const { rerender } = render(
      <PasoFechaHora fecha={FECHA} hora="" ahora={AHORA} onCambiar={() => {}} {...props} disponibilidad={{ data: null, loading: true, error: null }} />
    );
    expect(screen.getByRole('status')).toHaveTextContent('Consultando el horario de Dra. Rosa');
    expect(hora('08:30')).toBeEnabled();

    rerender(
      <PasoFechaHora fecha={FECHA} hora="" ahora={AHORA} onCambiar={() => {}} {...props} disponibilidad={{ data: null, loading: false, error: { mensaje: 'x' } }} />
    );
    expect(screen.getByText(/No se pudo consultar el horario/)).toBeInTheDocument();
    expect(hora('08:30')).toBeEnabled();
  });

  it('un veterinario sin restricción no limita las horas (solo las ocupadas)', () => {
    montar({ ...props, disponibilidad: { data: { ...DISP, restringido: false, bloques: [] }, loading: false, error: null } });
    expect(screen.queryByText(/Horario de/)).not.toBeInTheDocument();
    expect(hora('08:30')).toBeEnabled();
    expect(hora('10:00')).toBeDisabled();
  });
});

describe('PasoFechaHora con el horario del veterinario: PERSONAL', () => {
  const props = { disponibilidad: { data: DISP, loading: false, error: null }, nombreVeterinario: 'Dra. Rosa', modoPersonal: true };

  it('deja elegir las horas fuera de horario (con borde punteado) pero no las ocupadas', async () => {
    const { onCambiar } = montar(props);
    expect(hora('08:30')).toBeEnabled();
    expect(hora('08:30')).toHaveClass('border-dashed');
    expect(hora('09:00')).not.toHaveClass('border-dashed');
    expect(hora('10:00')).toBeDisabled();

    await userEvent.click(hora('08:30'));
    expect(onCambiar).toHaveBeenCalledWith({ hora: '08:30' });
    expect(screen.getByText(/borde punteado están fuera de su horario/)).toBeInTheDocument();
  });

  it('un día en que no atiende permite programar con confirmación', () => {
    montar({ ...props, disponibilidad: { data: { ...DISP, bloques: [], ocupados: [] }, loading: false, error: null } });
    expect(screen.getByText(/no atiende ese día/i)).toBeInTheDocument();
    expect(screen.getByText(/se te pedirá confirmar/)).toBeInTheDocument();
    expect(hora('10:00')).toBeEnabled();
  });

  it('la hora elegida se marca como pulsada aunque esté fuera de horario', () => {
    montar({ ...props, hora: '08:30' });
    expect(hora('08:30')).toHaveAttribute('aria-pressed', 'true');
    expect(hora('08:30')).not.toHaveClass('border-dashed');
  });
});

describe('PasoFechaHora: cambio de fecha', () => {
  it('descarta la hora si deja de ser válida en la nueva fecha', async () => {
    const { onCambiar } = montar({ hora: '10:00' });
    const campo = screen.getByLabelText('Fecha*');
    await userEvent.clear(campo);
    await userEvent.type(campo, '2026-11-18'); // hoy: las 10:00 ya pasaron
    const ultimo = onCambiar.mock.calls[onCambiar.mock.calls.length - 1][0];
    expect(ultimo.hora).toBe('');
  });
});
