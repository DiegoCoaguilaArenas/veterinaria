import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { historialMascota } from '../../services/historiaService';
import { fechaHora } from '../../utils/formato';
import HistorialLista from './HistorialLista';

vi.mock('../../services/historiaService');

const errorApi = (status, code, message) => ({
  response: { status, data: { success: false, message, error: { code } } },
});

const entrada = (id, citaId, extra = {}) => ({
  id,
  citaId,
  diagnostico: `Diagnóstico ${id}`,
  receta: null,
  observaciones: null,
  createdAt: '2026-11-01T15:00:00.000Z',
  updatedAt: '2026-11-01T15:00:00.000Z',
  editableHasta: '2026-11-04T15:00:00.000Z',
  cita: {
    id: citaId,
    fechaHora: '2026-11-01T15:00:00.000Z',
    estado: 'COMPLETADA',
    clinica: { id: 'cl1', nombre: 'Patitas Felices' },
    servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
    veterinario: { id: 'v1', nombre: 'Ana Vet' },
  },
  ...extra,
});

const E1 = entrada('h1', 'c1', { receta: 'Gotas', observaciones: 'Control en 7 días' });
const E2 = entrada('h2', 'c2');

beforeEach(() => {
  vi.mocked(historialMascota).mockResolvedValue({ data: [E1, E2], meta: { total: 2 } });
});

describe('HistorialLista', () => {
  it('pide el historial de la mascota y muestra un estado de carga', async () => {
    vi.mocked(historialMascota).mockReturnValue(new Promise(() => {}));
    render(<HistorialLista mascotaId="m1" />);

    expect(screen.getByRole('status', { name: 'Cargando historial' })).toBeInTheDocument();
    expect(historialMascota).toHaveBeenCalledWith('m1', expect.objectContaining({ signal: expect.anything() }));
  });

  it('lista las entradas con fecha, servicio, veterinario y diagnóstico', async () => {
    render(<HistorialLista mascotaId="m1" />);

    const lista = await screen.findByRole('list', { name: 'Historial clínico' });
    const items = within(lista).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText('Consulta general')).toBeInTheDocument();
    expect(within(items[0]).getByText(fechaHora(E1.cita.fechaHora))).toBeInTheDocument();
    expect(within(items[0]).getByText(/Atendió Ana Vet/)).toBeInTheDocument();
    expect(within(items[0]).getByText(/Patitas Felices/)).toBeInTheDocument();
    expect(within(items[0]).getByText('Diagnóstico h1')).toBeInTheDocument();
    expect(within(items[0]).getByText('Gotas')).toBeInTheDocument();
    expect(within(items[0]).getByText('Control en 7 días')).toBeInTheDocument();
    // La segunda entrada no tiene receta ni observaciones.
    expect(within(items[1]).queryByText('Receta')).not.toBeInTheDocument();
  });

  it('excluirCitaId oculta la entrada de esa cita', async () => {
    render(<HistorialLista mascotaId="m1" excluirCitaId="c1" />);

    expect(await screen.findByText('Diagnóstico h2')).toBeInTheDocument();
    expect(screen.queryByText('Diagnóstico h1')).not.toBeInTheDocument();
  });

  it('sin entradas muestra el estado vacío', async () => {
    vi.mocked(historialMascota).mockResolvedValue({ data: [], meta: { total: 0 } });
    render(<HistorialLista mascotaId="m1" />);

    expect(await screen.findByText('Sin consultas anteriores')).toBeInTheDocument();
  });

  it('si solo existe la entrada excluida también muestra el estado vacío', async () => {
    vi.mocked(historialMascota).mockResolvedValue({ data: [E1], meta: { total: 1 } });
    render(<HistorialLista mascotaId="m1" excluirCitaId="c1" />);

    expect(await screen.findByText('Sin consultas anteriores')).toBeInTheDocument();
  });

  it('error: muestra el mensaje y permite reintentar', async () => {
    vi.mocked(historialMascota)
      .mockRejectedValueOnce(errorApi(500, 'INTERNAL', 'Error interno del servidor'))
      .mockResolvedValueOnce({ data: [E2], meta: { total: 1 } });
    const user = userEvent.setup();
    render(<HistorialLista mascotaId="m1" />);

    expect(await screen.findByText('No pudimos cargar el historial')).toBeInTheDocument();
    expect(screen.getByText('Error interno del servidor')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByText('Diagnóstico h2')).toBeInTheDocument();
    expect(historialMascota).toHaveBeenCalledTimes(2);
  });
});
