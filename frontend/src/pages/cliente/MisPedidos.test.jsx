import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelarPedidoCliente, listarPedidos } from '../../services/pedidoService';
import { errorApi, pagina, pedido } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import MisPedidos from './MisPedidos';

vi.mock('../../services/pedidoService');

const montar = () => renderConProviders(<MisPedidos />, { usuario: usuarioDePrueba('CLIENTE'), ruta: '/cuenta/pedidos' });
const cabecera = (codigo) => screen.getByRole('button', { name: new RegExp(`^${codigo}`) });

beforeEach(() => {
  vi.mocked(listarPedidos).mockReset().mockResolvedValue(pagina([pedido('a', { codigo: 'PED-AAA111' }), pedido('b', { codigo: 'PED-BBB222', estado: 'LISTO' })]));
  vi.mocked(cancelarPedidoCliente).mockReset().mockResolvedValue(pedido('a', { estado: 'CANCELADO' }));
});

describe('MisPedidos', () => {
  it('carga y lista los pedidos con su estado', async () => {
    montar();
    expect(screen.getByText('Cargando tus pedidos…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Mis pedidos' });
    expect(within(lista).getByText('PED-AAA111')).toBeInTheDocument();
    expect(within(lista).getByText('PED-BBB222')).toBeInTheDocument();
    expect(within(lista).getByText('Listo para recoger')).toBeInTheDocument();
    expect(listarPedidos).toHaveBeenCalledWith({ limite: 10, pagina: 1 }, expect.objectContaining({ signal: expect.anything() }));
  });

  it('sin pedidos invita a buscar una clínica', async () => {
    vi.mocked(listarPedidos).mockResolvedValue(pagina([]));
    montar();
    expect(await screen.findByText('Aún no has hecho pedidos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buscar una clínica' })).toHaveAttribute('href', '/');
  });

  it('si falla muestra el error con reintento', async () => {
    vi.mocked(listarPedidos).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar tus pedidos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Mis pedidos' })).toBeInTheDocument();
  });

  it('filtra por estado y vuelve a la página 1', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mis pedidos' });
    await user.selectOptions(screen.getByLabelText('Estado'), 'LISTO');
    await waitFor(() => expect(listarPedidos).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, estado: 'LISTO' }, expect.anything()));
  });

  it('un filtro sin resultados ofrece ver todos', async () => {
    vi.mocked(listarPedidos).mockResolvedValueOnce(pagina([pedido('a')])).mockResolvedValue(pagina([]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Mis pedidos' });
    await user.selectOptions(screen.getByLabelText('Estado'), 'ENTREGADO');
    expect(await screen.findByText('No hay pedidos con ese estado')).toBeInTheDocument();
    vi.mocked(listarPedidos).mockResolvedValue(pagina([pedido('a')]));
    await user.click(screen.getByRole('button', { name: 'Ver todos' }));
    expect(await screen.findByRole('list', { name: 'Mis pedidos' })).toBeInTheDocument();
  });

  it('pagina los resultados', async () => {
    vi.mocked(listarPedidos).mockResolvedValue(pagina([pedido('a')], { total: 25, paginas: 3 }));
    const { user } = montar();
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarPedidos).toHaveBeenLastCalledWith({ limite: 10, pagina: 2 }, expect.anything()));
  });

  describe('cancelar', () => {
    async function abrirYCancelar(user) {
      await screen.findByRole('list', { name: 'Mis pedidos' });
      await user.click(cabecera('PED-AAA111'));
      await user.click(screen.getByRole('button', { name: 'Cancelar pedido (PED-AAA111)' }));
      return screen.getByRole('alertdialog', { name: 'Cancelar el pedido' });
    }

    it('solo los pendientes tienen el botón; los demás estados no', async () => {
      const { user } = montar();
      await screen.findByRole('list', { name: 'Mis pedidos' });
      await user.click(cabecera('PED-BBB222'));
      expect(screen.queryByRole('button', { name: /Cancelar pedido \(/ })).not.toBeInTheDocument();
    });

    it('pide confirmación con el resumen y, si se confirma, cancela y recarga', async () => {
      const { user } = montar();
      const dialogo = await abrirYCancelar(user);
      expect(within(dialogo).getByText('PED-AAA111')).toBeInTheDocument();
      expect(within(dialogo).getByText('Patitas Felices')).toBeInTheDocument();
      await user.click(within(dialogo).getByRole('button', { name: 'Cancelar pedido' }));

      await waitFor(() => expect(cancelarPedidoCliente).toHaveBeenCalledWith('a'));
      await waitFor(() => expect(listarPedidos).toHaveBeenCalledTimes(2)); // recarga la lista
    });

    it('«Volver» no cancela nada', async () => {
      const { user } = montar();
      const dialogo = await abrirYCancelar(user);
      await user.click(within(dialogo).getByRole('button', { name: 'Volver' }));
      expect(cancelarPedidoCliente).not.toHaveBeenCalled();
    });

    it('si el pedido ya cambió (TRANSICION_INVALIDA) avisa y recarga la lista', async () => {
      vi.mocked(cancelarPedidoCliente).mockRejectedValue(errorApi(409, 'TRANSICION_INVALIDA', 'Ya no'));
      const { user } = montar();
      const dialogo = await abrirYCancelar(user);
      await user.click(within(dialogo).getByRole('button', { name: 'Cancelar pedido' }));
      expect(await screen.findByText(/Ese cambio ya no es posible/)).toBeInTheDocument();
      await waitFor(() => expect(listarPedidos).toHaveBeenCalledTimes(2));
    });

    it('otro error se avisa sin recargar', async () => {
      vi.mocked(cancelarPedidoCliente).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Se cayó'));
      const { user } = montar();
      const dialogo = await abrirYCancelar(user);
      await user.click(within(dialogo).getByRole('button', { name: 'Cancelar pedido' }));
      expect(await screen.findByText('Se cayó')).toBeInTheDocument();
      expect(listarPedidos).toHaveBeenCalledTimes(1);
    });
  });
});
