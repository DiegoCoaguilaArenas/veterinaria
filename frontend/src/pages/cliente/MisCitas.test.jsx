import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelarCita, listarCitas } from '../../services/citaService';
import { obtenerHistoria } from '../../services/historiaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import MisCitas from './MisCitas';

vi.mock('../../services/citaService');
vi.mock('../../services/historiaService');

const AHORA = new Date('2026-11-18T15:00:00Z'); // 10:00 en Lima

const cita = (id, extras = {}) => ({
  id,
  fechaHora: '2026-11-20T15:00:00.000Z',
  modalidad: 'PRESENCIAL',
  estado: 'CONFIRMADA',
  linkReunion: null,
  servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
  clinica: { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices' },
  veterinario: { id: 'v1', nombre: 'Dra. Rosa Quispe' },
  ...extras,
});

const errorApi = (status, code, message) => ({
  response: { status, data: { success: false, message, error: { code } } },
});

const montar = () => renderConProviders(<MisCitas />, { usuario: usuarioDePrueba('CLIENTE'), ruta: '/cuenta/citas' });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(listarCitas).mockResolvedValue([cita('ct1')]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('MisCitas', () => {
  it('muestra el estado de carga y luego las citas próximas pidiendo un rango explícito', async () => {
    montar();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando citas');
    expect(await screen.findByRole('heading', { name: 'Consulta general' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Mis citas' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Próximas', selected: true })).toBeInTheDocument();

    const [params] = vi.mocked(listarCitas).mock.calls[0];
    // Desde unas horas antes de "ahora" (para no perder una videoconsulta EN_CURSO) hasta +90 días.
    expect(AHORA.getTime() - new Date(params.desde).getTime()).toBe(4 * 3600 * 1000);
    expect((new Date(params.hasta).getTime() - AHORA.getTime()) / 86400000).toBe(90);
  });

  it('«Antes de tu visita» acompaña a las próximas citas y no aparece en el historial', async () => {
    const { user } = montar();

    expect(await screen.findByRole('complementary', { name: 'Antes de tu visita' })).toHaveTextContent('Trae el carnet de vacunación');

    await user.click(screen.getByRole('tab', { name: 'Historial' }));
    await screen.findByRole('tab', { name: 'Historial', selected: true });
    expect(screen.queryByRole('complementary', { name: 'Antes de tu visita' })).not.toBeInTheDocument();
  });

  it('sin citas próximas muestra el vacío con la acción de reservar', async () => {
    vi.mocked(listarCitas).mockResolvedValue([]);
    montar();

    expect(await screen.findByText('No tienes citas próximas')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /reservar una cita/i })).toHaveAttribute('href', '/clinicas');
  });

  it('error con reintento', async () => {
    vi.mocked(listarCitas).mockRejectedValueOnce(errorApi(500, 'INTERNAL', 'Servidor caído'));
    const { user } = montar();

    expect(await screen.findByText('Servidor caído')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));

    expect(await screen.findByRole('heading', { name: 'Consulta general' })).toBeInTheDocument();
    expect(listarCitas).toHaveBeenCalledTimes(2);
  });

  it('próximas: ordena por fecha y deja fuera las que ya pasaron (salvo EN_CURSO)', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      cita('tarde', { fechaHora: '2026-11-25T15:00:00.000Z', servicio: { nombre: 'Vacunación', nombreIcono: 'Syringe' } }),
      cita('pasada', { fechaHora: '2026-11-18T13:00:00.000Z', estado: 'COMPLETADA', servicio: { nombre: 'Baño', nombreIcono: 'Bath' } }),
      cita('curso', {
        fechaHora: '2026-11-18T14:30:00.000Z',
        estado: 'EN_CURSO',
        modalidad: 'VIRTUAL',
        linkReunion: 'https://meet.test/sala',
        servicio: { nombre: 'Teleconsulta', nombreIcono: 'Video' },
      }),
    ]);
    montar();

    const titulos = (await screen.findAllByRole('heading', { level: 3 })).map((h) => h.textContent);
    expect(titulos).toEqual(['Teleconsulta', 'Vacunación']);
  });

  it('el enlace de videoconsulta aparece solo en la cita EN_CURSO', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      cita('conf', { estado: 'CONFIRMADA', modalidad: 'VIRTUAL', linkReunion: 'https://meet.test/no-debe-verse' }),
      cita('curso', {
        fechaHora: '2026-11-18T14:30:00.000Z',
        estado: 'EN_CURSO',
        modalidad: 'VIRTUAL',
        linkReunion: 'https://meet.test/sala',
      }),
    ]);
    montar();

    const enlaces = await screen.findAllByRole('link', { name: /unirse a la videoconsulta/i });
    expect(enlaces).toHaveLength(1);
    expect(enlaces[0]).toHaveAttribute('href', 'https://meet.test/sala');
    expect(screen.getByText(/El enlace aparecerá cuando el veterinario inicie/)).toBeInTheDocument();
  });

  it('"Actualizar" en una videoconsulta confirmada vuelve a consultar', async () => {
    vi.mocked(listarCitas).mockResolvedValue([cita('conf', { estado: 'CONFIRMADA', modalidad: 'VIRTUAL' })]);
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: 'Actualizar' }));
    expect(listarCitas).toHaveBeenCalledTimes(2);
  });

  it('historial: consulta los últimos 180 días y no ofrece cancelar', async () => {
    vi.mocked(listarCitas).mockResolvedValueOnce([cita('futura')]).mockResolvedValueOnce([
      cita('vieja', { fechaHora: '2026-10-01T15:00:00.000Z', estado: 'COMPLETADA' }),
    ]);
    const { user } = montar();
    await screen.findByRole('button', { name: /cancelar cita de firulais/i });

    await user.click(screen.getByRole('tab', { name: 'Historial' }));

    expect(await screen.findByText('Completada')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Historial', selected: true })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cancelar/i })).not.toBeInTheDocument();
    const [params] = vi.mocked(listarCitas).mock.calls[1];
    expect(new Date(params.hasta).getTime()).toBe(AHORA.getTime());
    expect((AHORA.getTime() - new Date(params.desde).getTime()) / 86400000).toBe(180);
  });

  it('historial vacío', async () => {
    vi.mocked(listarCitas).mockResolvedValueOnce([cita('futura')]).mockResolvedValueOnce([]);
    const { user } = montar();
    await screen.findByRole('heading', { name: 'Consulta general' });

    await user.click(screen.getByRole('tab', { name: 'Historial' }));

    expect(await screen.findByText('Aún no tienes historial')).toBeInTheDocument();
  });

  it('cancelar pide confirmación, envía el motivo y recarga la lista', async () => {
    vi.mocked(cancelarCita).mockResolvedValue({ id: 'ct1', estado: 'CANCELADA' });
    vi.mocked(listarCitas).mockResolvedValueOnce([cita('ct1')]).mockResolvedValueOnce([]);
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: /cancelar cita de firulais/i }));
    const dialogo = screen.getByRole('dialog', { name: 'Cancelar cita' });
    expect(dialogo).toHaveTextContent('¿Cancelar la cita de Firulais (Consulta general) del 20 nov 2026, 10:00?');
    expect(cancelarCita).not.toHaveBeenCalled();

    await user.type(within(dialogo).getByLabelText('Motivo (opcional)'), ' No puedo asistir ');
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar cita' }));

    expect(cancelarCita).toHaveBeenCalledWith('ct1', 'No puedo asistir');
    expect(await screen.findByText('No tienes citas próximas')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Cita cancelada')).toBeInTheDocument();
  });

  it('"Conservar cita" cierra el diálogo sin cancelar', async () => {
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: /cancelar cita de firulais/i }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Conservar cita' }));

    expect(cancelarCita).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('si el backend rechaza la cancelación, muestra el error dentro del diálogo y no recarga', async () => {
    vi.mocked(cancelarCita).mockRejectedValue(errorApi(422, 'TRANSICION_INVALIDA', 'La cita ya comenzó'));
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: /cancelar cita de firulais/i }));
    const dialogo = screen.getByRole('dialog');
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar cita' }));

    expect(await within(dialogo).findByText('La cita ya comenzó')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(listarCitas).toHaveBeenCalledTimes(1);
  });
});

describe('MisCitas: diagnóstico de una cita completada', () => {
  const COMPLETADA = () =>
    cita('hecha', { fechaHora: '2026-10-01T15:00:00.000Z', estado: 'COMPLETADA' });

  const HISTORIA = {
    id: 'h1',
    citaId: 'hecha',
    diagnostico: 'Otitis leve en el oído derecho',
    receta: 'Gotas óticas cada 12 horas',
    observaciones: null,
    createdAt: '2026-10-01T16:00:00.000Z',
    updatedAt: '2026-10-01T16:00:00.000Z',
    editableHasta: '2026-10-04T16:00:00.000Z',
  };

  async function irAlHistorial(user) {
    await screen.findByRole('heading', { name: 'Consulta general' });
    await user.click(screen.getByRole('tab', { name: 'Historial' }));
    return screen.findByRole('button', { name: 'Ver diagnóstico de Firulais' });
  }

  beforeEach(() => {
    vi.mocked(listarCitas).mockResolvedValueOnce([cita('futura')]).mockResolvedValue([COMPLETADA()]);
  });

  it('«Ver diagnóstico» abre un modal de solo lectura con la historia de esa cita', async () => {
    vi.mocked(obtenerHistoria).mockResolvedValue(HISTORIA);
    const { user } = montar();

    await user.click(await irAlHistorial(user));

    const dialogo = await screen.findByRole('dialog', { name: 'Diagnóstico de Firulais' });
    expect(await within(dialogo).findByText('Otitis leve en el oído derecho')).toBeInTheDocument();
    expect(within(dialogo).getByText('Gotas óticas cada 12 horas')).toBeInTheDocument();
    expect(within(dialogo).getByText(/Consulta general/)).toBeInTheDocument();
    expect(obtenerHistoria).toHaveBeenCalledWith('hecha', expect.objectContaining({ signal: expect.anything() }));
    // Solo lectura: el cliente no puede registrar ni editar, ni ve «Consultas anteriores» (es del personal).
    expect(within(dialogo).queryByRole('button', { name: /registrar historia|editar historia/i })).not.toBeInTheDocument();
    expect(within(dialogo).queryByText('Consultas anteriores')).not.toBeInTheDocument();
    expect(within(dialogo).queryByText(/Editable hasta/)).not.toBeInTheDocument();
  });

  it('sin historia registrada muestra «El veterinario aún no registró el diagnóstico»', async () => {
    vi.mocked(obtenerHistoria).mockRejectedValue(
      errorApi(404, 'HISTORIA_NO_ENCONTRADA', 'La cita no tiene historia clínica registrada'),
    );
    const { user } = montar();

    await user.click(await irAlHistorial(user));

    const dialogo = await screen.findByRole('dialog', { name: 'Diagnóstico de Firulais' });
    expect(await within(dialogo).findByText('El veterinario aún no registró el diagnóstico.')).toBeInTheDocument();
  });

  it('un error de red al cargar la historia se muestra con reintento', async () => {
    vi.mocked(obtenerHistoria).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Servidor caído')).mockResolvedValue(HISTORIA);
    const { user } = montar();

    await user.click(await irAlHistorial(user));
    const dialogo = await screen.findByRole('dialog');
    expect(await within(dialogo).findByText('Servidor caído')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: /reintentar/i }));
    expect(await within(dialogo).findByText('Otitis leve en el oído derecho')).toBeInTheDocument();
  });

  it('«Cerrar» cierra el modal', async () => {
    vi.mocked(obtenerHistoria).mockResolvedValue(HISTORIA);
    const { user } = montar();

    await user.click(await irAlHistorial(user));
    const dialogo = await screen.findByRole('dialog');
    await user.click(within(dialogo).getByText('Cerrar', { selector: 'button' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('las citas que no están COMPLETADA no ofrecen el diagnóstico', async () => {
    vi.mocked(listarCitas).mockReset();
    vi.mocked(listarCitas).mockResolvedValue([cita('conf', { estado: 'CONFIRMADA' })]);
    montar();

    await screen.findByRole('heading', { name: 'Consulta general' });
    expect(screen.queryByRole('button', { name: /ver diagnóstico/i })).not.toBeInTheDocument();
  });
});

describe('MisCitas: solicitudes enviadas', () => {
  const pendiente = (id, extras = {}) => cita(id, { estado: 'PENDIENTE', ...extras });

  it('separa «Solicitudes enviadas» (PENDIENTE y RECHAZADA) de «Tu próxima cita» (la confirmada)', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      cita('conf', { fechaHora: '2026-11-21T15:00:00.000Z', servicio: { nombre: 'Vacunación', nombreIcono: 'Syringe' } }),
      pendiente('pend', { fechaHora: '2026-11-22T15:00:00.000Z', servicio: { nombre: 'Baño', nombreIcono: 'Bath' } }),
      cita('rech', {
        estado: 'RECHAZADA',
        motivoRechazo: 'No atendemos ese día',
        fechaHora: '2026-11-23T15:00:00.000Z',
        servicio: { nombre: 'Cirugía', nombreIcono: 'Stethoscope' },
      }),
    ]);
    montar();

    const seccionSolicitudes = (await screen.findByRole('heading', { level: 2, name: 'Solicitudes enviadas' })).closest('section');
    expect(within(seccionSolicitudes).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Baño', 'Cirugía']);

    const seccionProximas = screen.getByRole('heading', { level: 2, name: 'Tu próxima cita' }).closest('section');
    expect(within(seccionProximas).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Vacunación']);
  });

  it('solo con una cita confirmada se destaca como «Tu próxima cita», sin las demás secciones', async () => {
    montar();
    await screen.findByRole('heading', { level: 3, name: 'Consulta general' });
    expect(screen.getByRole('heading', { level: 2, name: 'Tu próxima cita' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Solicitudes enviadas' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Más citas' })).not.toBeInTheDocument();
  });

  it('con varias confirmadas, la más cercana es «Tu próxima cita» y las demás van en «Más citas»', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      cita('lejana', { fechaHora: '2026-11-28T15:00:00.000Z', servicio: { nombre: 'Baño', nombreIcono: 'Bath' } }),
      cita('cercana', { fechaHora: '2026-11-21T15:00:00.000Z', servicio: { nombre: 'Vacunación', nombreIcono: 'Syringe' } }),
    ]);
    montar();
    const proxima = (await screen.findByRole('heading', { level: 2, name: 'Tu próxima cita' })).closest('section');
    expect(within(proxima).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Vacunación']);
    const mas = screen.getByRole('heading', { level: 2, name: 'Más citas' }).closest('section');
    expect(within(mas).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Baño']);
  });

  it('una solicitud sin leer dice «Esperando confirmación» y una leída, «Vista por la clínica»', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      pendiente('a', { servicio: { nombre: 'Baño', nombreIcono: 'Bath' } }),
      pendiente('b', {
        leidaEn: '2026-11-18T14:00:00.000Z',
        fechaHora: '2026-11-22T15:00:00.000Z',
        servicio: { nombre: 'Vacunación', nombreIcono: 'Syringe' },
      }),
    ]);
    montar();

    expect(await screen.findByText('Esperando confirmación')).toBeInTheDocument();
    expect(screen.getByText('Vista por la clínica')).toBeInTheDocument();
  });

  it('una cita RECHAZADA muestra su motivo y el enlace «Volver a reservar» a la reserva de esa clínica', async () => {
    vi.mocked(listarCitas).mockResolvedValue([
      cita('rech', { estado: 'RECHAZADA', motivoRechazo: 'No atendemos ese día' }),
    ]);
    montar();

    expect(await screen.findByText('No atendemos ese día')).toBeInTheDocument();
    expect(screen.getByText('Rechazada')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a reservar en Patitas Felices' })).toHaveAttribute(
      'href',
      '/c/patitas-felices/reservar',
    );
  });

  it('cancelar una solicitud usa «Cancelar solicitud» en el botón, el diálogo y el aviso', async () => {
    vi.mocked(cancelarCita).mockResolvedValue({ id: 'ct1', estado: 'CANCELADA' });
    vi.mocked(listarCitas).mockResolvedValueOnce([pendiente('ct1')]).mockResolvedValueOnce([]);
    const { user } = montar();

    await user.click(await screen.findByRole('button', { name: 'Cancelar solicitud de Firulais' }));
    const dialogo = screen.getByRole('dialog', { name: 'Cancelar solicitud' });
    expect(dialogo).toHaveTextContent('¿Cancelar la solicitud de Firulais (Consulta general) del 20 nov 2026, 10:00?');
    expect(within(dialogo).getByRole('button', { name: 'Conservar solicitud' })).toBeInTheDocument();

    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar solicitud' }));

    expect(cancelarCita).toHaveBeenCalledWith('ct1', '');
    expect(await screen.findByText('No tienes citas próximas')).toBeInTheDocument();
    expect(screen.getByText('Solicitud cancelada')).toBeInTheDocument();
  });

  it('en el historial, una solicitud cuya hora pasó dice «Sin respuesta» y ofrece volver a reservar', async () => {
    vi.mocked(listarCitas)
      .mockResolvedValueOnce([cita('futura')])
      .mockResolvedValueOnce([pendiente('vieja', { fechaHora: '2026-11-10T15:00:00.000Z' })]);
    const { user } = montar();
    await screen.findByRole('heading', { level: 3, name: 'Consulta general' });

    await user.click(screen.getByRole('tab', { name: 'Historial' }));

    expect(await screen.findByText('Sin respuesta')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Volver a reservar en Patitas Felices' })).toHaveAttribute(
      'href',
      '/c/patitas-felices/reservar',
    );
    expect(screen.queryByRole('button', { name: /cancelar/i })).not.toBeInTheDocument();
  });

  it('muestra la insignia «Programada por la clínica» en las citas creadas por el personal', async () => {
    vi.mocked(listarCitas).mockResolvedValue([cita('prog', { origen: 'CLINICA' }), cita('norm', { origen: 'CLIENTE', fechaHora: '2026-11-22T15:00:00.000Z' })]);
    montar();

    await screen.findAllByRole('heading', { level: 3, name: 'Consulta general' });
    expect(screen.getAllByText('Programada por la clínica')).toHaveLength(1);
  });
});
