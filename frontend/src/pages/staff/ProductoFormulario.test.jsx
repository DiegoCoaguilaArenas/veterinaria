import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actualizarProducto,
  crearProducto,
  eliminarImagenProducto,
  obtenerProducto,
  subirImagenProducto,
} from '../../services/productoService';
import { errorApi, producto } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import ProductoFormulario from './ProductoFormulario';

vi.mock('../../services/productoService');

const montar = (ruta = '/panel/productos/nuevo') =>
  renderConProviders(
    <Routes>
      <Route path="/panel/productos" element={<p>LISTA DE PRODUCTOS</p>} />
      <Route path="/panel/productos/nuevo" element={<ProductoFormulario />} />
      <Route path="/panel/productos/:id/editar" element={<ProductoFormulario />} />
    </Routes>,
    { ruta, usuario: usuarioDePrueba('ADMIN_CLINICA') },
  );

const archivo = (nombre = 'foto.png', tipo = 'image/png', bytes = 100) => new File([new Uint8Array(bytes)], nombre, { type: tipo });

beforeEach(() => {
  window.URL.createObjectURL = vi.fn(() => 'blob:vista-previa');
  window.URL.revokeObjectURL = vi.fn();
  vi.mocked(obtenerProducto).mockReset().mockResolvedValue(producto('a', { nombre: 'Collar', precio: 19.9, stock: 12 }));
  // El servidor devuelve el producto con lo enviado (así el formulario no ve diferencias que no existen).
  vi.mocked(crearProducto).mockReset().mockImplementation(async (payload) => ({ ...producto('nuevo'), ...payload }));
  vi.mocked(actualizarProducto).mockReset().mockImplementation(async (id, cambios) => ({ id, ...cambios }));
  vi.mocked(subirImagenProducto).mockReset().mockResolvedValue(producto('nuevo', { imagenUrl: '/public/clinicas/c/productos/nuevo/imagen?v=1' }));
  vi.mocked(eliminarImagenProducto).mockReset().mockResolvedValue(producto('a', { imagenUrl: null }));
});

describe('ProductoFormulario: nuevo producto', () => {
  async function abrirNuevo() {
    return screen.findByRole('region', { name: 'Nuevo producto' });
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
    expect(await screen.findByText('LISTA DE PRODUCTOS')).toBeInTheDocument();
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
    expect(await screen.findByText('LISTA DE PRODUCTOS')).toBeInTheDocument();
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
    expect(screen.getByRole('region', { name: 'Editar producto' })).toBeInTheDocument();

    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(subirImagenProducto).toHaveBeenCalledTimes(2));
    expect(crearProducto).toHaveBeenCalledTimes(1);
    expect(actualizarProducto).not.toHaveBeenCalled();
    expect(await screen.findByText('LISTA DE PRODUCTOS')).toBeInTheDocument();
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

  it('«Cancelar» vuelve a la lista sin crear nada', async () => {
    const { user } = montar();
    const dialogo = await abrirNuevo(user);
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByText('LISTA DE PRODUCTOS')).toBeInTheDocument();
    expect(crearProducto).not.toHaveBeenCalled();
  });
});

describe('ProductoFormulario: editar producto', () => {
  async function abrirEdicion() {
    const { user } = montar('/panel/productos/a/editar');
    const dialogo = await screen.findByRole('region', { name: 'Editar producto' });
    return { user, dialogo };
  }
  const conImagen = () =>
    vi.mocked(obtenerProducto).mockResolvedValue(producto('a', { nombre: 'Collar', imagenUrl: '/public/clinicas/c/productos/a/imagen?v=1' }));

  it('pide el producto al servidor, precarga los valores y envía solo lo que cambió (PATCH parcial)', async () => {
    const { user, dialogo } = await abrirEdicion();
    expect(obtenerProducto).toHaveBeenCalledWith('a', expect.anything());
    expect(within(dialogo).getByLabelText(/^Nombre/)).toHaveValue('Collar');
    expect(within(dialogo).getByLabelText(/^Precio/)).toHaveValue(19.9);
    expect(within(dialogo).getByLabelText(/^Stock/)).toHaveValue(12);

    await user.clear(within(dialogo).getByLabelText(/^Stock/));
    await user.type(within(dialogo).getByLabelText(/^Stock/), '30');
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(actualizarProducto).toHaveBeenCalledWith('a', { stock: 30 }));
    expect(crearProducto).not.toHaveBeenCalled();
    expect(await screen.findByText('LISTA DE PRODUCTOS')).toBeInTheDocument();
  });

  it('sin cambios no se llama al servidor y vuelve a la lista', async () => {
    const { user, dialogo } = await abrirEdicion();
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('LISTA DE PRODUCTOS')).toBeInTheDocument();
    expect(actualizarProducto).not.toHaveBeenCalled();
  });

  it('vaciar la descripción manda descripcion: null', async () => {
    vi.mocked(obtenerProducto).mockResolvedValue(producto('a', { nombre: 'Collar', descripcion: 'Para perros' }));
    const { user, dialogo } = await abrirEdicion();
    await user.clear(within(dialogo).getByLabelText(/^Descripción/));
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(actualizarProducto).toHaveBeenCalledWith('a', { descripcion: null }));
  });

  it('con imagen guardada se puede quitar (y deshacer) y al guardar se elimina', async () => {
    conImagen();
    const { user, dialogo } = await abrirEdicion();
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
    conImagen();
    const { user, dialogo } = await abrirEdicion();
    const nueva = archivo('nueva.webp', 'image/webp');
    fireEvent.change(within(dialogo).getByLabelText('Cambiar imagen'), { target: { files: [nueva] } });
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(subirImagenProducto).toHaveBeenCalledWith('a', nueva));
  });

  it('si el servidor no encuentra el producto (404) muestra el error con reintento', async () => {
    vi.mocked(obtenerProducto).mockRejectedValue(errorApi(404, 'PRODUCTO_NO_ENCONTRADO', 'No existe'));
    montar('/panel/productos/zzz/editar');
    expect(await screen.findByText('No pudimos cargar el producto')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeInTheDocument();
  });
});
