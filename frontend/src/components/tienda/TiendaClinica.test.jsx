import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CarritoProvider } from '../../context/CarritoProvider';
import { useTenant } from '../../context/TenantProvider';
import { listarProductosPublicos } from '../../services/productoService';
import { errorApi, pagina, productoPublico } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import TiendaClinica from './TiendaClinica';

vi.mock('../../services/productoService');
vi.mock('../../services/pedidoService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

const CLINICA = { id: 'clinica-1', nombre: 'Patitas Felices', slug: 'patitas-felices' };

function montar({ usuario = usuarioDePrueba('CLIENTE'), variante } = {}) {
  return renderConProviders(
    <CarritoProvider clinicaId={CLINICA.id}>
      <TiendaClinica variante={variante} />
    </CarritoProvider>,
    { usuario, ruta: '/c/patitas-felices/tienda' },
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.mocked(useTenant).mockReturnValue({ clinica: CLINICA, loading: false, error: null });
  vi.mocked(listarProductosPublicos).mockReset().mockResolvedValue(pagina([productoPublico('a'), productoPublico('b', { precio: 4.5 })]));
});

describe('TiendaClinica: catálogo', () => {
  it('muestra un estado de carga y luego los productos de la clínica', async () => {
    montar();
    expect(screen.getByText('Cargando productos…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Productos' });
    expect(within(lista).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Producto a', 'Producto b']);
    expect(screen.getByRole('heading', { level: 2, name: 'Tienda de Patitas Felices' })).toBeInTheDocument();
    expect(listarProductosPublicos).toHaveBeenCalledWith('clinica-1', { limite: 12, pagina: 1 }, expect.objectContaining({ signal: expect.anything() }));
  });

  it('sin productos muestra el estado vacío de una tienda sin publicar', async () => {
    vi.mocked(listarProductosPublicos).mockResolvedValue(pagina([]));
    montar();
    expect(await screen.findByText('Aún no hay productos')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).not.toBeInTheDocument();
  });

  it('si falla muestra el error con reintento', async () => {
    vi.mocked(listarProductosPublicos).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla del servidor'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar la tienda')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Productos' })).toBeInTheDocument();
  });

  it('buscar consulta con retardo y manda q al servidor', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos' });
    await user.type(screen.getByRole('searchbox', { name: 'Buscar productos' }), 'collar');
    await waitFor(() =>
      expect(listarProductosPublicos).toHaveBeenLastCalledWith('clinica-1', { limite: 12, pagina: 1, q: 'collar' }, expect.anything()),
    );
  });

  it('sin coincidencias ofrece quitar los filtros', async () => {
    vi.mocked(listarProductosPublicos).mockResolvedValueOnce(pagina([productoPublico('a')])).mockResolvedValue(pagina([]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos' });
    await user.click(screen.getByRole('button', { name: 'Higiene' }));
    expect(await screen.findByText('No encontramos productos')).toBeInTheDocument();
    expect(listarProductosPublicos).toHaveBeenLastCalledWith('clinica-1', { limite: 12, pagina: 1, categoria: 'HIGIENE' }, expect.anything());

    vi.mocked(listarProductosPublicos).mockResolvedValue(pagina([productoPublico('a')]));
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByRole('list', { name: 'Productos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('los chips de categoría marcan el elegido con aria-pressed', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos' });
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Alimento' }));
    expect(screen.getByRole('button', { name: 'Alimento' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Todos' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('pagina el catálogo', async () => {
    vi.mocked(listarProductosPublicos).mockResolvedValue(pagina([productoPublico('a')], { total: 30, paginas: 3, limite: 12 }));
    const { user } = montar();
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    vi.mocked(listarProductosPublicos).mockResolvedValue(pagina([productoPublico('z')], { total: 30, paginas: 3, pagina: 2, limite: 12 }));
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarProductosPublicos).toHaveBeenLastCalledWith('clinica-1', { limite: 12, pagina: 2 }, expect.anything()));
    expect(await screen.findByText('Página 2 de 3')).toBeInTheDocument();
  });

  it.each(['CLASICA', 'EDITORIAL', 'MOSAICO'])('se pinta con la plantilla %s', async (variante) => {
    montar({ variante });
    expect(await screen.findByRole('list', { name: 'Productos' })).toBeInTheDocument();
  });
});

describe('TiendaClinica: carrito', () => {
  it('agregar un producto muestra la barra «Ver pedido» con unidades y total, y lo anuncia', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos' });
    expect(screen.queryByRole('button', { name: 'Ver pedido' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Agregar Producto a al pedido' }));
    await user.click(screen.getByRole('button', { name: /Agregar Producto a al pedido|En tu pedido/ }));
    await user.click(screen.getByRole('button', { name: 'Agregar Producto b al pedido' }));

    expect(screen.getByText('3 productos')).toBeInTheDocument();
    expect(screen.getByText(/24[,.]50/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver pedido' })).toBeInTheDocument();
    expect(screen.getAllByRole('status').some((e) => /se agregó a tu pedido/.test(e.textContent))).toBe(true);
    expect(screen.getByText('En tu pedido: 2')).toBeInTheDocument();
  });

  it('al llegar al stock avisa que ya tiene el máximo', async () => {
    vi.mocked(listarProductosPublicos).mockResolvedValue(pagina([productoPublico('a', { stock: 1 })]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos' });
    await user.click(screen.getByRole('button', { name: 'Agregar Producto a al pedido' }));
    expect(screen.getByRole('button', { name: /ya agregaste el máximo/ })).toBeDisabled();
  });

  it('«Ver pedido» abre el panel del pedido', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos' });
    await user.click(screen.getByRole('button', { name: 'Agregar Producto a al pedido' }));
    await user.click(screen.getByRole('button', { name: 'Ver pedido' }));
    expect(await screen.findByRole('dialog', { name: 'Tu pedido' })).toBeInTheDocument();
  });

  it('al cargar el catálogo corrige el carrito guardado (stock y precio) y avisa', async () => {
    window.sessionStorage.setItem(
      'vetsaas_carrito_clinica-1',
      JSON.stringify([{ productoId: 'a', nombre: 'Producto a', precio: 99, stock: 10, cantidad: 6, imagenUrl: null }]),
    );
    vi.mocked(listarProductosPublicos).mockResolvedValue(pagina([productoPublico('a', { precio: 10, stock: 2 })]));
    const { user } = montar();
    const alerta = await screen.findByText('Actualizamos tu pedido');
    expect(alerta).toBeInTheDocument();
    expect(screen.getByText(/solo quedan 2/)).toBeInTheDocument();
    expect(screen.getByText(/precio de «Producto a» cambió/)).toBeInTheDocument();
    expect(screen.getByText('En tu pedido: 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Entendido' }));
    expect(screen.queryByText('Actualizamos tu pedido')).not.toBeInTheDocument();
  });
});
