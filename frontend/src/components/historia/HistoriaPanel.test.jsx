import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actualizarHistoria,
  crearHistoria,
  historialMascota,
  obtenerHistoria,
} from '../../services/historiaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import HistoriaPanel from './HistoriaPanel';

vi.mock('../../services/historiaService');

const errorApi = (status, code, message) => ({
  response: { status, data: { success: false, message, error: { code } } },
});

const AHORA = new Date('2026-11-18T16:00:00.000Z');
const VET = usuarioDePrueba('VETERINARIO', { id: 'vet-1' });
const ADMIN = usuarioDePrueba('ADMIN_CLINICA');
const CLIENTE = usuarioDePrueba('CLIENTE');

const CITA = {
  id: 'c1',
  estado: 'EN_CURSO',
  veterinario: { id: 'vet-1', nombre: 'Ana Vet' },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
};

const HISTORIA = {
  id: 'h1',
  citaId: 'c1',
  diagnostico: 'Otitis leve',
  receta: 'Gotas',
  observaciones: null,
  createdAt: '2026-11-18T15:00:00.000Z',
  updatedAt: '2026-11-18T15:00:00.000Z',
  editableHasta: '2026-11-21T15:00:00.000Z',
};

const sinHistoria = () => errorApi(404, 'HISTORIA_NO_ENCONTRADA', 'La cita no tiene historia clínica');

function montar(props = {}, usuario = VET) {
  return renderConProviders(<HistoriaPanel cita={CITA} {...props} />, { usuario });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(obtenerHistoria).mockResolvedValue(HISTORIA);
  vi.mocked(crearHistoria).mockResolvedValue(HISTORIA);
  vi.mocked(actualizarHistoria).mockResolvedValue({ ...HISTORIA, diagnostico: 'Otitis resuelta' });
  vi.mocked(historialMascota).mockResolvedValue({ data: [], meta: { total: 0 } });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('HistoriaPanel: carga y errores', () => {
  it('muestra un estado de carga y pide la historia de la cita', async () => {
    vi.mocked(obtenerHistoria).mockReturnValue(new Promise(() => {}));
    montar();

    expect(screen.getByRole('status', { name: 'Cargando historia clínica' })).toBeInTheDocument();
    expect(obtenerHistoria).toHaveBeenCalledWith('c1', expect.objectContaining({ signal: expect.anything() }));
  });

  it('un error distinto del 404 muestra el error con reintento', async () => {
    vi.mocked(obtenerHistoria)
      .mockRejectedValueOnce(errorApi(500, 'INTERNAL', 'Error interno del servidor'))
      .mockResolvedValueOnce(HISTORIA);
    const { user } = montar();

    expect(await screen.findByText('No pudimos cargar la historia clínica')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByText('Otitis leve')).toBeInTheDocument();
  });
});

describe('HistoriaPanel: sin historia', () => {
  beforeEach(() => {
    vi.mocked(obtenerHistoria).mockRejectedValue(sinHistoria());
  });

  it('el veterinario asignado ve el aviso del personal y el botón «Registrar historia»', async () => {
    montar();

    expect(await screen.findByText('Aún no hay historia clínica registrada para esta cita.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar historia' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); // el 404 no es un error
  });

  it('registrar: abre el formulario, guarda y muestra la historia con «Editar historia»', async () => {
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: 'Registrar historia' }));
    await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis leve');
    await user.click(screen.getByRole('button', { name: 'Registrar historia' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Registrar la historia clínica' })).getByRole('button', { name: 'Registrar historia' }),
    );

    await waitFor(() =>
      expect(crearHistoria).toHaveBeenCalledWith('c1', { diagnostico: 'Otitis leve', receta: null, observaciones: null }),
    );
    expect(await screen.findByText('Gotas')).toBeInTheDocument(); // receta de la historia devuelta
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar historia' })).toBeInTheDocument();
    expect(obtenerHistoria).toHaveBeenCalledTimes(1);
  });

  it('cancelar el formulario vuelve al aviso con el botón de registrar', async () => {
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: 'Registrar historia' }));
    expect(screen.getByRole('form', { name: 'Registrar historia clínica' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrar historia' })).toBeInTheDocument();
  });

  it('el cliente ve «El veterinario aún no registró el diagnóstico» y ningún botón ni consultas anteriores', async () => {
    montar({ soloLectura: true }, CLIENTE);

    expect(await screen.findByText('El veterinario aún no registró el diagnóstico.')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('Consultas anteriores')).not.toBeInTheDocument();
  });

  it('en solo lectura (admin) no hay botón de registrar', async () => {
    montar({ soloLectura: true }, ADMIN);

    expect(await screen.findByText('Aún no hay historia clínica registrada para esta cita.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar historia' })).not.toBeInTheDocument();
  });

  it('un veterinario que no es el asignado no puede registrar', async () => {
    montar({}, usuarioDePrueba('VETERINARIO', { id: 'otro-vet' }));

    expect(await screen.findByText('Aún no hay historia clínica registrada para esta cita.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar historia' })).not.toBeInTheDocument();
  });

  it('con la cita en un estado que no admite historia no se ofrece registrar', async () => {
    montar({ cita: { ...CITA, estado: 'CONFIRMADA' } });

    expect(await screen.findByText('Aún no hay historia clínica registrada para esta cita.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Registrar historia' })).not.toBeInTheDocument();
  });
});

describe('HistoriaPanel: con historia', () => {
  it('el veterinario asignado dentro del plazo ve la historia, «Editable hasta» y «Editar historia»', async () => {
    montar();

    expect(await screen.findByText('Otitis leve')).toBeInTheDocument();
    expect(screen.getByText(/Editable hasta/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar historia' })).toBeInTheDocument();
  });

  it('editar: precarga, guarda con PUT y muestra la historia actualizada', async () => {
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: 'Editar historia' }));
    expect(screen.getByRole('form', { name: 'Editar historia clínica' })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Diagnóstico/)).toHaveValue('Otitis leve');
    await user.clear(screen.getByLabelText(/^Diagnóstico/));
    await user.type(screen.getByLabelText(/^Diagnóstico/), 'Otitis resuelta');
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Guardar cambios de la historia clínica' })).getByRole('button', { name: 'Guardar cambios' }),
    );

    await waitFor(() =>
      expect(actualizarHistoria).toHaveBeenCalledWith('c1', {
        diagnostico: 'Otitis resuelta',
        receta: 'Gotas',
        observaciones: null,
      }),
    );
    expect(await screen.findByText('Otitis resuelta')).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('pasado el plazo de edición no hay botón de editar ni «Editable hasta»', async () => {
    vi.setSystemTime(new Date('2026-11-21T15:00:00.000Z'));
    montar();

    expect(await screen.findByText('Otitis leve')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar historia' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Editable hasta/)).not.toBeInTheDocument();
  });

  it('en solo lectura (admin) se ve la historia sin editar', async () => {
    montar({ soloLectura: true }, ADMIN);

    expect(await screen.findByText('Otitis leve')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar historia' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Editable hasta/)).not.toBeInTheDocument();
  });

  it('el veterinario con soloLectura no puede editar aunque sea el asignado', async () => {
    montar({ soloLectura: true });

    expect(await screen.findByText('Otitis leve')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar historia' })).not.toBeInTheDocument();
  });

  it('el cliente ve la historia en solo lectura', async () => {
    montar({ soloLectura: true, cita: { ...CITA, estado: 'COMPLETADA' } }, CLIENTE);

    expect(await screen.findByText('Otitis leve')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('Consultas anteriores')).not.toBeInTheDocument();
  });
});

describe('HistoriaPanel: consultas anteriores (personal)', () => {
  it('muestra el desplegable y solo carga el historial al abrirlo, sin la cita actual', async () => {
    vi.mocked(historialMascota).mockResolvedValue({
      data: [
        {
          ...HISTORIA,
          id: 'h0',
          citaId: 'c0',
          diagnostico: 'Control anterior',
          cita: {
            id: 'c0',
            fechaHora: '2026-10-01T15:00:00.000Z',
            estado: 'COMPLETADA',
            clinica: { id: 'cl1', nombre: 'Patitas' },
            servicio: { id: 's1', nombre: 'Vacunación', nombreIcono: 'Syringe' },
            veterinario: { id: 'v1', nombre: 'Ana Vet' },
          },
        },
      ],
      meta: { total: 1 },
    });
    const { user } = montar();
    await screen.findByText('Otitis leve');

    const resumen = screen.getByText('Consultas anteriores');
    expect(historialMascota).not.toHaveBeenCalled();

    await user.click(resumen);

    expect(await screen.findByText('Control anterior')).toBeInTheDocument();
    expect(historialMascota).toHaveBeenCalledWith('m1', expect.anything());
  });

  it('el admin en solo lectura también ve las consultas anteriores', async () => {
    montar({ soloLectura: true }, ADMIN);
    await screen.findByText('Otitis leve');

    expect(screen.getByText('Consultas anteriores')).toBeInTheDocument();
  });

  it('sin mascota en la cita no se ofrece el desplegable', async () => {
    montar({ cita: { ...CITA, mascota: undefined } });
    await screen.findByText('Otitis leve');

    expect(screen.queryByText('Consultas anteriores')).not.toBeInTheDocument();
  });
});
