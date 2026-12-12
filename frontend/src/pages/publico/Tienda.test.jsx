import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarProductosGenerales } from '../../services/productoService';
import { renderConProviders } from '../../test/utils';
import Tienda from './Tienda';

vi.mock('../../services/productoService');

const producto = (id, extras = {}) => ({
  id, nombre: `Producto ${id}`, descripcion: null, precio: 12.5, stock: 8, categoria: 'ACCESORIO', categoriaNombre: 'Accesorios',
  imagenUrl: null, clinica: { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices' }, ...extras,
});
const pagina = (data) => ({ data, meta: { total: data.length, pagina: 1, limite: 12, paginas: 1 } });

beforeEach(() => {
  vi.mocked(listarProductosGenerales).mockResolvedValue(pagina([producto('1'), producto('2')]));
});

describe('Tienda general', () => {
  it('lista los productos de todas las clínicas con su clínica y un enlace al detalle', async () => {
    renderConProviders(<Tienda />);
    expect(screen.getByRole('heading', { level: 1, name: 'Tienda de productos' })).toBeInTheDocument();
    expect(await screen.findByText('Producto 1')).toBeInTheDocument();
    expect(screen.getAllByText('Ofrecido por Patitas Felices')).toHaveLength(2);
    expect(screen.getByRole('link', { name: 'Ver el detalle de Producto 1' })).toHaveAttribute('href', '/tienda/1');
    expect(screen.getByText('2 productos')).toBeInTheDocument();
  });

  it('filtra por categoría y busca con retardo', async () => {
    const { user } = renderConProviders(<Tienda />);
    await screen.findByText('Producto 1');

    await user.click(screen.getByRole('button', { name: 'Higiene' }));
    await waitFor(() => expect(vi.mocked(listarProductosGenerales).mock.calls.at(-1)[0]).toEqual({ limite: 12, pagina: 1, categoria: 'HIGIENE' }));

    await user.type(screen.getByRole('searchbox', { name: 'Buscar productos' }), 'collar');
    await waitFor(() => expect(vi.mocked(listarProductosGenerales).mock.calls.at(-1)[0]).toEqual({ limite: 12, pagina: 1, q: 'collar', categoria: 'HIGIENE' }));
  });

  it('sin resultados filtrando ofrece quitar los filtros; sin productos, el vacío', async () => {
    vi.mocked(listarProductosGenerales).mockResolvedValue(pagina([]));
    const { user } = renderConProviders(<Tienda />);
    expect(await screen.findByText('Aún no hay productos')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Alimento' }));
    expect(await screen.findByText('No encontramos productos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByText('Aún no hay productos')).toBeInTheDocument();
  });
});
