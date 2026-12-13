import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RecomendacionList from '../../components/recomendaciones/RecomendacionList';
import {
  actualizarRecomendacion,
  crearRecomendacion,
  listarRecomendaciones,
} from '../../services/recomendacionService';
import { recomendacion } from '../../test/recomendaciones';
import { errorApi, pagina } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import RecomendacionFormulario from './RecomendacionFormulario';

vi.mock('../../services/recomendacionService');

const MIA = recomendacion('a', { titulo: 'Paseos diarios', contenido: 'Dos paseos al día para gastar energía.' });

// La lista y las páginas del formulario juntas: así «Nueva» y «Editar» navegan de verdad (la edición lleva la recomendación en el estado).
const montar = (ruta = '/panel/recomendaciones') =>
  renderConProviders(
    <Routes>
      <Route path="/panel/recomendaciones" element={<RecomendacionList />} />
      <Route path="/panel/recomendaciones/nueva" element={<RecomendacionFormulario />} />
      <Route path="/panel/recomendaciones/:id/editar" element={<RecomendacionFormulario />} />
    </Routes>,
    { ruta, usuario: usuarioDePrueba('VETERINARIO', { id: 'usuario-veterinario' }) },
  );

beforeEach(() => {
  vi.mocked(listarRecomendaciones).mockReset().mockResolvedValue(pagina([MIA]));
  vi.mocked(actualizarRecomendacion).mockReset().mockImplementation(async (id, cambios) => ({ ...MIA, id, ...cambios }));
  vi.mocked(crearRecomendacion).mockReset().mockImplementation(async (payload) => ({ ...MIA, id: 'nueva', ...payload }));
});

describe('RecomendacionFormulario', () => {
  const abrirNueva = async (user) => {
    await user.click(await screen.findByRole('link', { name: 'Nueva recomendación' }));
    return screen.findByRole('region', { name: 'Nueva recomendación' });
  };

  it('crear: valida en el cliente antes de enviar y marca cada campo', async () => {
    const { user } = montar();
    const dialogo = await abrirNueva(user);

    await user.click(within(dialogo).getByRole('button', { name: 'Crear recomendación' }));

    expect(within(dialogo).getByText('El título debe tener al menos 3 caracteres.')).toBeInTheDocument();
    expect(within(dialogo).getByText('El texto debe tener al menos 10 caracteres.')).toBeInTheDocument();
    expect(crearRecomendacion).not.toHaveBeenCalled();
  });

  it('crear: rechaza HTML en el cliente', async () => {
    const { user } = montar();
    const dialogo = await abrirNueva(user);
    await user.type(within(dialogo).getByLabelText(/^Título/), '<b>Hola</b> mundo');
    fireEvent.change(within(dialogo).getByLabelText(/^Texto/), { target: { value: 'Contenido válido pero con <script>x</script> dentro' } });

    await user.click(within(dialogo).getByRole('button', { name: 'Crear recomendación' }));

    expect(within(dialogo).getAllByText('El texto no admite etiquetas HTML.')).toHaveLength(2);
    expect(crearRecomendacion).not.toHaveBeenCalled();
  });

  it('crear: envía el texto recortado con la especie y la categoría elegidas, avisa y recarga la lista', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    const dialogo = await abrirNueva(user);
    await user.selectOptions(within(dialogo).getByLabelText(/^Especie/), 'GATO');
    await user.selectOptions(within(dialogo).getByLabelText(/^Categoría/), 'ALIMENTACION');
    await user.type(within(dialogo).getByLabelText(/^Título/), '  Agua y comida húmeda  ');
    await user.type(within(dialogo).getByLabelText(/^Texto/), '  Ofrece agua fresca en varios puntos de la casa.  ');
    const llamadas = vi.mocked(listarRecomendaciones).mock.calls.length;

    await user.click(within(dialogo).getByRole('button', { name: 'Crear recomendación' }));

    expect(crearRecomendacion).toHaveBeenCalledWith({
      especie: 'GATO',
      categoria: 'ALIMENTACION',
      titulo: 'Agua y comida húmeda',
      contenido: 'Ofrece agua fresca en varios puntos de la casa.',
      activa: true,
    });
    expect(await screen.findByText('Recomendación «Agua y comida húmeda» creada.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Nueva recomendación' })).not.toBeInTheDocument());
    await waitFor(() => expect(vi.mocked(listarRecomendaciones).mock.calls.length).toBeGreaterThan(llamadas));
  });

  it('crear oculta (borrador): desmarcar «Visible» envía activa false', async () => {
    const { user } = montar();
    const dialogo = await abrirNueva(user);
    await user.type(within(dialogo).getByLabelText(/^Título/), 'Borrador de prueba');
    await user.type(within(dialogo).getByLabelText(/^Texto/), 'Un texto de borrador suficientemente largo.');
    await user.click(within(dialogo).getByRole('checkbox', { name: /Visible en la ficha pública/ }));

    await user.click(within(dialogo).getByRole('button', { name: 'Crear recomendación' }));

    expect(crearRecomendacion).toHaveBeenCalledWith(expect.objectContaining({ activa: false }));
  });

  it('un 400 del servidor se muestra bajo su campo y el formulario sigue abierto', async () => {
    vi.mocked(crearRecomendacion).mockRejectedValueOnce(
      errorApi(400, 'VALIDATION_ERROR', 'Datos inválidos', [{ campo: 'titulo', mensaje: 'El texto no admite etiquetas HTML' }]),
    );
    const { user } = montar();
    const dialogo = await abrirNueva(user);
    await user.type(within(dialogo).getByLabelText(/^Título/), 'Título válido');
    await user.type(within(dialogo).getByLabelText(/^Texto/), 'Un texto válido y suficientemente largo.');

    await user.click(within(dialogo).getByRole('button', { name: 'Crear recomendación' }));

    expect(await within(dialogo).findByText('El texto no admite etiquetas HTML')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Nueva recomendación' })).toBeInTheDocument();
  });

  it('un error inesperado se muestra como alerta general', async () => {
    vi.mocked(crearRecomendacion).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    const { user } = montar();
    const dialogo = await abrirNueva(user);
    await user.type(within(dialogo).getByLabelText(/^Título/), 'Título válido');
    await user.type(within(dialogo).getByLabelText(/^Texto/), 'Un texto válido y suficientemente largo.');
    await user.click(within(dialogo).getByRole('button', { name: 'Crear recomendación' }));
    expect(await within(dialogo).findByText('Error interno del servidor')).toBeInTheDocument();
  });

  it('editar: carga los valores y envía SOLO lo que cambió', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    await user.click(screen.getByRole('link', { name: 'Editar Paseos diarios' }));
    const dialogo = await screen.findByRole('region', { name: 'Editar recomendación' });
    expect(within(dialogo).getByLabelText(/^Título/)).toHaveValue('Paseos diarios');
    expect(within(dialogo).getByLabelText(/^Especie/)).toHaveValue('PERRO');

    await user.clear(within(dialogo).getByLabelText(/^Título/));
    await user.type(within(dialogo).getByLabelText(/^Título/), 'Paseos y juego');
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

    expect(actualizarRecomendacion).toHaveBeenCalledWith('a', { titulo: 'Paseos y juego' });
    expect(await screen.findByText('Recomendación «Paseos y juego» actualizada.')).toBeInTheDocument();
  });

  it('editar sin cambiar nada no llama a la API y vuelve a la lista', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    await user.click(screen.getByRole('link', { name: 'Editar Paseos diarios' }));
    const dialogo = await screen.findByRole('region', { name: 'Editar recomendación' });

    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

    expect(actualizarRecomendacion).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Editar recomendación' })).not.toBeInTheDocument());
  });

  it('Cancelar vuelve a la lista sin guardar', async () => {
    const { user } = montar();
    const dialogo = await abrirNueva(user);
    await user.click(within(dialogo).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Nueva recomendación' })).not.toBeInTheDocument());
    expect(crearRecomendacion).not.toHaveBeenCalled();
  });

  it('un enlace directo a editar, sin la recomendación de la lista, vuelve a la lista', async () => {
    montar('/panel/recomendaciones/a/editar');
    expect(await screen.findByRole('heading', { level: 3, name: 'Paseos diarios' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Editar recomendación' })).not.toBeInTheDocument();
  });
});
