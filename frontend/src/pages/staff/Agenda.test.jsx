import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { SolicitudesProvider } from '../../context/SolicitudesProvider';
import { cambiarEstadoCita, iniciarVirtual, listarCitas, resumenSolicitudes } from '../../services/citaService';
import { listarVeterinariosPublicos } from '../../services/clinicaService';
import { obtenerHorario } from '../../services/disponibilidadService';
import { obtenerHistoria } from '../../services/historiaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Agenda from './Agenda';

vi.mock('../../services/citaService');
vi.mock('../../services/clinicaService');
vi.mock('../../services/disponibilidadService');
vi.mock('../../services/historiaService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

// «Nueva cita» tiene su propio test: aquí solo se comprueba cómo la usa la agenda.
vi.mock('../../components/citas/NuevaCitaStaff', () => ({
  default: ({ abierto, onCerrar, onCreada }) =>
    abierto ? (
      <div role="dialog" aria-label="Nueva cita (simulada)">
        <button type="button" onClick={onCerrar}>
          Cerrar simulada
        </button>
        <button type="button" onClick={() => onCreada({ id: 'nueva' })}>
          Crear simulada
        </button>
      </div>
    ) : null,
}));

// "Ahora" = 18/11/2026 10:00 en Lima: el calendario abre ese día.
const AHORA = new Date('2026-11-18T15:00:00.000Z');

const crearCita = (extras = {}) => ({
  id: 'c1',
  estado: 'CONFIRMADA',
  modalidad: 'PRESENCIAL',
  fechaHora: '2026-11-18T20:00:00.000Z', // 15:00 Lima: futura
  fechaFin: '2026-11-18T20:30:00.000Z',
  motivo: null,
  linkReunion: null,
  servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
  veterinario: { id: 'v1', nombre: 'Dra. Ríos' },
  ...extras,
});

const errorApi = (status, code, message) => ({ response: { status, data: { message, error: { code } } } });

const montar = (rol = 'VETERINARIO') =>
  renderConProviders(<Agenda />, { usuario: usuarioDePrueba(rol, { id: 'v1' }) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(listarCitas).mockReset().mockResolvedValue([]);
  vi.mocked(cambiarEstadoCita).mockReset();
  vi.mocked(resumenSolicitudes).mockReset().mockResolvedValue({ pendientes: 0, noLeidas: 0 });
  // La historia de la cita (sección de CitaDetalle) aún no existe: 404 HISTORIA_NO_ENCONTRADA.
  vi.mocked(obtenerHistoria)
    .mockReset()
    .mockRejectedValue(errorApi(404, 'HISTORIA_NO_ENCONTRADA', 'La cita no tiene historia clínica registrada'));
  vi.mocked(iniciarVirtual).mockReset();
  vi.mocked(obtenerHorario).mockReset().mockResolvedValue({ veterinarioId: 'v1', zonaHoraria: 'America/Lima', definido: false, semana: [], excepciones: [] });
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

describe('Agenda', () => {
  it('el veterinario pide su propio horario (el sombreado del calendario se prueba en Agenda.horario.test.jsx)', async () => {
    montar('VETERINARIO');

    await waitFor(() => expect(obtenerHorario).toHaveBeenCalledWith('v1', expect.objectContaining({ signal: expect.anything() })));
  });

  it('el administrador solo consulta un horario cuando filtra por un veterinario', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await screen.findByLabelText('Veterinario');
    expect(obtenerHorario).not.toHaveBeenCalled(); // «Todos»: no hay un horario que sombrear

    await user.selectOptions(screen.getByLabelText('Veterinario'), 'v2');
    await waitFor(() => expect(obtenerHorario).toHaveBeenCalledWith('v2', expect.anything()));
  });

  it('muestra el estado de carga mientras llegan las citas', async () => {
    vi.mocked(listarCitas).mockReturnValue(new Promise(() => {}));
    montar();
    expect(await screen.findByText('Cargando citas…')).toBeInTheDocument();
  });

  it('pide las citas con el rango visible del calendario', async () => {
    montar();
    await waitFor(() => expect(listarCitas).toHaveBeenCalledTimes(1));
    const [params] = vi.mocked(listarCitas).mock.calls[0];
    expect(params.desde).toBeTruthy();
    expect(params.hasta).toBeTruthy();
    expect(params.veterinarioId).toBeUndefined();
  });

  it('sin citas muestra el estado vacío', async () => {
    montar();
    expect(await screen.findByText('No hay citas en este rango de fechas.')).toBeInTheDocument();
  });

  it('ante un error muestra el mensaje y permite reintentar', async () => {
    vi.mocked(listarCitas).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Fallo del servidor'));
    vi.mocked(listarCitas).mockResolvedValueOnce([crearCita()]);
    const { user } = montar();

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Firulais')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('pinta las citas con el icono del servicio y el icono de videoconsulta si es virtual', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      crearCita(),
      crearCita({
        id: 'c2',
        modalidad: 'VIRTUAL',
        fechaHora: '2026-11-18T17:00:00.000Z',
        fechaFin: '2026-11-18T17:30:00.000Z',
        servicio: { id: 's2', nombre: 'Teleconsulta', nombreIcono: 'Video' },
        mascota: { id: 'm2', nombre: 'Michi', especie: 'Gato' },
      }),
    ]);
    montar();

    expect(await screen.findByText('Firulais')).toBeInTheDocument();
    expect(screen.getByText('Michi')).toBeInTheDocument();
    expect(document.querySelector('svg.lucide-stethoscope')).toBeInTheDocument();
    // Icono del servicio Video + marca de modalidad virtual.
    expect(document.querySelectorAll('svg.lucide-video').length).toBeGreaterThanOrEqual(2);
  });

  it('al hacer clic en una cita abre el detalle', async () => {
    vi.mocked(listarCitas).mockResolvedValue([crearCita()]);
    const { user } = montar();

    await user.click(await screen.findByText('Firulais'));

    const dialogo = await screen.findByRole('dialog', { name: 'Detalle de la cita' });
    expect(within(dialogo).getByText('Consulta general')).toBeInTheDocument();
    expect(within(dialogo).getByText('Dra. Ríos')).toBeInTheDocument();
  });

  it('el veterinario no ve el filtro de veterinario ni pide la lista', async () => {
    montar('VETERINARIO');
    await screen.findByText('No hay citas en este rango de fechas.');
    expect(screen.queryByLabelText('Veterinario')).not.toBeInTheDocument();
    expect(listarVeterinariosPublicos).not.toHaveBeenCalled();
  });

  it('el administrador filtra por veterinario (lista de la clínica, «Todos» por defecto)', async () => {
    const { user } = montar('ADMIN_CLINICA');

    const select = await screen.findByLabelText('Veterinario');
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(3));
    expect(listarVeterinariosPublicos).toHaveBeenCalledWith('clinica-1', { signal: expect.any(AbortSignal) });
    expect(select).toHaveValue('');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todos', 'Dra. Ríos', 'Dr. Paz']);

    await user.selectOptions(select, 'v2');

    await waitFor(() =>
      expect(listarCitas).toHaveBeenLastCalledWith(expect.objectContaining({ veterinarioId: 'v2' }), expect.anything()),
    );
  });

  it('el calendario NO muestra las solicitudes (PENDIENTE) ni las RECHAZADAS: solo citas confirmadas y demás estados reales', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      crearCita({ id: 'a', mascota: { id: 'm1', nombre: 'Confirmada Uno', especie: 'Perro' } }),
      crearCita({ id: 'b', estado: 'PENDIENTE', mascota: { id: 'm2', nombre: 'Pendiente Dos', especie: 'Gato' } }),
      crearCita({ id: 'c', estado: 'RECHAZADA', mascota: { id: 'm3', nombre: 'Rechazada Tres', especie: 'Gato' } }),
      crearCita({ id: 'd', estado: 'CANCELADA', mascota: { id: 'm4', nombre: 'Cancelada Cuatro', especie: 'Perro' } }),
      crearCita({ id: 'e', estado: 'NO_ASISTIO', mascota: { id: 'm5', nombre: 'NoAsistio Cinco', especie: 'Perro' } }),
    ]);
    montar();

    expect(await screen.findByText('Confirmada Uno')).toBeInTheDocument();
    expect(screen.getByText('Cancelada Cuatro')).toBeInTheDocument();
    expect(screen.getByText('NoAsistio Cinco')).toBeInTheDocument();
    expect(screen.queryByText('Pendiente Dos')).not.toBeInTheDocument();
    expect(screen.queryByText('Rechazada Tres')).not.toBeInTheDocument();
    // El filtrado es en el cliente: la API se llama igual (sin filtro de estado).
    expect(vi.mocked(listarCitas).mock.calls[0][0].estado).toBeUndefined();
  });

  it('si solo hay solicitudes, el calendario aparece vacío', async () => {
    vi.mocked(listarCitas).mockResolvedValue([crearCita({ estado: 'PENDIENTE' })]);
    montar();
    expect(await screen.findByText('No hay citas en este rango de fechas.')).toBeInTheDocument();
    expect(screen.queryByText('Firulais')).not.toBeInTheDocument();
  });

  it('iniciar una consulta desde el detalle llama a la API, avisa y recarga la agenda', async () => {
    vi.mocked(listarCitas).mockResolvedValue([crearCita()]);
    vi.mocked(cambiarEstadoCita).mockResolvedValue(crearCita({ estado: 'EN_CURSO' }));
    const { user } = montar();

    await user.click(await screen.findByText('Firulais'));
    const llamadasAntes = vi.mocked(listarCitas).mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Iniciar consulta' }));

    expect(cambiarEstadoCita).toHaveBeenCalledWith('c1', 'EN_CURSO');
    expect(await screen.findByText('Consulta iniciada.')).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarCitas).mock.calls.length).toBeGreaterThan(llamadasAntes));
    const dialogo = screen.getByRole('dialog', { name: 'Detalle de la cita' });
    expect(within(dialogo).getByText('En curso')).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Completar consulta' })).toBeInTheDocument();
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s ve el botón «Nueva cita», que abre el diálogo de programación', async (rol) => {
    const { user } = montar(rol);
    await screen.findByText('No hay citas en este rango de fechas.');

    await user.click(screen.getByRole('button', { name: 'Nueva cita' }));
    expect(screen.getByRole('dialog', { name: 'Nueva cita (simulada)' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cerrar simulada' }));
    expect(screen.queryByRole('dialog', { name: 'Nueva cita (simulada)' })).not.toBeInTheDocument();
  });

  it('al programar una cita se cierra el diálogo y se recarga la agenda', async () => {
    const { user } = montar();
    await screen.findByText('No hay citas en este rango de fechas.');
    const llamadasAntes = vi.mocked(listarCitas).mock.calls.length;

    await user.click(screen.getByRole('button', { name: 'Nueva cita' }));
    await user.click(screen.getByRole('button', { name: 'Crear simulada' }));

    expect(screen.queryByRole('dialog', { name: 'Nueva cita (simulada)' })).not.toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarCitas).mock.calls.length).toBeGreaterThan(llamadasAntes));
  });

  it('con solicitudes por responder ofrece un enlace a la bandeja (y explica por qué no salen en el calendario)', async () => {
    vi.mocked(resumenSolicitudes).mockResolvedValue({ pendientes: 3, noLeidas: 1 });
    renderConProviders(
      <SolicitudesProvider>
        <Agenda />
      </SolicitudesProvider>,
      { usuario: usuarioDePrueba('VETERINARIO', { id: 'v1' }) },
    );

    const enlace = await screen.findByRole('link', { name: '3 solicitudes por responder' });
    expect(enlace).toHaveAttribute('href', '/panel/solicitudes');
    expect(screen.getByText(/No aparecen en el calendario hasta que las aceptes/)).toBeInTheDocument();
  });

  it('sin solicitudes pendientes no muestra ese enlace', async () => {
    montar();
    await screen.findByText('No hay citas en este rango de fechas.');
    expect(screen.queryByRole('link', { name: /solicitud/ })).not.toBeInTheDocument();
  });

  it('el administrador no ve «Iniciar consulta» en una cita confirmada', async () => {
    vi.mocked(listarCitas).mockResolvedValue([crearCita({ estado: 'CONFIRMADA' })]);
    const { user } = montar('ADMIN_CLINICA');

    await user.click(await screen.findByText('Firulais'));

    expect(screen.queryByRole('button', { name: 'Iniciar consulta' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancelar cita' })).toBeInTheDocument();
  });

  it('iniciar videoconsulta: éxito abre el enlace y muestra la cita EN_CURSO', async () => {
    const abrir = vi.spyOn(window, 'open').mockImplementation(() => null);
    const virtual = crearCita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' });
    vi.mocked(listarCitas).mockResolvedValue([virtual]);
    vi.mocked(iniciarVirtual).mockResolvedValue({
      ...virtual,
      estado: 'EN_CURSO',
      linkReunion: 'https://meet.vetsaas.test/sala-1',
    });
    const { user } = montar();

    await user.click(await screen.findByText('Firulais'));
    await user.click(screen.getByRole('button', { name: 'Iniciar videoconsulta' }));

    expect(iniciarVirtual).toHaveBeenCalledWith('c1');
    expect(abrir).toHaveBeenCalledWith('https://meet.vetsaas.test/sala-1', '_blank', 'noopener,noreferrer');
    expect(await screen.findByRole('link', { name: 'Abrir la videoconsulta' })).toHaveAttribute(
      'href',
      'https://meet.vetsaas.test/sala-1',
    );
    expect(screen.getByRole('button', { name: 'Completar consulta' })).toBeInTheDocument();
    abrir.mockRestore();
  });

  it('iniciar videoconsulta fuera de ventana: el 422 se muestra legible y la cita no cambia', async () => {
    vi.mocked(listarCitas).mockResolvedValue([crearCita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' })]);
    vi.mocked(iniciarVirtual).mockRejectedValue(
      errorApi(422, 'FUERA_DE_VENTANA', 'Solo puedes iniciar la videoconsulta desde 15 minutos antes de la hora'),
    );
    const { user } = montar();

    await user.click(await screen.findByText('Firulais'));
    await user.click(screen.getByRole('button', { name: 'Iniciar videoconsulta' }));

    const dialogo = screen.getByRole('dialog', { name: 'Detalle de la cita' });
    expect(await within(dialogo).findByRole('alert')).toHaveTextContent('desde 15 minutos antes de la hora');
    expect(within(dialogo).getByText('Confirmada')).toBeInTheDocument();
  });

  it('403 NO_ES_VETERINARIO_ASIGNADO: muestra el mensaje del servidor', async () => {
    vi.mocked(listarCitas).mockResolvedValue([crearCita({ estado: 'CONFIRMADA', modalidad: 'VIRTUAL' })]);
    vi.mocked(iniciarVirtual).mockRejectedValue(
      errorApi(403, 'NO_ES_VETERINARIO_ASIGNADO', 'Solo el veterinario asignado puede iniciar la videoconsulta'),
    );
    const { user } = montar();

    await user.click(await screen.findByText('Firulais'));
    await user.click(screen.getByRole('button', { name: 'Iniciar videoconsulta' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Solo el veterinario asignado puede iniciar la videoconsulta');
  });
});
