import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actualizarAdopcion, crearAdopcion, obtenerAdopcion, subirFotoAdopcion } from '../../services/adopcionService';
import { foto, mascotaPersonal } from '../../test/adopcion';
import { errorApi } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import AdopcionFormulario from './AdopcionFormulario';

vi.mock('../../services/adopcionService');

const montar = (ruta = '/panel/adopciones/nueva', rol = 'VETERINARIO') =>
  renderConProviders(
    <Routes>
      <Route path="/panel/adopciones" element={<p>LISTA DE MASCOTAS</p>} />
      <Route path="/panel/adopciones/nueva" element={<AdopcionFormulario />} />
      <Route path="/panel/adopciones/:id/editar" element={<AdopcionFormulario />} />
    </Routes>,
    { ruta, usuario: usuarioDePrueba(rol) },
  );
const formulario = () => screen.getByRole('region', { name: /Publicar una mascota|Editar a/ });
const archivo = (nombre = 'foto.png') => new File([new Uint8Array(100)], nombre, { type: 'image/png' });

beforeEach(() => {
  window.URL.createObjectURL = vi.fn(() => 'blob:vista-previa');
  window.URL.revokeObjectURL = vi.fn();
  vi.mocked(obtenerAdopcion).mockReset().mockResolvedValue(mascotaPersonal('a', { nombre: 'Rocky', solicitudesPendientes: 2 }));
  // El servidor devuelve la mascota con lo enviado (así el formulario no ve diferencias que no existen).
  vi.mocked(crearAdopcion).mockReset().mockImplementation(async (p) => ({ ...mascotaPersonal('nueva', { raza: null, vacunado: false }), ...p, fotos: [], portadaUrl: null }));
  vi.mocked(actualizarAdopcion).mockReset().mockImplementation(async (id, cambios) => ({ ...mascotaPersonal(id), ...cambios }));
  vi.mocked(subirFotoAdopcion).mockReset().mockImplementation(async () => ({ ...mascotaPersonal('nueva'), fotos: [foto('nueva', 1)] }));
});

describe('AdopcionFormulario: publicar', () => {
  async function abrirNueva() {
    return screen.findByRole('region', { name: 'Publicar una mascota' });
  }
  const llenar = async (user, d) => {
    await user.type(within(d).getByLabelText(/^Nombre/), 'Luna');
    await user.clear(within(d).getByLabelText('Años'));
    await user.type(within(d).getByLabelText('Años'), '1');
    await user.clear(within(d).getByLabelText('Meses'));
    await user.type(within(d).getByLabelText('Meses'), '3');
    await user.type(within(d).getByLabelText(/^Su historia/), 'Rescatada de la calle, muy juguetona.');
  };

  it('valida los campos antes de enviar', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));
    expect(within(d).getByText('El nombre debe tener al menos 2 caracteres.')).toBeInTheDocument();
    expect(within(d).getByText('Cuenta su historia en al menos 10 caracteres.')).toBeInTheDocument();
    expect(crearAdopcion).not.toHaveBeenCalled();
  });

  it('antes de publicar explica que las fotos se agregan después', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    expect(within(d).getByText(/Primero publica la ficha/)).toBeInTheDocument();
    expect(within(d).queryByLabelText('Agregar fotos')).not.toBeInTheDocument();
  });

  it('publica con el payload correcto (sin clinicaId ni estado) y queda abierto para agregar fotos', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await llenar(user, d);
    await user.selectOptions(within(d).getByLabelText(/^Especie/), 'GATO');
    await user.selectOptions(within(d).getByLabelText(/^Sexo/), 'HEMBRA');
    await user.selectOptions(within(d).getByLabelText(/^Tamaño/), 'PEQUENO');
    await user.click(within(d).getByLabelText('Vacunas al día'));
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));

    await waitFor(() => expect(crearAdopcion).toHaveBeenCalledTimes(1));
    expect(crearAdopcion).toHaveBeenCalledWith({
      nombre: 'Luna',
      especie: 'GATO',
      sexo: 'HEMBRA',
      edadMeses: 15,
      tamano: 'PEQUENO',
      descripcion: 'Rescatada de la calle, muy juguetona.',
      vacunado: true,
      esterilizado: false,
    });
    expect(await screen.findByText(/Mascota publicada\. Ahora puedes agregar sus fotos/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Editar a Luna' })).toBeInTheDocument();
    expect(within(formulario()).getByLabelText('Agregar fotos')).toBeEnabled();
  });

  it('tras publicar, un segundo envío edita (no crea un duplicado) y vuelve a la lista', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await llenar(user, d);
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));
    await screen.findByText(/Mascota publicada/);
    await user.click(within(formulario()).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('LISTA DE MASCOTAS')).toBeInTheDocument();
    expect(crearAdopcion).toHaveBeenCalledTimes(1);
    expect(actualizarAdopcion).not.toHaveBeenCalled(); // sin cambios no hay PATCH
  });

  it('puede agregar fotos en el mismo formulario una vez publicada', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await llenar(user, d);
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));
    await screen.findByText(/Mascota publicada/);
    const f = archivo('luna.png');
    fireEvent.change(within(formulario()).getByLabelText('Agregar fotos'), { target: { files: [f] } });
    await waitFor(() => expect(subirFotoAdopcion).toHaveBeenCalledWith('nueva', f, expect.anything()));
    expect(await within(formulario()).findByText('(1 de 4)')).toBeInTheDocument();
  });

  it('un error del servidor se muestra como alerta del formulario', async () => {
    vi.mocked(crearAdopcion).mockRejectedValue(errorApi(500, 'ERROR_INTERNO', 'Se cayó el servidor'));
    const { user } = montar();
    const d = await abrirNueva(user);
    await llenar(user, d);
    await user.click(within(d).getByRole('button', { name: 'Publicar mascota' }));
    expect(await within(d).findByText('Se cayó el servidor')).toBeInTheDocument();
  });

  it('«Cancelar» vuelve a la lista sin crear nada', async () => {
    const { user } = montar();
    const d = await abrirNueva(user);
    await user.click(within(d).getByRole('button', { name: 'Cancelar' }));
    expect(await screen.findByText('LISTA DE MASCOTAS')).toBeInTheDocument();
    expect(crearAdopcion).not.toHaveBeenCalled();
  });
});

describe('AdopcionFormulario: editar', () => {
  async function abrirEdicion() {
    const { user } = montar('/panel/adopciones/a/editar');
    const d = await screen.findByRole('region', { name: 'Editar a Rocky' });
    return { user, d };
  }

  it('pide la mascota al servidor, precarga los valores y envía solo lo que cambió (PATCH parcial)', async () => {
    const { user, d } = await abrirEdicion();
    expect(obtenerAdopcion).toHaveBeenCalledWith('a', expect.anything());
    expect(within(d).getByLabelText(/^Nombre/)).toHaveValue('Rocky');
    expect(within(d).getByLabelText('Años')).toHaveValue(2);
    expect(within(d).getByLabelText('Meses')).toHaveValue(6);
    await user.click(within(d).getByLabelText('Esterilizado'));
    await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(actualizarAdopcion).toHaveBeenCalledWith('a', { esterilizado: true }));
    expect(await screen.findByText('LISTA DE MASCOTAS')).toBeInTheDocument();
  });

  it('sin cambios no se llama al servidor y vuelve a la lista', async () => {
    const { user, d } = await abrirEdicion();
    await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));
    expect(await screen.findByText('LISTA DE MASCOTAS')).toBeInTheDocument();
    expect(actualizarAdopcion).not.toHaveBeenCalled();
  });

  it('vaciar la raza manda raza: null', async () => {
    const { user, d } = await abrirEdicion();
    await user.clear(within(d).getByLabelText(/^Raza/));
    await user.click(within(d).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(actualizarAdopcion).toHaveBeenCalledWith('a', { raza: null }));
  });

  it('el selector de estado solo ofrece Disponible y En proceso', async () => {
    const { d } = await abrirEdicion();
    const opciones = within(within(d).getByLabelText('Estado')).getAllByRole('option').map((o) => o.value);
    expect(opciones).toEqual(['DISPONIBLE', 'EN_PROCESO']);
  });

  it('una mascota adoptada tiene el estado bloqueado y se explica', async () => {
    vi.mocked(obtenerAdopcion).mockResolvedValue(mascotaPersonal('a', { nombre: 'Rocky', estado: 'ADOPTADA' }));
    const { d } = await abrirEdicion();
    expect(within(d).getByLabelText('Estado')).toBeDisabled();
    expect(within(d).getByText(/Ya fue adoptada: su estado no se puede cambiar/)).toBeInTheDocument();
  });

  it('muestra la galería con sus fotos y permite eliminar con confirmación fuera del formulario', async () => {
    const { user, d } = await abrirEdicion();
    expect(within(d).getByText('(1 de 4)')).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Eliminar la foto 1' }));
    expect(screen.getByRole('alertdialog', { name: 'Eliminar la foto' })).toBeInTheDocument();
  });

  it('si el servidor no encuentra la mascota (404) muestra el error con reintento', async () => {
    vi.mocked(obtenerAdopcion).mockRejectedValue(errorApi(404, 'MASCOTA_NO_ENCONTRADA', 'No existe'));
    montar('/panel/adopciones/zzz/editar');
    expect(await screen.findByText('No pudimos cargar la mascota')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeInTheDocument();
  });
});
