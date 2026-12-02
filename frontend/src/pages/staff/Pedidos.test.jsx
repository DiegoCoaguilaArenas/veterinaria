import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePedidos } from '../../context/PedidosProvider';
import { cambiarEstadoPedido, listarPedidos, marcarPedidoLeido } from '../../services/pedidoService';
import { errorApi, pagina, pedido } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Pedidos from './Pedidos';

vi.mock('../../services/pedidoService');
vi.mock('../../context/PedidosProvider', () => ({ usePedidos: vi.fn() }));

const refrescar = vi.fn();
const P = (id, extras) => pedido(id, { codigo: `PED-${id.toUpperCase()}`, ...extras }, { personal: true });

const montar = (rol = 'ADMIN_CLINICA') => renderConProviders(<Pedidos />, { usuario: usuarioDePrueba(rol), ruta: '/panel/pedidos' });
const cabecera = (codigo) => screen.getByRole('button', { name: new RegExp(`^${codigo}`) });
const accion = (nombre, codigo) => screen.getByRole('button', { name: `${nombre} (${codigo})` });

beforeEach(() => {
  refrescar.mockReset().mockResolvedValue();
  vi.mocked(usePedidos).mockReturnValue({ pendientes: 1, noLeidas: 1, refrescar, cargando: false, error: null });
  vi.mocked(listarPedidos).mockReset().mockResolvedValue(pagina([P('AAA111')]));
  vi.mocked(marcarPedidoLeido).mockReset().mockResolvedValue({ id: 'AAA111', leido: true });
  vi.mocked(cambiarEstadoPedido).mockReset().mockResolvedValue({ id: 'AAA111' });
});

describe('Pedidos (panel): lista', () => {
  it('por defecto muestra los PENDIENTES', async () => {
    montar();
    expect(screen.getByText('Cargando pedidos…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    expect(within(lista).getByText('PED-AAA111')).toBeInTheDocument();
    expect(listarPedidos).toHaveBeenCalledWith({ limite: 10, pagina: 1, estado: 'PENDIENTE' }, expect.objectContaining({ signal: expect.anything() }));
    expect(screen.getByLabelText('Estado')).toHaveValue('PENDIENTE');
  });

  it('sin pendientes lo dice y ofrece ver todos los pedidos', async () => {
    vi.mocked(listarPedidos).mockResolvedValueOnce(pagina([])).mockResolvedValue(pagina([P('AAA111', { estado: 'ENTREGADO' })]));
    const { user } = montar();
    expect(await screen.findByText('No hay pedidos pendientes')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver todos los pedidos' }));
    await waitFor(() => expect(listarPedidos).toHaveBeenLastCalledWith({ limite: 10, pagina: 1 }, expect.anything()));
    expect(await screen.findByRole('list', { name: 'Pedidos de la tienda' })).toBeInTheDocument();
  });

  it('si falla muestra el error con reintento', async () => {
    vi.mocked(listarPedidos).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar los pedidos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Pedidos de la tienda' })).toBeInTheDocument();
  });

  it('cambiar el filtro de estado vuelve a consultar desde la página 1', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    await user.selectOptions(screen.getByLabelText('Estado'), 'CONFIRMADO');
    await waitFor(() => expect(listarPedidos).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, estado: 'CONFIRMADO' }, expect.anything()));
  });

  it('pagina los resultados', async () => {
    vi.mocked(listarPedidos).mockResolvedValue(pagina([P('AAA111')], { total: 25, paginas: 3 }));
    const { user } = montar();
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarPedidos).toHaveBeenLastCalledWith({ limite: 10, pagina: 2, estado: 'PENDIENTE' }, expect.anything()));
  });
});

describe('Pedidos (panel): marcar como leído', () => {
  it('al abrir un pedido nuevo lo marca como leído una sola vez y refresca la insignia', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    expect(screen.getByText('Nuevo')).toBeInTheDocument();

    await user.click(cabecera('PED-AAA111'));
    await waitFor(() => expect(marcarPedidoLeido).toHaveBeenCalledWith('AAA111'));
    await waitFor(() => expect(refrescar).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Nuevo')).not.toBeInTheDocument());

    await user.click(cabecera('PED-AAA111')); // cerrar
    await user.click(cabecera('PED-AAA111')); // abrir otra vez
    expect(marcarPedidoLeido).toHaveBeenCalledTimes(1);
  });

  it('un pedido ya leído no se vuelve a marcar', async () => {
    vi.mocked(listarPedidos).mockResolvedValue(pagina([P('AAA111', { leido: true })]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    await user.click(cabecera('PED-AAA111'));
    expect(marcarPedidoLeido).not.toHaveBeenCalled();
  });

  it('si marcarlo falla no rompe nada y se reintenta al volver a abrir', async () => {
    vi.mocked(marcarPedidoLeido).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    await user.click(cabecera('PED-AAA111'));
    await waitFor(() => expect(marcarPedidoLeido).toHaveBeenCalledTimes(1));
    expect(screen.getByText('Nuevo')).toBeInTheDocument();
    await user.click(cabecera('PED-AAA111'));
    await user.click(cabecera('PED-AAA111'));
    await waitFor(() => expect(marcarPedidoLeido).toHaveBeenCalledTimes(2));
  });
});

describe('Pedidos (panel): acciones del administrador', () => {
  async function abrir(user, codigo = 'PED-AAA111') {
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    await user.click(cabecera(codigo));
  }

  it('confirmar pide confirmación (descuenta stock) y luego cambia el estado, recarga y refresca el contador', async () => {
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Confirmar', 'PED-AAA111'));
    const dialogo = screen.getByRole('dialog', { name: 'Confirmar el pedido' });
    expect(within(dialogo).getByText(/Se descontará el stock/)).toBeInTheDocument();
    expect(within(dialogo).getByText('Rosa Cliente')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Confirmar pedido' }));

    await waitFor(() => expect(cambiarEstadoPedido).toHaveBeenCalledWith('AAA111', { estado: 'CONFIRMADO' }));
    await waitFor(() => expect(listarPedidos).toHaveBeenCalledTimes(2));
    expect(refrescar).toHaveBeenCalled();
  });

  it('«Volver» en la confirmación no cambia nada', async () => {
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Confirmar', 'PED-AAA111'));
    await user.click(within(screen.getByRole('dialog', { name: 'Confirmar el pedido' })).getByRole('button', { name: 'Volver' }));
    expect(cambiarEstadoPedido).not.toHaveBeenCalled();
  });

  it('rechazar pide un motivo (mínimo 5 caracteres) y lo envía como motivoRechazo', async () => {
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Rechazar', 'PED-AAA111'));
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar el pedido' });

    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'abc');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar pedido' }));
    expect(within(dialogo).getByText(/al menos 5 caracteres/)).toBeInTheDocument();
    expect(cambiarEstadoPedido).not.toHaveBeenCalled();

    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'defg');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar pedido' }));
    await waitFor(() => expect(cambiarEstadoPedido).toHaveBeenCalledWith('AAA111', { estado: 'RECHAZADO', motivoRechazo: 'abcdefg' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rechazar el pedido' })).not.toBeInTheDocument());
    expect(listarPedidos).toHaveBeenCalledTimes(2);
  });

  it('cancelar un pedido confirmado pide motivo y lo envía como motivoCancelacion (devuelve el stock)', async () => {
    vi.mocked(listarPedidos).mockResolvedValue(pagina([P('AAA111', { estado: 'CONFIRMADO', leido: true })]));
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Cancelar', 'PED-AAA111'));
    const dialogo = screen.getByRole('dialog', { name: 'Cancelar el pedido' });
    expect(within(dialogo).getByText(/Se devolverá el stock/)).toBeInTheDocument();
    await user.type(within(dialogo).getByLabelText(/Motivo de la cancelación/), 'Producto dañado');
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar pedido' }));
    await waitFor(() => expect(cambiarEstadoPedido).toHaveBeenCalledWith('AAA111', { estado: 'CANCELADO', motivoCancelacion: 'Producto dañado' }));
  });

  it('marcar listo y marcar entregado se aplican directo, sin diálogo', async () => {
    vi.mocked(listarPedidos).mockResolvedValue(pagina([P('AAA111', { estado: 'CONFIRMADO', leido: true })]));
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Marcar listo', 'PED-AAA111'));
    await waitFor(() => expect(cambiarEstadoPedido).toHaveBeenCalledWith('AAA111', { estado: 'LISTO' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('si el pedido ya cambió (CONFLICTO_ESTADO) avisa, recarga y cierra el diálogo del motivo', async () => {
    vi.mocked(cambiarEstadoPedido).mockRejectedValue(errorApi(409, 'CONFLICTO_ESTADO', 'Cambió'));
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Rechazar', 'PED-AAA111'));
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar el pedido' });
    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'Sin existencias');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar pedido' }));

    expect(await screen.findByText(/El pedido cambió mientras lo modificabas/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Rechazar el pedido' })).not.toBeInTheDocument());
    expect(listarPedidos).toHaveBeenCalledTimes(2);
    expect(refrescar).toHaveBeenCalled();
  });

  it('si no hay stock al confirmar (STOCK_INSUFICIENTE) lo detalla', async () => {
    vi.mocked(cambiarEstadoPedido).mockRejectedValue(
      errorApi(409, 'STOCK_INSUFICIENTE', 'Sin stock', [{ productoId: 'p1', nombre: 'Collar', solicitado: 2, disponible: 0 }]),
    );
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Confirmar', 'PED-AAA111'));
    await user.click(within(screen.getByRole('dialog', { name: 'Confirmar el pedido' })).getByRole('button', { name: 'Confirmar pedido' }));
    expect(await screen.findByText(/«Collar» \(pides 2, hay 0\)/)).toBeInTheDocument();
  });

  it('un error de validación del motivo sale bajo el campo y el diálogo sigue abierto', async () => {
    vi.mocked(cambiarEstadoPedido).mockRejectedValue(errorApi(400, 'VALIDATION_ERROR', 'Motivo inválido'));
    const { user } = montar();
    await abrir(user);
    await user.click(accion('Rechazar', 'PED-AAA111'));
    const dialogo = screen.getByRole('dialog', { name: 'Rechazar el pedido' });
    await user.type(within(dialogo).getByLabelText(/Motivo del rechazo/), 'Sin existencias');
    await user.click(within(dialogo).getByRole('button', { name: 'Rechazar pedido' }));
    expect(await within(dialogo).findByText('Motivo inválido')).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Rechazar el pedido' })).toBeInTheDocument();
  });
});

describe('Pedidos (panel): veterinario', () => {
  it('solo consulta: aviso de solo lectura, sin botones de acción ni marcar como leído', async () => {
    const { user } = montar('VETERINARIO');
    expect(screen.getByText(/solo lectura/)).toBeInTheDocument();
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    await user.click(cabecera('PED-AAA111'));
    expect(screen.queryByRole('button', { name: /\(PED-AAA111\)$/ })).not.toBeInTheDocument();
    expect(marcarPedidoLeido).not.toHaveBeenCalled();
  });
});

describe('Pedidos (panel): vencidos (mejora C2)', () => {
  const vencido = () => P('AAA111', { vencido: true, leido: true });

  it('avisa cuántos pedidos llevan más de 7 días sin respuesta (solo el administrador)', async () => {
    vi.mocked(usePedidos).mockReturnValue({ pendientes: 3, noLeidas: 0, vencidos: 2, refrescar, cargando: false, error: null });
    montar();
    expect(await screen.findByText('Pedidos sin respuesta')).toBeInTheDocument();
    expect(screen.getByText(/2 pedidos llevan más de 7 días pendientes/)).toBeInTheDocument();
  });

  it('con uno solo usa el singular y sin vencidos no hay aviso; el veterinario no lo ve', async () => {
    vi.mocked(usePedidos).mockReturnValue({ pendientes: 1, noLeidas: 0, vencidos: 1, refrescar, cargando: false, error: null });
    const { unmount } = montar();
    expect(await screen.findByText(/1 pedido lleva más de 7 días pendiente\./)).toBeInTheDocument();
    unmount();

    vi.mocked(usePedidos).mockReturnValue({ pendientes: 1, noLeidas: 0, vencidos: 0, refrescar, cargando: false, error: null });
    const { unmount: otra } = montar();
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    expect(screen.queryByText('Pedidos sin respuesta')).not.toBeInTheDocument();
    otra();

    vi.mocked(usePedidos).mockReturnValue({ pendientes: 1, noLeidas: 0, vencidos: 4, refrescar, cargando: false, error: null });
    montar('VETERINARIO');
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    expect(screen.queryByText('Pedidos sin respuesta')).not.toBeInTheDocument();
  });

  it('«Cerrar sin respuesta» pide confirmación y rechaza con el motivo automático (sin pedir escribirlo)', async () => {
    vi.mocked(listarPedidos).mockResolvedValue(pagina([vencido()]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    expect(screen.getByText('Vencido')).toBeInTheDocument();
    await user.click(cabecera('PED-AAA111'));
    await user.click(accion('Cerrar sin respuesta', 'PED-AAA111'));
    const dialogo = screen.getByRole('alertdialog', { name: 'Cerrar el pedido sin respuesta' });
    expect(within(dialogo).getByText(/Sin respuesta de la clínica/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Motivo del rechazo/)).not.toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Cerrar pedido' }));

    await waitFor(() =>
      expect(cambiarEstadoPedido).toHaveBeenCalledWith('AAA111', { estado: 'RECHAZADO', motivoRechazo: 'Sin respuesta de la clínica' }),
    );
    await waitFor(() => expect(listarPedidos).toHaveBeenCalledTimes(2));
    expect(refrescar).toHaveBeenCalled();
  });

  it('«Volver» en la confirmación no cierra nada', async () => {
    vi.mocked(listarPedidos).mockResolvedValue(pagina([vencido()]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Pedidos de la tienda' });
    await user.click(cabecera('PED-AAA111'));
    await user.click(accion('Cerrar sin respuesta', 'PED-AAA111'));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(cambiarEstadoPedido).not.toHaveBeenCalled();
  });
});
