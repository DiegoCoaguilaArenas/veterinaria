import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { aceptarSolicitud, listarCitas } from '../../services/citaService';
import { listarVeterinariosPublicos } from '../../services/clinicaService';
import { obtenerHistoria } from '../../services/historiaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import CitasClinica from './CitasClinica';

vi.mock('../../services/citaService');
vi.mock('../../services/clinicaService');
vi.mock('../../services/historiaService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

// "Ahora" = 18/11/2026 10:00 en Lima (UTC-5).
const AHORA = new Date('2026-11-18T15:00:00.000Z');

const crearCita = (extras = {}) => ({
  id: 'c1',
  estado: 'PENDIENTE',
  modalidad: 'PRESENCIAL',
  fechaHora: '2026-11-20T15:00:00.000Z',
  fechaFin: '2026-11-20T15:30:00.000Z',
  motivo: null,
  linkReunion: null,
  servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
  veterinario: { id: 'v1', nombre: 'Dra. Ríos' },
  ...extras,
});

const errorApi = (status, code, message) => ({ response: { status, data: { message, error: { code } } } });
const ultimaConsulta = () => vi.mocked(listarCitas).mock.calls.at(-1)[0];

const montar = () => renderConProviders(<CitasClinica />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(listarCitas).mockReset().mockResolvedValue([]);
  vi.mocked(aceptarSolicitud).mockReset();
  // La historia de la cita (sección de CitaDetalle) aún no existe: 404 HISTORIA_NO_ENCONTRADA.
  vi.mocked(obtenerHistoria)
    .mockReset()
    .mockRejectedValue(errorApi(404, 'HISTORIA_NO_ENCONTRADA', 'La cita no tiene historia clínica registrada'));
  vi.mocked(listarVeterinariosPublicos)
    .mockReset()
    .mockResolvedValue([
      { id: 'v1', nombre: 'Dra. Ríos' },
      { id: 'v2', nombre: 'Dr. Paz' },
    ]);
  vi.mocked(useTenant).mockReturnValue({ clinica: { id: 'clinica-1', nombre: 'Patitas Felices' } });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('CitasClinica', () => {
  it('por defecto pide los próximos 30 días (inclusive) sin filtros de estado ni veterinario', async () => {
    montar();
    await waitFor(() => expect(listarCitas).toHaveBeenCalled());

    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-18');
    expect(screen.getByLabelText('Hasta')).toHaveValue('2026-12-18');
    const consulta = ultimaConsulta();
    expect(consulta.desde).toBe('2026-11-18T05:00:00.000Z'); // 00:00 Lima
    expect(consulta.hasta).toBe('2026-12-19T05:00:00.000Z'); // fin del 18/12 en Lima
    expect(consulta.estado).toBeUndefined();
    expect(consulta.veterinarioId).toBeUndefined();
  });

  it('muestra el estado de carga, el vacío y la lista', async () => {
    vi.mocked(listarCitas).mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = montar();
    await waitFor(() => expect(listarCitas).toHaveBeenCalled());
    expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByText('Sin citas')).not.toBeInTheDocument();
    unmount();

    montar();
    expect(await screen.findByText('Sin citas')).toBeInTheDocument();
  });

  it('lista las citas en tarjetas con su estado', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      crearCita(),
      crearCita({ id: 'c2', estado: 'CONFIRMADA', mascota: { id: 'm2', nombre: 'Michi', especie: 'Gato' } }),
    ]);
    montar();

    expect(await screen.findByText('Firulais')).toBeInTheDocument();
    expect(screen.getByText('Michi')).toBeInTheDocument();
    expect(screen.getByText('2 citas')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Ver detalle/ })).toHaveLength(2);
  });

  it('ante un error muestra el mensaje y permite reintentar', async () => {
    vi.mocked(listarCitas).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Fallo del servidor'));
    vi.mocked(listarCitas).mockResolvedValueOnce([crearCita()]);
    const { user } = montar();

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Firulais')).toBeInTheDocument();
  });

  it('filtra por estado y por veterinario', async () => {
    const { user } = montar();
    await screen.findByText('Sin citas');

    await user.selectOptions(screen.getByLabelText('Estado'), 'PENDIENTE');
    await waitFor(() => expect(ultimaConsulta().estado).toBe('PENDIENTE'));

    const veterinario = screen.getByLabelText('Veterinario');
    await waitFor(() => expect(within(veterinario).getAllByRole('option')).toHaveLength(3));
    await user.selectOptions(veterinario, 'v2');
    await waitFor(() => expect(ultimaConsulta()).toMatchObject({ estado: 'PENDIENTE', veterinarioId: 'v2' }));

    await user.selectOptions(screen.getByLabelText('Estado'), '');
    await waitFor(() => expect(ultimaConsulta().estado).toBeUndefined());
  });

  it('cambiar el rango de fechas vuelve a consultar con el nuevo rango', async () => {
    montar();
    await screen.findByText('Sin citas');

    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-11-25' } });

    await waitFor(() => expect(ultimaConsulta().hasta).toBe('2026-11-26T05:00:00.000Z'));
  });

  it('un rango de más de 366 días o invertido muestra un aviso y no consulta', async () => {
    montar();
    await screen.findByText('Sin citas');
    const llamadas = vi.mocked(listarCitas).mock.calls.length;

    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2028-01-01' } });
    expect(screen.getByText('El rango no puede superar 366 días.')).toBeInTheDocument();
    expect(screen.queryByText('Sin citas')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Hasta'), { target: { value: '2026-11-01' } });
    expect(screen.getByText('La fecha de fin no puede ser anterior a la de inicio.')).toBeInTheDocument();
    expect(vi.mocked(listarCitas).mock.calls.length).toBe(llamadas);
  });

  it('al abrir una cita ofrece las acciones del administrador y recarga la lista tras confirmar', async () => {
    vi.mocked(listarCitas).mockResolvedValue([crearCita()]);
    vi.mocked(aceptarSolicitud).mockResolvedValue(crearCita({ estado: 'CONFIRMADA' }));
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: /Ver detalle: Consulta general de Firulais/ }));
    const dialogo = screen.getByRole('dialog', { name: 'Detalle de la cita' });
    expect(within(dialogo).getByRole('button', { name: 'Aceptar' })).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Rechazar' })).toBeInTheDocument();

    const llamadasAntes = vi.mocked(listarCitas).mock.calls.length;
    await user.click(within(dialogo).getByRole('button', { name: 'Aceptar' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Aceptar solicitud' })).getByRole('button', { name: 'Aceptar solicitud' }));

    expect(aceptarSolicitud).toHaveBeenCalledWith('c1');
    expect(await screen.findByText('Cita confirmada.')).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarCitas).mock.calls.length).toBeGreaterThan(llamadasAntes));
  });
});
