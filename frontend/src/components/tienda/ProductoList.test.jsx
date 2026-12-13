import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actualizarProducto,
  crearProducto,
  eliminarImagenProducto,
  eliminarProducto,
  listarProductos,
  subirImagenProducto,
} from '../../services/productoService';
import { errorApi, pagina, producto } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import ProductoList from './ProductoList';

vi.mock('../../services/productoService');

const montar = (puedeEditar = true) =>
  renderConProviders(<ProductoList puedeEditar={puedeEditar} />, { usuario: usuarioDePrueba(puedeEditar ? 'ADMIN_CLINICA' : 'VETERINARIO') });


beforeEach(() => {
  window.URL.createObjectURL = vi.fn(() => 'blob:vista-previa');
  window.URL.revokeObjectURL = vi.fn();
  vi.mocked(listarProductos).mockReset().mockResolvedValue(pagina([producto('a', { nombre: 'Collar', precio: 19.9, stock: 12 }), producto('b', { nombre: 'Snack', stock: 3, stockBajo: true })]));
  // El servidor devuelve el producto con lo enviado (así el formulario no ve diferencias que no existen).
  vi.mocked(crearProducto).mockReset().mockImplementation(async (payload) => ({ ...producto('nuevo'), ...payload }));
  vi.mocked(actualizarProducto).mockReset().mockImplementation(async (id, cambios) => ({ id, ...cambios }));
  vi.mocked(eliminarProducto).mockReset().mockResolvedValue(undefined);
  vi.mocked(subirImagenProducto).mockReset().mockResolvedValue(producto('nuevo', { imagenUrl: '/public/clinicas/c/productos/nuevo/imagen?v=1' }));
  vi.mocked(eliminarImagenProducto).mockReset().mockResolvedValue(producto('a', { imagenUrl: null }));
});

describe('ProductoList: lista y filtros', () => {
  it('muestra carga y luego los productos con categoría, precio, stock y avisos', async () => {
    montar();
    expect(screen.getByText('Cargando productos…')).toBeInTheDocument();
    const lista = await screen.findByRole('list', { name: 'Productos de la tienda' });
    expect(within(lista).getByText('Collar')).toBeInTheDocument();
    expect(within(lista).getByText('Poco stock')).toBeInTheDocument();
    expect(within(lista).getByText('12 unidades')).toBeInTheDocument();
    expect(listarProductos).toHaveBeenCalledWith({ limite: 10, pagina: 1 }, expect.objectContaining({ signal: expect.anything() }));
  });

  it('marca Agotado (stock 0) y Oculto (inactivo)', async () => {
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('a', { nombre: 'Collar', stock: 0, activo: false })]));
    montar();
    await screen.findByText('Collar');
    expect(screen.getByText('Agotado')).toBeInTheDocument();
    expect(screen.getByText('Oculto')).toBeInTheDocument();
  });

  it('sin productos el administrador ve «Crear primer producto»; el veterinario no', async () => {
    vi.mocked(listarProductos).mockResolvedValue(pagina([]));
    const { unmount } = montar(true);
    expect(await screen.findByText('Aún no tienes productos')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Crear primer producto' })).toBeInTheDocument();
    unmount();

    montar(false);
    expect(await screen.findByText('La clínica todavía no cargó productos.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Crear primer producto' })).not.toBeInTheDocument();
  });

  it('si falla muestra el error con reintento', async () => {
    vi.mocked(listarProductos).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Falla'));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar los productos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /reintentar/i }));
    expect(await screen.findByRole('list', { name: 'Productos de la tienda' })).toBeInTheDocument();
  });

  it('busca con retardo, filtra por categoría y por estado', async () => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos de la tienda' });

    await user.type(screen.getByRole('searchbox', { name: 'Buscar' }), 'collar');
    await waitFor(() => expect(listarProductos).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, q: 'collar' }, expect.anything()));

    await user.selectOptions(screen.getByLabelText('Categoría'), 'HIGIENE');
    await waitFor(() => expect(listarProductos).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, q: 'collar', categoria: 'HIGIENE' }, expect.anything()));

    await user.selectOptions(screen.getByLabelText('Mostrar'), 'bajoStock');
    await waitFor(() =>
      expect(listarProductos).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, q: 'collar', categoria: 'HIGIENE', bajoStock: true }, expect.anything()),
    );
  });

  it.each([
    ['activos', { activo: true }],
    ['inactivos', { activo: false }],
  ])('el filtro «%s» manda activo al servidor', async (valor, esperado) => {
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos de la tienda' });
    await user.selectOptions(screen.getByLabelText('Mostrar'), valor);
    await waitFor(() => expect(listarProductos).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, ...esperado }, expect.anything()));
  });

  it('con filtros y sin resultados ofrece quitarlos', async () => {
    vi.mocked(listarProductos).mockResolvedValueOnce(pagina([producto('a')])).mockResolvedValue(pagina([]));
    const { user } = montar();
    await screen.findByRole('list', { name: 'Productos de la tienda' });
    await user.selectOptions(screen.getByLabelText('Categoría'), 'HIGIENE');
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument();
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('a')]));
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    expect(await screen.findByRole('list', { name: 'Productos de la tienda' })).toBeInTheDocument();
    expect(screen.getByLabelText('Categoría')).toHaveValue('');
  });

  it('pagina los resultados', async () => {
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('a')], { total: 25, paginas: 3 }));
    const { user } = montar();
    expect(await screen.findByText('Página 1 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarProductos).toHaveBeenLastCalledWith({ limite: 10, pagina: 2 }, expect.anything()));
  });
});

describe('ProductoList: solo lectura (veterinario)', () => {
  it('no ofrece crear, editar, eliminar ni el interruptor; muestra Visible/Oculto', async () => {
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('a', { nombre: 'Collar' }), producto('b', { nombre: 'Snack', activo: false })]));
    montar(false);
    await screen.findByText('Collar');
    expect(screen.queryByRole('button', { name: 'Nuevo producto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Editar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Eliminar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByText('Visible')).toBeInTheDocument();
    expect(screen.getAllByText('Oculto').length).toBeGreaterThan(0);
  });
});

describe('ProductoList: visibilidad y eliminación', () => {
  it('el interruptor oculta el producto con PATCH { activo }', async () => {
    const { user } = montar();
    await screen.findByText('Collar');
    await user.click(screen.getByRole('switch', { name: 'Producto Collar visible en la tienda' }));
    await waitFor(() => expect(actualizarProducto).toHaveBeenCalledWith('a', { activo: false }));
    expect(await screen.findByText(/«Collar» quedó oculto de la tienda/)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Producto Collar visible en la tienda' })).toHaveAttribute('aria-checked', 'false');
  });

  it('si el PATCH falla avisa con el mensaje del servidor', async () => {
    vi.mocked(actualizarProducto).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'No se pudo cambiar'));
    const { user } = montar();
    await screen.findByText('Collar');
    await user.click(screen.getByRole('switch', { name: 'Producto Collar visible en la tienda' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo cambiar');
  });

  it('eliminar pide confirmación y, si se acepta, elimina y recarga', async () => {
    const { user } = montar();
    await screen.findByText('Collar');
    await user.click(screen.getByRole('button', { name: 'Eliminar Collar' }));
    const dialogo = screen.getByRole('alertdialog', { name: 'Eliminar el producto' });
    expect(within(dialogo).getByText('Collar')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Eliminar producto' }));
    await waitFor(() => expect(eliminarProducto).toHaveBeenCalledWith('a'));
    expect(await screen.findByText('Producto «Collar» eliminado.')).toBeInTheDocument();
    await waitFor(() => expect(listarProductos).toHaveBeenCalledTimes(2));
  });

  it('«Volver» no elimina', async () => {
    const { user } = montar();
    await screen.findByText('Collar');
    await user.click(screen.getByRole('button', { name: 'Eliminar Collar' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(eliminarProducto).not.toHaveBeenCalled();
  });

  it('un producto con pedidos no se elimina: se sugiere ocultarlo', async () => {
    vi.mocked(eliminarProducto).mockRejectedValue(errorApi(409, 'PRODUCTO_CON_PEDIDOS', 'Tiene pedidos'));
    const { user } = montar();
    await screen.findByText('Collar');
    await user.click(screen.getByRole('button', { name: 'Eliminar Collar' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar producto' }));
    expect(await screen.findByText(/tiene pedidos y no se puede eliminar. Ocúltalo/)).toBeInTheDocument();
  });

  it('eliminar el último de una página que no es la primera retrocede una página', async () => {
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('a', { nombre: 'Collar' })], { total: 11, paginas: 2, pagina: 1 }));
    const { user } = montar();
    await user.click(await screen.findByRole('button', { name: 'Siguiente' }));
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('z', { nombre: 'Único' })], { total: 11, paginas: 2, pagina: 2 }));
    await screen.findByText('Único');
    await user.click(screen.getByRole('button', { name: 'Eliminar Único' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Eliminar producto' }));
    await waitFor(() => expect(listarProductos).toHaveBeenLastCalledWith({ limite: 10, pagina: 1 }, expect.anything()));
  });
});

describe('ProductoList: enlaces al formulario', () => {
  it('«Nuevo producto» y «Editar» son enlaces a las páginas del formulario', async () => {
    montar();
    await screen.findByText('Collar');
    expect(screen.getByRole('link', { name: 'Nuevo producto' })).toHaveAttribute('href', '/panel/productos/nuevo');
    expect(screen.getByRole('link', { name: 'Editar Collar' })).toHaveAttribute('href', '/panel/productos/a/editar');
  });

  it('el veterinario no ve «Nuevo producto» ni «Editar»', async () => {
    montar(false);
    await screen.findByText('Collar');
    expect(screen.queryByRole('link', { name: 'Nuevo producto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Editar Collar' })).not.toBeInTheDocument();
  });
});
