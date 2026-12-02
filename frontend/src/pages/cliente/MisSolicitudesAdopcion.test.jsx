import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelarSolicitudAdopcion, listarSolicitudesAdopcion } from '../../services/solicitudAdopcionService';
import { solicitud } from '../../test/adopcion';
import { errorApi, pagina } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import MisSolicitudesAdopcion from './MisSolicitudesAdopcion';

vi.mock('../../services/solicitudAdopcionService');

const montar = () => renderConProviders(<MisSolicitudesAdopcion />, { usuario: usuarioDePrueba('CLIENTE'), ruta: '/cuenta/adopciones' });
const cabecera = (nombre) => screen.getByRole('button', { name: new RegExp(`^${nombre}`) });

beforeEach(() => {
  vi.mocked(listarSolicitudesAdopcion).mockReset().mockResolvedValue(pagina([solicitud('a'), solicitud('b', { estado: 'APROBADA' })]));
  vi.mocked(cancelarSolicitudAdopcion).mockReset().mockResolvedValue(solicitud('a', { estado: 'CANCELADA' }));
});

describe('MisSolicitudesAdopcion', () => {
  it('carga y lista las solicitudes con su estado', async () => {
    montar();
    expect(screen.getByText('Cargando tus solicitudes…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Mis solicitudes de adopción' });
    expect(within(lista).getByText('Firulais a')).toBeInTheDocument();
    expect(within(lista).getByText('Aprobada')).toBeInTheDocument();
    expect(listarSolicitudesAdopcion).toHaveBeenCalledWith({ limite: 10, pagina: 1 }, expect.objectContaining({ signal: expect.anything() }));
  });

  it('sin solicitudes invita a ver las mascotas en adopción', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(pagina([]));
    montar();
    expect(await screen.findByText('Aún no has solicitado adoptar')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver mascotas en adopción' })).toHaveAttribute('href', '/adopcion');
  });

  it('si falla muestra el error con reintento', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar tus solicitudes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Mis solicitudes de adopción' })).toBeInTheDocument();
  });

  it('filtra por estado y un filtro sin resultados ofrece ver todas', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValueOnce(pagina([solicitud('a')])).mockResolvedValue(pagina([]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mis solicitudes de adopción' });
    await user.selectOptions(screen.getByLabelText('Estado'), 'RECHAZADA');
    await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, estado: 'RECHAZADA' }, expect.anything()));
    expect(await screen.findByText('No hay solicitudes con ese estado')).toBeInTheDocument();
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(pagina([solicitud('a')]));
    await user.click(screen.getByRole('button', { name: 'Ver todas' }));
    expect(await screen.findByRole('list', { name: 'Mis solicitudes de adopción' })).toBeInTheDocument();
  });

  it('pagina los resultados', async () => {
    vi.mocked(listarSolicitudesAdopcion).mockResolvedValue(pagina([solicitud('a')], { total: 25, paginas: 3 }));
    const { user } = montar();
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenLastCalledWith({ limite: 10, pagina: 2 }, expect.anything()));
  });

  describe('cancelar', () => {
    async function abrirYCancelar(user) {
      await screen.findByRole('list', { name: 'Mis solicitudes de adopción' });
      await user.click(cabecera('Firulais a'));
      await user.click(screen.getByRole('button', { name: 'Cancelar solicitud (Firulais a)' }));
      return screen.getByRole('alertdialog', { name: 'Cancelar la solicitud' });
    }

    it('solo las pendientes tienen el botón', async () => {
      const { user } = montar();
      await screen.findByRole('list', { name: 'Mis solicitudes de adopción' });
      await user.click(cabecera('Firulais b'));
      expect(screen.queryByRole('button', { name: /Cancelar solicitud \(/ })).not.toBeInTheDocument();
    });

    it('pide confirmación con el resumen y, si se confirma, cancela y recarga', async () => {
      const { user } = montar();
      const dialogo = await abrirYCancelar(user);
      expect(within(dialogo).getByText('Firulais a')).toBeInTheDocument();
      expect(within(dialogo).getByText('Patitas Felices')).toBeInTheDocument();
      await user.click(within(dialogo).getByRole('button', { name: 'Cancelar solicitud' }));
      await waitFor(() => expect(cancelarSolicitudAdopcion).toHaveBeenCalledWith('a'));
      await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenCalledTimes(2));
    });

    it('«Volver» no cancela nada', async () => {
      const { user } = montar();
      const dialogo = await abrirYCancelar(user);
      await user.click(within(dialogo).getByRole('button', { name: 'Volver' }));
      expect(cancelarSolicitudAdopcion).not.toHaveBeenCalled();
    });

    it('si la solicitud ya cambió (CONFLICTO_ESTADO) avisa y recarga', async () => {
      vi.mocked(cancelarSolicitudAdopcion).mockRejectedValue(errorApi(409, 'CONFLICTO_ESTADO', 'Cambió'));
      const { user } = montar();
      const dialogo = await abrirYCancelar(user);
      await user.click(within(dialogo).getByRole('button', { name: 'Cancelar solicitud' }));
      expect(await screen.findByText(/La solicitud cambió mientras la modificabas/)).toBeInTheDocument();
      await waitFor(() => expect(listarSolicitudesAdopcion).toHaveBeenCalledTimes(2));
    });

    it('otro error se avisa sin recargar', async () => {
      vi.mocked(cancelarSolicitudAdopcion).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Se cayó'));
      const { user } = montar();
      const dialogo = await abrirYCancelar(user);
      await user.click(within(dialogo).getByRole('button', { name: 'Cancelar solicitud' }));
      expect(await screen.findByText('Se cayó')).toBeInTheDocument();
      expect(listarSolicitudesAdopcion).toHaveBeenCalledTimes(1);
    });
  });
});
