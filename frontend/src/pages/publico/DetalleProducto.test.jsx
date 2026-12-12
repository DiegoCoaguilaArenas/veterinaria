import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarProductosGenerales, obtenerProductoPublico } from '../../services/productoService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import DetalleProducto from './DetalleProducto';

vi.mock('../../services/productoService');

const CLINICA = { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices' };
const PRODUCTO = {
  id: 'p1', nombre: 'Collar antipulgas', descripcion: 'Protección por 6 meses.', precio: 38, stock: 4,
  categoria: 'ACCESORIO', categoriaNombre: 'Accesorios', imagenUrl: null, clinica: CLINICA,
};
const OTRO = { ...PRODUCTO, id: 'p2', nombre: 'Peine de metal', precio: 12.5, stock: 20 };

function montar(ruta = '/tienda/p1', opciones = {}) {
  return renderConProviders(
    <Routes>
      <Route path="/tienda/:id" element={<DetalleProducto />} />
    </Routes>,
    { ruta, usuario: usuarioDePrueba('CLIENTE'), ...opciones },
  );
}

beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(obtenerProductoPublico).mockResolvedValue(PRODUCTO);
  vi.mocked(listarProductosGenerales).mockResolvedValue({ data: [PRODUCTO, OTRO], meta: { total: 2, pagina: 1, limite: 4, paginas: 1 } });
});

describe('DetalleProducto', () => {
  it('muestra el producto, su clínica y otros productos (sin repetir el actual)', async () => {
    montar();
    expect(await screen.findByRole('heading', { level: 1, name: 'Collar antipulgas' })).toBeInTheDocument();
    expect(screen.getByText('Protección por 6 meses.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Visitar la veterinaria' })).toHaveAttribute('href', '/c/patitas-felices');
    expect(screen.getByRole('link', { name: 'Ver su tienda' })).toHaveAttribute('href', '/c/patitas-felices/tienda');
    expect(await screen.findByRole('heading', { name: 'También podría interesarte' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver el detalle de Peine de metal' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver el detalle de Collar antipulgas' })).not.toBeInTheDocument();
  });

  it('«Agregar al pedido» arma el pedido de la clínica y aparece «Ver pedido»', async () => {
    const { user } = montar();
    await user.click(await screen.findByRole('button', { name: 'Agregar al pedido' }));
    expect(await screen.findByRole('button', { name: 'Ver pedido (1)' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Se agregó a tu pedido.');
    expect(JSON.parse(sessionStorage.getItem('vetsaas_carrito_c1'))[0]).toMatchObject({ productoId: 'p1', cantidad: 1 });
  });

  it('un producto agotado no se puede agregar', async () => {
    vi.mocked(obtenerProductoPublico).mockResolvedValue({ ...PRODUCTO, stock: 0 });
    montar();
    expect(await screen.findByRole('button', { name: 'Agotado' })).toBeDisabled();
  });

  it('un producto que no existe (404) lo explica y lleva a la tienda', async () => {
    vi.mocked(obtenerProductoPublico).mockRejectedValue({ response: { status: 404, data: { message: 'No existe', error: { code: 'PRODUCTO_NO_ENCONTRADO' } } } });
    montar('/tienda/zzz');
    expect(await screen.findByText('Producto no encontrado')).toBeInTheDocument();
  });
});
