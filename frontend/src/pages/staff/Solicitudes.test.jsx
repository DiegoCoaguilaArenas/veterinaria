import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SolicitudesProvider } from '../../context/SolicitudesProvider';
import { useTenant } from '../../context/TenantProvider';
import {
  aceptarSolicitud,
  listarSolicitudes,
  marcarLeida,
  rechazarSolicitud,
  resumenSolicitudes,
} from '../../services/citaService';
import { listarVeterinariosPublicos } from '../../services/clinicaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Solicitudes from './Solicitudes';

vi.mock('../../services/citaService');
vi.mock('../../services/clinicaService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

// "Ahora" = 18/11/2026 10:00 en Lima.
const AHORA = new Date('2026-11-18T15:00:00.000Z');

const solicitud = (id, extras = {}) => ({
  id,
  estado: 'PENDIENTE',
  modalidad: 'PRESENCIAL',
  fechaHora: '2026-11-20T15:00:00.000Z', // 10:00 Lima
  fechaFin: '2026-11-20T15:30:00.000Z',
  motivo: 'Vacuna anual',
  servicio: { id: 's1', nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
  mascota: { id: 'm1', nombre: 'Firulais', especie: 'Perro' },
  veterinario: { id: 'v1', nombre: 'Dra. Ríos' },
  cliente: { nombre: 'María Quispe', emailEnmascarado: 'm***@vetsaas.test' },
  leida: false,
  enConflicto: false,
  vencida: false,
  ...extras,
});

const S1 = () => solicitud('s1');
const S2 = () =>
  solicitud('s2', {
    mascota: { id: 'm2', nombre: 'Michi', especie: 'Gato' },
    servicio: { id: 's2', nombre: 'Vacunación', nombreIcono: 'Syringe' },
    fechaHora: '2026-11-21T15:00:00.000Z',
    leida: true,
    enConflicto: true,
    modalidad: 'VIRTUAL',
    motivo: null,
  });
const S3 = () =>
  solicitud('s3', {
    mascota: { id: 'm3', nombre: 'Rocky', especie: 'Perro' },
    fechaHora: '2026-11-18T13:00:00.000Z',
    leida: true,
    vencida: true,
  });

const respuesta = (data) => ({ data, meta: { total: data.length, limite: 200 } });
const errorApi = (status, code, message, details) => ({
  response: { status, data: { message, error: { code, ...(details ? { details } : {}) } } },
});

function montar(rol = 'VETERINARIO') {
  return renderConProviders(
    <SolicitudesProvider>
      <Solicitudes />
    </SolicitudesProvider>,
    { usuario: usuarioDePrueba(rol, { id: 'v1' }) },
  );
}

const abrir = async (user, mascota) => {
  await user.click(await screen.findByRole('button', { name: new RegExp(`^${mascota}`), expanded: false }));
};
const confirmarAceptar = async (user) => {
  const dialogo = screen.getByRole('dialog', { name: 'Aceptar solicitud' });
  await user.click(within(dialogo).getByRole('button', { name: 'Aceptar solicitud' }));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(AHORA);
  vi.mocked(listarSolicitudes).mockReset().mockResolvedValue(respuesta([S1(), S2()]));
  vi.mocked(resumenSolicitudes).mockReset().mockResolvedValue({ pendientes: 2, noLeidas: 1 });
  vi.mocked(marcarLeida).mockReset().mockResolvedValue({});
  vi.mocked(aceptarSolicitud).mockReset();
  vi.mocked(rechazarSolicitud).mockReset();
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

describe('Solicitudes: estados de la página', () => {
  it('muestra esqueletos mientras carga', () => {
    vi.mocked(listarSolicitudes).mockReturnValue(new Promise(() => {}));
    montar();
    expect(screen.getByRole('heading', { level: 1, name: 'Solicitudes' })).toBeInTheDocument();
    expect(screen.getByText('Cargando solicitudes…')).toBeInTheDocument();
  });

  it('lista las solicitudes por fecha con mascota, servicio, fecha y hora, modalidad y dueño', async () => {
    montar();

    const items = await screen.findAllByRole('listitem');
    // Solo los <li> de la lista de solicitudes (no hay más listas en la página).
    expect(items).toHaveLength(2);
    const primera = items[0];
    expect(within(primera).getByText('Firulais')).toBeInTheDocument();
    expect(within(primera).getByText('Perro')).toBeInTheDocument();
    expect(within(primera).getByText('Consulta general')).toBeInTheDocument();
    expect(within(primera).getByText(/vie, 20 nov 2026 · 10:00/)).toBeInTheDocument();
    expect(within(primera).getByText('Presencial')).toBeInTheDocument();
    expect(within(primera).getByText('Dueño: María Quispe')).toBeInTheDocument();
    expect(within(items[1]).getByText('Videoconsulta')).toBeInTheDocument();
    expect(screen.getByText('2 solicitudes por responder')).toBeInTheDocument();
  });

  it('pide la bandeja sin filtros por defecto', async () => {
    montar();
    await screen.findByText('Firulais');
    expect(listarSolicitudes).toHaveBeenCalledWith(
      { veterinarioId: undefined, incluirVencidas: false },
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('sin solicitudes muestra «No tienes solicitudes pendientes»', async () => {
    vi.mocked(listarSolicitudes).mockResolvedValue(respuesta([]));
    montar();
    expect(await screen.findByText('No tienes solicitudes pendientes')).toBeInTheDocument();
  });

  it('ante un error muestra el mensaje y permite reintentar', async () => {
    vi.mocked(listarSolicitudes).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Fallo del servidor'));
    const { user } = montar();

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));

    expect(await screen.findByText('Firulais')).toBeInTheDocument();
    expect(listarSolicitudes).toHaveBeenCalledTimes(2);
  });

  it('si el servidor recortó la lista (meta.total > mostradas) lo dice', async () => {
    vi.mocked(listarSolicitudes).mockResolvedValue({ data: [S1()], meta: { total: 250, limite: 200 } });
    montar();
    expect(await screen.findByText(/mostrando las primeras 1 de 250/)).toBeInTheDocument();
  });
});

describe('Solicitudes: marcas «Nueva», «En conflicto» y «Vencida»', () => {
  it('marca «Nueva» solo las no leídas', async () => {
    montar();
    const items = await screen.findAllByRole('listitem');
    expect(within(items[0]).getByText('Nueva')).toBeInTheDocument();
    expect(within(items[1]).queryByText('Nueva')).not.toBeInTheDocument();
  });

  it('«En conflicto» lleva una explicación accesible (texto para lectores de pantalla y aviso al abrir)', async () => {
    const { user } = montar();
    const items = await screen.findAllByRole('listitem');
    expect(within(items[1]).getByText(/Se solapa con una cita confirmada o con otra solicitud/, { selector: '.sr-only' })).toBeInTheDocument();
    expect(within(items[1]).getByText('En conflicto')).toBeInTheDocument();

    await abrir(user, 'Michi');
    expect(within(items[1]).getByRole('status')).toHaveTextContent(/Se solapa con una cita confirmada/);
  });

  it('«Vencida» solo aparece con el interruptor, se explica y no ofrece «Aceptar» (solo rechazar)', async () => {
    vi.mocked(listarSolicitudes).mockImplementation((filtros) =>
      Promise.resolve(respuesta(filtros.incluirVencidas ? [S1(), S3()] : [S1()])),
    );
    const { user } = montar();
    await screen.findByText('Firulais');
    expect(screen.queryByText('Rocky')).not.toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Mostrar vencidas' }));
    await screen.findByText('Rocky');
    expect(listarSolicitudes).toHaveBeenLastCalledWith(
      expect.objectContaining({ incluirVencidas: true }),
      expect.anything(),
    );

    const item = screen.getAllByRole('listitem')[1];
    expect(within(item).getByText('Vencida')).toBeInTheDocument();
    await abrir(user, 'Rocky');
    expect(within(item).queryByRole('button', { name: 'Aceptar solicitud de Rocky' })).not.toBeInTheDocument();
    expect(within(item).getByRole('button', { name: 'Rechazar solicitud de Rocky' })).toBeInTheDocument();
    expect(within(item).getAllByText(/La hora de la solicitud ya pasó: solo se puede rechazar/).length).toBeGreaterThanOrEqual(2);
  });
});

describe('Solicitudes: abrir marca como leída (solo el veterinario)', () => {
  it('el VETERINARIO al abrir una solicitud no leída llama a marcarLeida, quita «Nueva» y refresca el contador', async () => {
    const { user } = montar('VETERINARIO');
    await screen.findByText('Firulais');
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalledTimes(1));

    await abrir(user, 'Firulais');

    expect(marcarLeida).toHaveBeenCalledWith('s1');
    const item = screen.getAllByRole('listitem')[0];
    await waitFor(() => expect(within(item).queryByText('Nueva')).not.toBeInTheDocument());
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalledTimes(2));
  });

  it('una solicitud ya leída no vuelve a llamar a marcarLeida', async () => {
    const { user } = montar('VETERINARIO');
    await abrir(user, 'Michi');
    expect(marcarLeida).not.toHaveBeenCalled();
  });

  it('el ADMIN al abrir NO marca como leída (el backend le daría 403)', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await abrir(user, 'Firulais');

    expect(marcarLeida).not.toHaveBeenCalled();
    expect(within(screen.getAllByRole('listitem')[0]).getByText('Nueva')).toBeInTheDocument();
    // Pero sí ve el detalle.
    expect(screen.getByText('Vacuna anual')).toBeInTheDocument();
    expect(screen.getByText('m***@vetsaas.test')).toBeInTheDocument();
  });

  it('si marcarLeida falla no rompe la página ni molesta al usuario', async () => {
    vi.mocked(marcarLeida).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Fallo'));
    const { user } = montar('VETERINARIO');
    await abrir(user, 'Firulais');

    await waitFor(() => expect(marcarLeida).toHaveBeenCalled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Firulais/, expanded: true })).toBeInTheDocument();
  });

  it('el detalle muestra motivo, veterinario, dueño y correo parcial, y se puede plegar', async () => {
    const { user } = montar('VETERINARIO');
    await abrir(user, 'Firulais');

    const item = screen.getAllByRole('listitem')[0];
    expect(within(item).getByText('Vacuna anual')).toBeInTheDocument();
    expect(within(item).getByText('Dra. Ríos')).toBeInTheDocument();
    expect(within(item).getByText('m***@vetsaas.test')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Firulais/, expanded: true }));
    expect(within(item).queryByText('Vacuna anual')).not.toBeInTheDocument();
  });

  it('sin motivo lo dice', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await abrir(user, 'Michi');
    expect(screen.getByText('No indicó un motivo.')).toBeInTheDocument();
  });
});

describe('Solicitudes: aceptar', () => {
  it('pide confirmación con el resumen de la cita, acepta, avisa y recarga lista y contador', async () => {
    vi.mocked(aceptarSolicitud).mockResolvedValue({ ...S1(), estado: 'CONFIRMADA' });
    const { user } = montar('VETERINARIO');
    await abrir(user, 'Firulais');
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalledTimes(2));
    const listasAntes = vi.mocked(listarSolicitudes).mock.calls.length;

    await user.click(screen.getByRole('button', { name: 'Aceptar solicitud de Firulais' }));

    const dialogo = screen.getByRole('dialog', { name: 'Aceptar solicitud' });
    expect(aceptarSolicitud).not.toHaveBeenCalled();
    expect(within(dialogo).getByText('Firulais · Perro')).toBeInTheDocument();
    expect(within(dialogo).getByText('Consulta general')).toBeInTheDocument();
    expect(within(dialogo).getByText('vie, 20 nov 2026 · 10:00')).toBeInTheDocument();
    expect(within(dialogo).getByText('Dra. Ríos')).toBeInTheDocument();
    expect(within(dialogo).getByText('María Quispe')).toBeInTheDocument();

    vi.mocked(listarSolicitudes).mockResolvedValue(respuesta([S2()]));
    await confirmarAceptar(user);

    expect(aceptarSolicitud).toHaveBeenCalledWith('s1');
    expect(await screen.findByText('Solicitud aceptada. La cita quedó confirmada.')).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarSolicitudes).mock.calls.length).toBeGreaterThan(listasAntes));
    await waitFor(() => expect(screen.queryByText('Firulais')).not.toBeInTheDocument());
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalledTimes(3));
  });

  it('«Volver» en la confirmación no acepta nada', async () => {
    const { user } = montar('VETERINARIO');
    await abrir(user, 'Firulais');
    await user.click(screen.getByRole('button', { name: 'Aceptar solicitud de Firulais' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Aceptar solicitud' })).getByRole('button', { name: 'Volver' }));

    expect(aceptarSolicitud).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  async function aceptarConError(error) {
    vi.mocked(aceptarSolicitud).mockRejectedValue(error);
    const utils = montar('VETERINARIO');
    await abrir(utils.user, 'Firulais');
    const listasAntes = vi.mocked(listarSolicitudes).mock.calls.length;
    await utils.user.click(screen.getByRole('button', { name: 'Aceptar solicitud de Firulais' }));
    await confirmarAceptar(utils.user);
    return { ...utils, listasAntes };
  }

  it('409 HORARIO_NO_DISPONIBLE: aviso claro y recarga la lista', async () => {
    const { listasAntes } = await aceptarConError(
      errorApi(409, 'HORARIO_NO_DISPONIBLE', 'El veterinario ya tiene una cita en ese horario'),
    );

    expect(await screen.findByText(/ese horario ya está ocupado por otra cita confirmada del veterinario/)).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarSolicitudes).mock.calls.length).toBeGreaterThan(listasAntes));
    expect(screen.queryByText('Solicitud aceptada. La cita quedó confirmada.')).not.toBeInTheDocument();
  });

  it('409 CONFLICTO_ESTADO: avisa de que la solicitud cambió y recarga', async () => {
    const { listasAntes } = await aceptarConError(errorApi(409, 'CONFLICTO_ESTADO', 'La cita cambió de estado'));

    expect(await screen.findByText(/La solicitud cambió mientras la revisabas/)).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarSolicitudes).mock.calls.length).toBeGreaterThan(listasAntes));
  });

  it('422 SOLICITUD_VENCIDA: explica que ya pasó la hora y recarga', async () => {
    const { listasAntes } = await aceptarConError(errorApi(422, 'SOLICITUD_VENCIDA', 'La solicitud venció'));

    expect(await screen.findByText(/La hora de esta solicitud ya pasó, así que no se puede aceptar/)).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarSolicitudes).mock.calls.length).toBeGreaterThan(listasAntes));
  });

  it('otro error muestra el mensaje del servidor como error y no recarga', async () => {
    const { listasAntes } = await aceptarConError(errorApi(500, 'ERROR_INTERNO', 'Fallo del servidor'));

    expect(await screen.findByRole('alert')).toHaveTextContent('Fallo del servidor');
    expect(vi.mocked(listarSolicitudes).mock.calls.length).toBe(listasAntes);
  });
});

describe('Solicitudes: rechazar', () => {
  const abrirRechazo = async (user, mascota = 'Firulais') => {
    await abrir(user, mascota);
    await user.click(screen.getByRole('button', { name: `Rechazar solicitud de ${mascota}` }));
    return screen.getByRole('dialog', { name: 'Rechazar solicitud' });
  };

  it('abre el diálogo con un campo de motivo obligatorio, contador y errores en línea', async () => {
    const { user } = montar('VETERINARIO');
    const dialogo = await abrirRechazo(user);

    const campo = within(dialogo).getByLabelText(/Motivo del rechazo/);
    expect(campo).toHaveAttribute('maxlength', '500');
    expect(within(dialogo).getByText('0/500')).toBeInTheDocument();

    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(within(dialogo).getByText('Escribe el motivo del rechazo: el cliente lo verá.')).toBeInTheDocument();
    expect(campo).toHaveAttribute('aria-invalid', 'true');

    await user.type(campo, 'Ya');
    expect(within(dialogo).queryByText('Escribe el motivo del rechazo: el cliente lo verá.')).not.toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(within(dialogo).getByText('El motivo debe tener al menos 5 caracteres.')).toBeInTheDocument();
    expect(within(dialogo).getByText('2/500')).toBeInTheDocument();
    expect(rechazarSolicitud).not.toHaveBeenCalled();
  });

  it('con un motivo válido llama a rechazarSolicitud, avisa y recarga lista y contador', async () => {
    vi.mocked(rechazarSolicitud).mockResolvedValue({ ...S1(), estado: 'RECHAZADA' });
    const { user } = montar('ADMIN_CLINICA');
    const dialogo = await abrirRechazo(user);
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalledTimes(1));
    const listasAntes = vi.mocked(listarSolicitudes).mock.calls.length;

    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'Ese día no atendemos');
    vi.mocked(listarSolicitudes).mockResolvedValue(respuesta([S2()]));
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));

    expect(rechazarSolicitud).toHaveBeenCalledWith('s1', 'Ese día no atendemos');
    expect(await screen.findByText('Solicitud rechazada. El cliente verá el motivo.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Rechazar solicitud' })).not.toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarSolicitudes).mock.calls.length).toBeGreaterThan(listasAntes));
    await waitFor(() => expect(screen.queryByText('Firulais')).not.toBeInTheDocument());
    await waitFor(() => expect(resumenSolicitudes).toHaveBeenCalledTimes(2));
  });

  it('409 al rechazar: lo explica en el diálogo y recarga la lista', async () => {
    vi.mocked(rechazarSolicitud).mockRejectedValue(errorApi(409, 'CONFLICTO_ESTADO', 'La cita cambió de estado'));
    const { user } = montar('VETERINARIO');
    const dialogo = await abrirRechazo(user);
    const listasAntes = vi.mocked(listarSolicitudes).mock.calls.length;

    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'Sin disponibilidad');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));

    expect(await within(dialogo).findByText(/ya fue respondida o el cliente la canceló/)).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarSolicitudes).mock.calls.length).toBeGreaterThan(listasAntes));
  });

  it('«Volver» y Esc cierran el diálogo sin rechazar', async () => {
    const { user } = montar('VETERINARIO');
    const dialogo = await abrirRechazo(user);
    await user.click(within(dialogo).getByRole('button', { name: 'Volver' }));
    expect(screen.queryByRole('dialog', { name: 'Rechazar solicitud' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Rechazar solicitud de Firulais' }));
    expect(screen.getByRole('dialog', { name: 'Rechazar solicitud' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Rechazar solicitud' })).not.toBeInTheDocument();
    expect(rechazarSolicitud).not.toHaveBeenCalled();
  });
});

describe('Solicitudes: filtros del administrador', () => {
  it('el ADMIN ve el filtro de veterinario (lista de la clínica) y filtra la bandeja', async () => {
    const { user } = montar('ADMIN_CLINICA');
    const select = await screen.findByLabelText('Veterinario');
    await waitFor(() => expect(within(select).getAllByRole('option')).toHaveLength(3));
    expect(listarVeterinariosPublicos).toHaveBeenCalledWith('clinica-1', expect.anything());
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Todos', 'Dra. Ríos', 'Dr. Paz']);

    await user.selectOptions(select, 'v2');

    await waitFor(() =>
      expect(listarSolicitudes).toHaveBeenLastCalledWith(
        { veterinarioId: 'v2', incluirVencidas: false },
        expect.anything(),
      ),
    );
  });

  it('el VETERINARIO no ve el filtro por veterinario ni pide la lista, pero sí «Mostrar vencidas»', async () => {
    montar('VETERINARIO');
    await screen.findByText('Firulais');
    expect(screen.queryByLabelText('Veterinario')).not.toBeInTheDocument();
    expect(listarVeterinariosPublicos).not.toHaveBeenCalled();
    expect(screen.getByRole('switch', { name: 'Mostrar vencidas' })).not.toBeChecked();
  });

  it('el interruptor «Mostrar vencidas» recarga con incluirVencidas', async () => {
    const { user } = montar('ADMIN_CLINICA');
    await screen.findByText('Firulais');
    await user.click(screen.getByRole('switch', { name: 'Mostrar vencidas' }));

    await waitFor(() =>
      expect(listarSolicitudes).toHaveBeenLastCalledWith(
        { veterinarioId: undefined, incluirVencidas: true },
        expect.anything(),
      ),
    );
    expect(screen.getByRole('switch', { name: 'Mostrar vencidas' })).toBeChecked();
  });
});
