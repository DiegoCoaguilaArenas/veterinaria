import { fireEvent, screen, waitFor, within } from '@testing-library/react';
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

const formulario = () => screen.getByRole('dialog', { name: /producto$/i });
const archivo = (nombre = 'foto.png', tipo = 'image/png', bytes = 100) => new File([new Uint8Array(bytes)], nombre, { type: tipo });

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
    expect(screen.getByRole('button', { name: 'Crear primer producto' })).toBeInTheDocument();
    unmount();

    montar(false);
    expect(await screen.findByText('La clínica todavía no cargó productos.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Crear primer producto' })).not.toBeInTheDocument();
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

describe('ProductoForm: crear', () => {
  async function abrirNuevo(user) {
    await screen.findByText('Collar');
    await user.click(screen.getByRole('button', { name: 'Nuevo producto' }));
    return formulario();
  }
  const llenar = async (user, dialogo, { nombre = 'Cama', precio = '45.5', stock = '4' } = {}) => {
    await user.type(within(dialogo).getByLabelText(/^Nombre/), nombre);
    await user.type(within(dialogo).getByLabelText(/^Precio/), precio);
    await user.clear(within(dialogo).getByLabelText(/^Stock/));
    await user.type(within(dialogo).getByLabelText(/^Stock/), stock);
  };

  it('valida los campos antes de enviar', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await user.type(within(dialogo).getByLabelText(/^Nombre/), 'a');
    await user.clear(within(dialogo).getByLabelText(/^Stock/));
    await user.click(within(dialogo).getByRole('button', { name: 'Crear producto' }));
    expect(within(dialogo).getByText('El nombre debe tener al menos 2 caracteres.')).toBeInTheDocument();
    expect(within(dialogo).getByText('Indica el precio.')).toBeInTheDocument();
    expect(within(dialogo).getByText('Indica el stock como un número entero.')).toBeInTheDocument();
    expect(crearProducto).not.toHaveBeenCalled();
  });

  it('rechaza un precio con más de 2 decimales y un stock decimal', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await llenar(user, dialogo, { nombre: 'Cama', precio: '10.999', stock: '2.5' });
    await user.click(within(dialogo).getByRole('button', { name: 'Crear producto' }));
    expect(within(dialogo).getByText('Usa como máximo 2 decimales.')).toBeInTheDocument();
    expect(within(dialogo).getByText('Indica el stock como un número entero.')).toBeInTheDocument();
  });

  it('crea el producto con el payload completo (sin clinicaId) y refresca la lista', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await llenar(user, dialogo);
    await user.selectOptions(within(dialogo).getByLabelText(/^Categoría/), 'HIGIENE');
    await user.click(within(dialogo).getByRole('button', { name: 'Crear producto' }));

    await waitFor(() => expect(crearProducto).toHaveBeenCalledTimes(1));
    expect(crearProducto).toHaveBeenCalledWith({ nombre: 'Cama', precio: 45.5, stock: 4, categoria: 'HIGIENE', activo: true });
    expect(subirImagenProducto).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(listarProductos).toHaveBeenCalledTimes(2);
  });

  it('un nombre repetido (409 PRODUCTO_DUPLICADO) sale bajo el campo', async () => {
    vi.mocked(crearProducto).mockRejectedValue(errorApi(409, 'PRODUCTO_DUPLICADO', 'Duplicado'));
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await llenar(user, dialogo);
    await user.click(within(dialogo).getByRole('button', { name: 'Crear producto' }));
    expect(await within(dialogo).findByText('Ya existe un producto con ese nombre.')).toBeInTheDocument();
  });

  it('un error genérico del servidor se muestra como alerta del formulario', async () => {
    vi.mocked(crearProducto).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Se cayó el servidor'));
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await llenar(user, dialogo);
    await user.click(within(dialogo).getByRole('button', { name: 'Crear producto' }));
    expect(await within(dialogo).findByText('Se cayó el servidor')).toBeInTheDocument();
  });

  it('con imagen: crea y luego la sube', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await llenar(user, dialogo);
    const foto = archivo();
    fireEvent.change(within(dialogo).getByLabelText('Elegir imagen'), { target: { files: [foto] } });
    expect(await within(dialogo).findByAltText('Vista previa de la imagen elegida')).toBeInTheDocument();
    expect(within(dialogo).getByText(/se sube al guardar/)).toBeInTheDocument();

    await user.click(within(dialogo).getByRole('button', { name: 'Crear producto' }));
    await waitFor(() => expect(subirImagenProducto).toHaveBeenCalledWith('nuevo', foto));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('si el producto se crea pero la imagen falla, no se pierde: avisa, sigue abierto y reintentar NO crea un duplicado', async () => {
    vi.mocked(subirImagenProducto).mockRejectedValueOnce(errorApi(415, 'TIPO_ARCHIVO_NO_PERMITIDO', 'Tipo'));
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await llenar(user, dialogo);
    fireEvent.change(within(dialogo).getByLabelText('Elegir imagen'), { target: { files: [archivo()] } });
    await user.click(within(dialogo).getByRole('button', { name: 'Crear producto' }));

    expect(await within(dialogo).findByText(/El producto se guardó, pero la imagen no/)).toBeInTheDocument();
    expect(within(dialogo).getByRole('button', { name: 'Guardar cambios' })).toBeInTheDocument(); // ya es edición
    expect(screen.getByRole('dialog', { name: 'Editar producto' })).toBeInTheDocument();
    await waitFor(() => expect(listarProductos).toHaveBeenCalledTimes(2)); // la lista de fondo se refrescó

    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(subirImagenProducto).toHaveBeenCalledTimes(2));
    expect(crearProducto).toHaveBeenCalledTimes(1);
    expect(actualizarProducto).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('un archivo con formato no admitido se rechaza en el navegador y no se elige', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    fireEvent.change(within(dialogo).getByLabelText('Elegir imagen'), { target: { files: [archivo('dibujo.svg', 'image/svg+xml')] } });
    expect(await within(dialogo).findByText(/Formato no admitido/)).toBeInTheDocument();
    expect(within(dialogo).queryByAltText('Vista previa de la imagen elegida')).not.toBeInTheDocument();
  });

  it('una imagen de más de 1 MB se rechaza en el navegador', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    fireEvent.change(within(dialogo).getByLabelText('Elegir imagen'), { target: { files: [archivo('grande.png', 'image/png', 1024 * 1024 + 1)] } });
    expect(await within(dialogo).findByText(/el máximo es 1 MB/)).toBeInTheDocument();
  });

  it('«Descartar» quita la imagen elegida', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    fireEvent.change(within(dialogo).getByLabelText('Elegir imagen'), { target: { files: [archivo()] } });
    await within(dialogo).findByAltText('Vista previa de la imagen elegida');
    await user.click(within(dialogo).getByRole('button', { name: 'Descartar' }));
    expect(within(dialogo).queryByAltText('Vista previa de la imagen elegida')).not.toBeInTheDocument();
    expect(window.URL.revokeObjectURL).toHaveBeenCalled();
  });

  it('«Cancelar» cierra sin crear nada', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(crearProducto).not.toHaveBeenCalled();
  });
});

describe('ProductoForm: editar', () => {
  async function abrirEdicion(user, nombre = 'Collar') {
    await screen.findByText(nombre);
    await user.click(screen.getByRole('button', { name: `Editar ${nombre}` }));
    return screen.getByRole('dialog', { name: 'Editar producto' });
  }

  it('precarga los valores y envía solo lo que cambió (PATCH parcial)', async () => {
    const { user } = montar();
    const dialogo = await abrirEdicion(user);
    expect(within(dialogo).getByLabelText(/^Nombre/)).toHaveValue('Collar');
    expect(within(dialogo).getByLabelText(/^Precio/)).toHaveValue(19.9);
    expect(within(dialogo).getByLabelText(/^Stock/)).toHaveValue(12);

    await user.clear(within(dialogo).getByLabelText(/^Stock/));
    await user.type(within(dialogo).getByLabelText(/^Stock/), '30');
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(actualizarProducto).toHaveBeenCalledWith('a', { stock: 30 }));
    expect(crearProducto).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('vaciar la descripción manda descripcion: null; sin cambios no se llama al servidor', async () => {
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('a', { nombre: 'Collar', descripcion: 'Para perros' })]));
    const { user } = montar();
    let dialogo = await abrirEdicion(user);
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' })); // sin cambios
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(actualizarProducto).not.toHaveBeenCalled();

    dialogo = await abrirEdicion(user);
    await user.clear(within(dialogo).getByLabelText(/^Descripción/));
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(actualizarProducto).toHaveBeenCalledWith('a', { descripcion: null }));
  });

  it('con imagen guardada se puede quitar (y deshacer) y al guardar se elimina', async () => {
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('a', { nombre: 'Collar', imagenUrl: '/public/clinicas/c/productos/a/imagen?v=1' })]));
    const { user } = montar();
    const dialogo = await abrirEdicion(user);
    expect(within(dialogo).getByText('Imagen subida')).toBeInTheDocument();

    await user.click(within(dialogo).getByRole('button', { name: 'Quitar imagen' }));
    expect(within(dialogo).getByText('Se quitará al guardar')).toBeInTheDocument();
    await user.click(within(dialogo).getByRole('button', { name: 'Conservar imagen' }));
    expect(within(dialogo).getByText('Imagen subida')).toBeInTheDocument();

    await user.click(within(dialogo).getByRole('button', { name: 'Quitar imagen' }));
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(eliminarImagenProducto).toHaveBeenCalledWith('a'));
    expect(actualizarProducto).not.toHaveBeenCalled();
  });

  it('reemplazar la imagen sube el archivo nuevo', async () => {
    vi.mocked(listarProductos).mockResolvedValue(pagina([producto('a', { nombre: 'Collar', imagenUrl: '/public/clinicas/c/productos/a/imagen?v=1' })]));
    const { user } = montar();
    const dialogo = await abrirEdicion(user);
    const nueva = archivo('nueva.webp', 'image/webp');
    fireEvent.change(within(dialogo).getByLabelText('Cambiar imagen'), { target: { files: [nueva] } });
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(subirImagenProducto).toHaveBeenCalledWith('a', nueva));
  });
});
