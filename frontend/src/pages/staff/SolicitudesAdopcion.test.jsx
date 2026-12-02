import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSolicitudesAdopcion } from '../../context/SolicitudesAdopcionProvider';
import { cambiarEstadoSolicitudAdopcion, listarSolicitudesAdopcion, marcarSolicitudAdopcionLeida } from '../../services/solicitudAdopcionService';
import { solicitud } from '../../test/adopcion';
import { errorApi, pagina } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import SolicitudesAdopcion from './SolicitudesAdopcion';

vi.mock('../../services/solicitudAdopcionService');
vi.mock('../../context/SolicitudesAdopcionProvider', () => ({ useSolicitudesAdopcion: vi.fn() }));

const refrescar = vi.fn();
const S = (id, extras) => solicitud(id, { mascota: { ...solicitud(id).mascota, nombre: `Rocky ${id}` }, ...extras }, { personal: true });

const montar = (rol = 'ADMIN_CLINICA') => renderConProviders(<SolicitudesAdopcion />, { usuario: usuarioDePrueba(rol), ruta: '/panel/solicitudes-adopcion' });
const cabecera = (nombre) => screen.getByRole('button', { name: new RegExp(`^${nombre}`) });
const accion = (nombre, mascota) => screen.getByRole('button', { name: `${nombre} (${mascota}, Rosa Cliente)` });

beforeEach(() => {
  refrescar.mockReset().mockResolvedValue();
  vi.mocked(useSolicitudesAdopcion).mockReturnValue({ pendientes: 1, noLeidas: 1, refrescar, cargando: false, error: null });
  vi.mocked(listarSolicitudesAdopcion).mockReset().mockResolvedValue(pagina([S('a')]));
  vi.mocked(marcarSolicitudAdopcionLeida).mockReset().mockResolvedValue({ id: 'a', leida: true });
  vi.mocked(cambiarEstadoSolicitudAdopcion).mockReset().mockResolvedValue({ id: 'a' });
});

describe('SolicitudesAdopcion (panel): lista', () => {
  it('por defecto muestra las PENDIENTES', async () => {
    montar();
    expect(screen.getByText('Cargando solicitudes…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Solicitudes de adopción' });
    expect(within(lista).getByText('Rocky a')).toBeInTheDocument();
    expect(listarSolicitudesAdopcion).toHaveBeenCalledWith({ limite: 10, pagina: 1, estado: 'PENDIENTE' }, expect.objectContaining({ signal: expect.anything() }));
    expect(screen.getByLabelText('Estado')).toHaveValue('PENDIENTE');
  });

  it('sin pendientes lo dice y ofrece ver todas', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValueOnce(pagina([])).mockResolvedValue(pagina([S('a', { estado: 'APROBADA' })]));
    const { user } = montar();
    expect(await screen.findByText('No hay solicitudes pendientes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver todas las solicitudes' }));
    await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenLastCalledWith({ limite: 10, pagina: 1 }, expect.anything()));
  });

  it('si falla muestra el error con reintento', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar las solicitudes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Solicitudes de adopción' })).toBeInTheDocument();
  });

  it('cambiar el filtro vuelve a consultar desde la página 1 y pagina', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(pagina([S('a')], { total: 25, paginas: 3 }));
    const { user } = montar();
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenLastCalledWith({ limite: 10, pagina: 2, estado: 'PENDIENTE' }, expect.anything()));
    await user.selectOptions(screen.getByLabelText('Estado'), 'APROBADA');
    await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, estado: 'APROBADA' }, expect.anything()));
  });
});

describe('SolicitudesAdopcion (panel): marcar como leída', () => {
  it('al abrir una nueva la marca como leída una sola vez y refresca la insignia', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Solicitudes de adopción' });
    expect(screen.getByText('Nueva')).toBeInTheDocument();
    await user.click(cabecera('Rocky a'));
    await waitFor(() => expect(marcarSolicitudAdopcionLeida).toHaveBeenCalledWith('a'));
    await waitFor(() => expect(refrescar).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Nueva')).not.toBeInTheDocument());
    await user.click(cabecera('Rocky a'));
    await user.click(cabecera('Rocky a'));
    expect(marcarSolicitudAdopcionLeida).toHaveBeenCalledTimes(1);
  });

  it('una ya leída no se vuelve a marcar', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(pagina([S('a', { leida: true })]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Solicitudes de adopción' });
    await user.click(cabecera('Rocky a'));
    expect(marcarSolicitudAdopcionLeida).not.toHaveBeenCalled();
  });

  it('si marcarla falla no rompe nada y se reintenta al volver a abrir', async () => {
    vi.mocked(marcarSolicitudAdopcionLeida).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Solicitudes de adopción' });
    await user.click(cabecera('Rocky a'));
    await waitFor(() => expect(marcarSolicitudAdopcionLeida).toHaveBeenCalledTimes(1));
    await user.click(cabecera('Rocky a'));
    await user.click(cabecera('Rocky a'));
    await waitFor(() => expect(marcarSolicitudAdopcionLeida).toHaveBeenCalledTimes(2));
  });
});

describe('SolicitudesAdopcion (panel): acciones', () => {
  async function abrir(user) {
    await screen.findByRole('list', { name: 'Solicitudes de adopción' });
    await user.click(cabecera('Rocky a'));
  }

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s aprueba con una confirmación que advierte del efecto y refresca lista y contador', async (rol) => {
    const { user } = montar(rol);
    await abrir(user);
    await user.click(accion('Aprobar', 'Rocky a'));
    const dialogo = screen.getByRole('dialog', { name: 'Aprobar la adopción' });
    expect(within(dialogo).getByText(/pasará a «Adoptada»/)).toBeInTheDocument();
    expect(within(dialogo).getByText(/No se puede deshacer/)).toBeInTheDocument();
    expect(within(dialogo).getByText('Rosa Cliente')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Aprobar adopción' }));

    await waitFor(() => expect(cambiarEstadoSolicitudAdopcion).toHaveBeenCalledWith('a', { estado: 'APROBADA' }));
    await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenCalledTimes(2));
    expect(refrescar).toHaveBeenCalled();
  });

  it('«Volver» en la confirmación no aprueba', async () => {
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Aprobar', 'Rocky a'));
    await user.click(within(screen.getByRole('dialog', { name: 'Aprobar la adopción' })).getByRole('button', { name: 'Volver' }));
    expect(cambiarEstadoSolicitudAdopcion).not.toHaveBeenCalled();
  });

  it('rechazar pide un motivo (mínimo 5) y lo envía como motivoRechazo', async () => {
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Rechazar', 'Rocky a'));
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar la solicitud' });
    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'abc');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(within(dialogo).getByText(/al menos 5 caracteres/)).toBeInTheDocument();
    expect(cambiarEstadoSolicitudAdopcion).not.toHaveBeenCalled();

    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'defg');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    await waitFor(() => expect(cambiarEstadoSolicitudAdopcion).toHaveBeenCalledWith('a', { estado: 'RECHAZADA', motivoRechazo: 'abcdefg' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rechazar la solicitud' })).not.toBeInTheDocument());
  });

  it('una solicitud «en conflicto» solo se puede rechazar', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(pagina([S('a', { enConflicto: true, leida: true })]));
    const { user } = montar();
    await abrir(user);
    expect(screen.queryByRole('button', { name: /Aprobar/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rechazar/ })).toBeInTheDocument();
  });

  it('si la mascota ya fue adoptada al aprobar (409) avisa y recarga', async () => {
    vi.mocked(cambiarEstadoSolicitudAdopcion).mockRejectedValue(errorApi(409, 'MASCOTA_NO_DISPONIBLE', 'Adoptada'));
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Aprobar', 'Rocky a'));
    await user.click(within(screen.getByRole('dialog', { name: 'Aprobar la adopción' })).getByRole('button', { name: 'Aprobar adopción' }));
    expect(await screen.findByText(/ya fue adoptada/)).toBeInTheDocument();
    await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenCalledTimes(2));
    expect(refrescar).toHaveBeenCalled();
  });

  it('si la solicitud ya cambió mientras se escribía el motivo, avisa, recarga y cierra el diálogo', async () => {
    vi.mocked(cambiarEstadoSolicitudAdopcion).mockRejectedValue(errorApi(409, 'CONFLICTO_ESTADO', 'Cambió'));
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Rechazar', 'Rocky a'));
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar la solicitud' });
    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'Ya hay otra familia');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(await screen.findByText(/La solicitud cambió mientras la modificabas/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rechazar la solicitud' })).not.toBeInTheDocument());
    expect(listarSolicitudesAdopcion).toHaveBeenCalledTimes(2);
  });

  it('otro error del servidor al rechazar deja el diálogo abierto con el mensaje', async () => {
    vi.mocked(cambiarEstadoSolicitudAdopcion).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Se cayó el servidor'));
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Rechazar', 'Rocky a'));
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar la solicitud' });
    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'Ya hay otra familia');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar solicitud' }));
    expect(await within(dialogo).findByText('Se cayó el servidor')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Rechazar la solicitud' })).toBeInTheDocument();
  });
});

describe('SolicitudesAdopcion (panel): vencidas (mejora C2)', () => {
  const vencida = (id = 'a') => S(id, { vencida: true, leida: true });

  it('avisa cuántas solicitudes llevan más de 30 días sin respuesta', async () => {
    vi.mocked(useSolicitudesAdopcion).mockReturnValue({ pendientes: 3, noLeidas: 0, vencidas: 2, refrescar, cargando: false, error: null });
    montar();
    expect(await screen.findByText('Solicitudes sin respuesta')).toBeInTheDocument();
    expect(screen.getByText(/2 solicitudes llevan más de 30 días pendientes/)).toBeInTheDocument();
  });

  it('con una usa el singular y sin vencidas no hay aviso', async () => {
    vi.mocked(useSolicitudesAdopcion).mockReturnValue({ pendientes: 1, noLeidas: 0, vencidas: 1, refrescar, cargando: false, error: null });
    const { unmount } = montar();
    expect(await screen.findByText(/1 solicitud lleva más de 30 días pendiente\./)).toBeInTheDocument();
    unmount();
    vi.mocked(useSolicitudesAdopcion).mockReturnValue({ pendientes: 1, noLeidas: 0, vencidas: 0, refrescar, cargando: false, error: null });
    montar();
    await screen.findByRole('list', { name: 'Solicitudes de adopción' });
    expect(screen.queryByText('Solicitudes sin respuesta')).not.toBeInTheDocument();
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s cierra una vencida con confirmación y el motivo automático', async (rol) => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(pagina([vencida()]));
    const { user } = montar(rol);
    await screen.findByRole('list', { name: 'Solicitudes de adopción' });
    expect(screen.getByText('Vencida')).toBeInTheDocument();
    await user.click(cabecera('Rocky a'));
    await user.click(accion('Cerrar sin respuesta', 'Rocky a'));
    const dialogo = screen.getByRole('alertdialog', { name: 'Cerrar la solicitud sin respuesta' });
    expect(within(dialogo).getByText(/Sin respuesta de la clínica/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Motivo del rechazo/)).not.toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Cerrar solicitud' }));

    await waitFor(() =>
      expect(cambiarEstadoSolicitudAdopcion).toHaveBeenCalledWith('a', { estado: 'RECHAZADA', motivoRechazo: 'Sin respuesta de la clínica' }),
    );
    await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenCalledTimes(2));
    expect(refrescar).toHaveBeenCalled();
  });

  it('«Volver» en la confirmación no cierra nada', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(pagina([vencida()]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Solicitudes de adopción' });
    await user.click(cabecera('Rocky a'));
    await user.click(accion('Cerrar sin respuesta', 'Rocky a'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(cambiarEstadoSolicitudAdopcion).not.toHaveBeenCalled();
  });
});
