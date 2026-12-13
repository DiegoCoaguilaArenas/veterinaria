import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  actualizarRecomendacion,
  crearRecomendacion,
  eliminarRecomendacion,
  listarRecomendaciones,
} from '../../services/recomendacionService';
import { recomendacion } from '../../test/recomendaciones';
import { errorApi, pagina } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import RecomendacionList from './RecomendacionList';

vi.mock('../../services/recomendacionService');

const MIA = recomendacion('a', { titulo: 'Paseos diarios', contenido: 'Dos paseos al día para gastar energía.' });
const DE_LA_COMPANERA = recomendacion('b', {
  titulo: 'Arenero limpio',
  contenido: 'Retira los residuos a diario.',
  especie: 'GATO',
  especieNombre: 'Gato',
  categoria: 'LIMPIEZA',
  categoriaNombre: 'Limpieza',
  autor: { id: 'u2', nombre: 'Dr. Paz' },
  esMia: false,
  puedeModificar: false,
});
const OCULTA = recomendacion('c', { titulo: 'Jaula amplia', especie: 'AVE', especieNombre: 'Ave', activa: false });

const montar = () => renderConProviders(<RecomendacionList />, { usuario: usuarioDePrueba('VETERINARIO', { id: 'usuario-veterinario' }) });
const tarjeta = (titulo) => screen.getByRole('heading', { level: 3, name: titulo }).closest('li');

beforeEach(() => {
  vi.mocked(listarRecomendaciones).mockReset().mockResolvedValue(pagina([MIA, DE_LA_COMPANERA, OCULTA]));
  vi.mocked(actualizarRecomendacion).mockReset().mockImplementation(async (id, cambios) => ({ ...MIA, id, ...cambios }));
  vi.mocked(eliminarRecomendacion).mockReset().mockResolvedValue(undefined);
  vi.mocked(crearRecomendacion).mockReset().mockImplementation(async (payload) => ({ ...MIA, id: 'nueva', ...payload }));
});

describe('RecomendacionList: lista', () => {
  it('muestra cada recomendación con especie, tema, estado, autor y marca de «Tuya»', async () => {
    montar();
    expect(await screen.findByRole('heading', { level: 3, name: 'Paseos diarios' })).toBeInTheDocument();

    const mia = within(tarjeta('Paseos diarios'));
    expect(mia.getByText('Perro')).toBeInTheDocument();
    expect(mia.getByText('Cuidado')).toBeInTheDocument();
    expect(mia.getByText('Tuya')).toBeInTheDocument();
    expect(mia.getByText('Escrita por Dra. Ríos')).toBeInTheDocument();

    const ajena = within(tarjeta('Arenero limpio'));
    expect(ajena.getByText('Escrita por Dr. Paz')).toBeInTheDocument();
    expect(ajena.queryByText('Tuya')).not.toBeInTheDocument();

    expect(within(tarjeta('Jaula amplia')).getByText('Oculta', { selector: 'span.rounded-full' })).toBeInTheDocument();
    expect(listarRecomendaciones).toHaveBeenCalledWith({ limite: 10, pagina: 1 }, expect.objectContaining({ signal: expect.anything() }));
  });

  it('solo se pueden editar, ocultar o borrar las que `puedeModificar` permite: la de la compañera es de solo lectura', async () => {
    montar();
    await screen.findByText('Paseos diarios');

    expect(screen.getByRole('link', { name: 'Editar Paseos diarios' })).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Recomendación Paseos diarios visible en la ficha' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Eliminar Paseos diarios' })).toBeInTheDocument();

    expect(screen.queryByRole('link', { name: 'Editar Arenero limpio' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: /Arenero limpio/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Eliminar Arenero limpio' })).not.toBeInTheDocument();
    expect(within(tarjeta('Arenero limpio')).getByText(/solo lectura/)).toBeInTheDocument();

    expect(screen.getByRole('switch', { name: 'Recomendación Jaula amplia visible en la ficha' })).not.toBeChecked();
  });

  it('un administrador ve botones en todas (puedeModificar true aunque no sean suyas)', async () => {
    vi.mocked(listarRecomendaciones).mockResolvedValue(pagina([{ ...DE_LA_COMPANERA, puedeModificar: true }]));
    montar();
    expect(await screen.findByRole('link', { name: 'Editar Arenero limpio' })).toBeInTheDocument();
  });

  it('filtrar por especie, categoría y estado vuelve a pedir desde la página 1', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');

    await user.selectOptions(screen.getByLabelText('Especie'), 'GATO');
    await waitFor(() => expect(listarRecomendaciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, especie: 'GATO' }, expect.anything()));
    await user.selectOptions(screen.getByLabelText('Categoría'), 'LIMPIEZA');
    await waitFor(() =>
      expect(listarRecomendaciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, especie: 'GATO', categoria: 'LIMPIEZA' }, expect.anything()),
    );
    await user.selectOptions(screen.getByLabelText('Mostrar'), 'ocultas');
    await waitFor(() =>
      expect(listarRecomendaciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, especie: 'GATO', categoria: 'LIMPIEZA', activa: false }, expect.anything()),
    );
    await user.selectOptions(screen.getByLabelText('Mostrar'), 'mias');
    await waitFor(() =>
      expect(listarRecomendaciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, especie: 'GATO', categoria: 'LIMPIEZA', mias: true }, expect.anything()),
    );
  });

  it('pagina con Anterior y Siguiente', async () => {
    vi.mocked(listarRecomendaciones).mockResolvedValue(pagina([MIA], { total: 25, pagina: 1, limite: 10, paginas: 3 }));
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    expect(screen.getByText('Página 1 de 3')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarRecomendaciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 2 }, expect.anything()));
  });

  it('vacío sin filtros ofrece escribir la primera; con filtros, quitarlos', async () => {
    vi.mocked(listarRecomendaciones).mockResolvedValue(pagina([]));
    const { user } = montar();
    expect(await screen.findByText('Aún no hay recomendaciones')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Escribir la primera' })).toHaveAttribute('href', '/panel/recomendaciones/nueva');

    await user.selectOptions(screen.getByLabelText('Especie'), 'CONEJO');
    expect(await screen.findByText('Sin resultados')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));
    await waitFor(() => expect(screen.getByLabelText('Especie')).toHaveValue(''));
  });

  it('un error de carga permite reintentar', async () => {
    vi.mocked(listarRecomendaciones).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor')).mockResolvedValue(pagina([MIA]));
    const { user } = montar();
    expect(await screen.findByText('No pudimos cargar las recomendaciones')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Paseos diarios')).toBeInTheDocument();
  });

  it('muestra el texto escapado (una etiqueta HTML se ve como texto)', async () => {
    vi.mocked(listarRecomendaciones).mockResolvedValue(pagina([recomendacion('x', { titulo: 'Raro <b>x</b>', contenido: 'Mira <img src=x onerror=alert(1)>' })]));
    const { container } = montar();
    expect(await screen.findByText('Raro <b>x</b>')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });
});

describe('RecomendacionList: ocultar y mostrar', () => {
  it('el interruptor ocultar llama a la API con { activa: false } y avisa', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');

    await user.click(screen.getByRole('switch', { name: 'Recomendación Paseos diarios visible en la ficha' }));

    expect(actualizarRecomendacion).toHaveBeenCalledWith('a', { activa: false });
    expect(await screen.findByText('«Paseos diarios» quedó oculta de la ficha pública.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('switch', { name: 'Recomendación Paseos diarios visible en la ficha' })).not.toBeChecked());
  });

  it('mostrar una oculta la deja visible', async () => {
    const { user } = montar();
    await screen.findByText('Jaula amplia');
    await user.click(screen.getByRole('switch', { name: 'Recomendación Jaula amplia visible en la ficha' }));
    expect(actualizarRecomendacion).toHaveBeenCalledWith('c', { activa: true });
    expect(await screen.findByText('«Jaula amplia» ahora es visible en la ficha pública.')).toBeInTheDocument();
  });

  it('con el filtro de visibilidad recarga la lista (ya no pertenece a ella)', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    await user.selectOptions(screen.getByLabelText('Mostrar'), 'visibles');
    await waitFor(() => expect(listarRecomendaciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 1, activa: true }, expect.anything()));
    const llamadas = vi.mocked(listarRecomendaciones).mock.calls.length;

    await user.click(await screen.findByRole('switch', { name: 'Recomendación Paseos diarios visible en la ficha' }));
    await waitFor(() => expect(vi.mocked(listarRecomendaciones).mock.calls.length).toBeGreaterThan(llamadas));
  });

  it('403 RECOMENDACION_AJENA se explica y 500 muestra el mensaje del servidor', async () => {
    vi.mocked(actualizarRecomendacion).mockRejectedValueOnce(errorApi(403, 'RECOMENDACION_AJENA', 'ajena'));
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    const interruptor = screen.getByRole('switch', { name: 'Recomendación Paseos diarios visible en la ficha' });

    await user.click(interruptor);
    expect(await screen.findByRole('alert')).toHaveTextContent('Solo su autora o autor y el administrador pueden modificar esta recomendación.');

    vi.mocked(actualizarRecomendacion).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    await user.click(interruptor);
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Error interno del servidor'));
    expect(interruptor).toBeChecked(); // no cambió
  });
});

describe('RecomendacionList: eliminar', () => {
  it('pide confirmación con el resumen y, al confirmar, borra y recarga', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');

    await user.click(screen.getByRole('button', { name: 'Eliminar Paseos diarios' }));
    const dialogo = await screen.findByRole('alertdialog', { name: 'Eliminar la recomendación' });
    expect(within(dialogo).getByText('Paseos diarios')).toBeInTheDocument();
    expect(within(dialogo).getByText('Perro')).toBeInTheDocument();
    expect(eliminarRecomendacion).not.toHaveBeenCalled();
    const llamadas = vi.mocked(listarRecomendaciones).mock.calls.length;

    await user.click(within(dialogo).getByRole('button', { name: 'Eliminar recomendación' }));

    expect(eliminarRecomendacion).toHaveBeenCalledWith('a');
    expect(await screen.findByText('Recomendación «Paseos diarios» eliminada.')).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(listarRecomendaciones).mock.calls.length).toBeGreaterThan(llamadas));
  });

  it('cancelar no borra nada', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    await user.click(screen.getByRole('button', { name: 'Eliminar Paseos diarios' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Volver' }));
    expect(eliminarRecomendacion).not.toHaveBeenCalled();
  });

  it('si borra la última de una página posterior, retrocede una página', async () => {
    vi.mocked(listarRecomendaciones)
      .mockResolvedValueOnce(pagina([MIA], { total: 11, pagina: 1, limite: 10, paginas: 2 }))
      .mockResolvedValueOnce(pagina([OCULTA], { total: 11, pagina: 2, limite: 10, paginas: 2 }))
      .mockResolvedValue(pagina([MIA], { total: 10, pagina: 1, limite: 10, paginas: 1 }));
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await screen.findByText('Jaula amplia');

    await user.click(screen.getByRole('button', { name: 'Eliminar Jaula amplia' }));
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Eliminar recomendación' }));

    await waitFor(() => expect(listarRecomendaciones).toHaveBeenLastCalledWith({ limite: 10, pagina: 1 }, expect.anything()));
  });

  it('403 RECOMENDACION_AJENA y otros errores se muestran', async () => {
    vi.mocked(eliminarRecomendacion).mockRejectedValueOnce(errorApi(403, 'RECOMENDACION_AJENA', 'ajena')).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor'));
    const { user } = montar();
    await screen.findByText('Paseos diarios');
    const confirmar = async () => {
      await user.click(screen.getByRole('button', { name: 'Eliminar Paseos diarios' }));
      await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Eliminar recomendación' }));
    };

    await confirmar();
    expect(await screen.findByRole('alert')).toHaveTextContent('Solo su autora o autor y el administrador pueden modificar');
    await confirmar();
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Error interno del servidor'));
  });
});

describe('RecomendacionList: enlaces al formulario', () => {
  it('«Nueva recomendación» y «Editar» son enlaces a las páginas del formulario', async () => {
    montar();
    await screen.findByText('Paseos diarios');
    expect(screen.getByRole('link', { name: 'Nueva recomendación' })).toHaveAttribute('href', '/panel/recomendaciones/nueva');
    expect(screen.getByRole('link', { name: 'Editar Paseos diarios' })).toHaveAttribute('href', '/panel/recomendaciones/a/editar');
  });

  it('muestra el aviso que llega al volver de guardar en el formulario', async () => {
    renderConProviders(<RecomendacionList />, {
      usuario: usuarioDePrueba('VETERINARIO', { id: 'usuario-veterinario' }),
      ruta: { pathname: '/panel/recomendaciones', state: { aviso: 'Recomendación «X» creada.' } },
    });
    expect(await screen.findByText('Recomendación «X» creada.')).toBeInTheDocument();
  });
});
