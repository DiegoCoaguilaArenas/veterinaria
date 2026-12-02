import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarRecomendacionesPublicas } from '../../services/recomendacionService';
import { consejo } from '../../test/recomendaciones';
import { errorApi, pagina } from '../../test/tienda';
import { renderConProviders } from '../../test/utils';
import ConsejosClinica from './ConsejosClinica';
import TarjetaConsejo from './TarjetaConsejo';

vi.mock('../../services/recomendacionService');

const montar = (props = {}) => renderConProviders(<ConsejosClinica clinicaId="clinica-1" {...props} />);

beforeEach(() => {
  vi.mocked(listarRecomendacionesPublicas)
    .mockReset()
    .mockResolvedValue(pagina([consejo('a', { titulo: 'Paseos diarios' }), consejo('b', { titulo: 'Arenero limpio', especie: 'GATO', especieNombre: 'Gato', categoria: 'LIMPIEZA', categoriaNombre: 'Limpieza' })]));
});

describe('ConsejosClinica', () => {
  it('muestra el aviso fijo, los filtros y los consejos de ESA clínica', async () => {
    montar();

    expect(screen.getByText('Información general de la clínica; no reemplaza una consulta veterinaria.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 3, name: 'Paseos diarios' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Arenero limpio' })).toBeInTheDocument();
    expect(listarRecomendacionesPublicas).toHaveBeenCalledWith('clinica-1', { limite: 12, pagina: 1 }, expect.objectContaining({ signal: expect.anything() }));
    expect(screen.getByLabelText('Tipo de animal')).toHaveValue('');
    expect(screen.getByLabelText('Tema')).toHaveValue('');
  });

  it('cada tarjeta indica la especie y el tema y NO muestra al autor', async () => {
    montar();
    const lista = await screen.findByRole('list', { name: 'Consejos de la clínica' });
    const gato = within(lista).getByText('Arenero limpio').closest('li');
    expect(within(gato).getByText('Gato')).toBeInTheDocument();
    expect(within(gato).getByText('Limpieza')).toBeInTheDocument();
    expect(lista.textContent).not.toMatch(/Escrita por|Dra\.|autor/i);
  });

  it('filtrar por especie y por tema vuelve a pedir la lista desde la página 1', async () => {
    const { user } = montar();
    await screen.findByText('Paseos diarios');

    await user.selectOptions(screen.getByLabelText('Tipo de animal'), 'GATO');
    await waitFor(() =>
      expect(listarRecomendacionesPublicas).toHaveBeenLastCalledWith('clinica-1', { limite: 12, pagina: 1, especie: 'GATO' }, expect.anything()),
    );
    await user.selectOptions(screen.getByLabelText('Tema'), 'LIMPIEZA');
    await waitFor(() =>
      expect(listarRecomendacionesPublicas).toHaveBeenLastCalledWith('clinica-1', { limite: 12, pagina: 1, especie: 'GATO', categoria: 'LIMPIEZA' }, expect.anything()),
    );
  });

  it('pagina con Anterior / Siguiente y vuelve a la primera página al cambiar un filtro', async () => {
    vi.mocked(listarRecomendacionesPublicas).mockResolvedValue(pagina([consejo('a')], { total: 25, pagina: 1, limite: 12, paginas: 3 }));
    const { user } = montar();
    await screen.findByText('Consejo a');
    expect(screen.getByText('Página 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Siguiente' }));
    await waitFor(() => expect(listarRecomendacionesPublicas).toHaveBeenLastCalledWith('clinica-1', { limite: 12, pagina: 2 }, expect.anything()));

    await user.selectOptions(screen.getByLabelText('Tipo de animal'), 'AVE');
    await waitFor(() =>
      expect(listarRecomendacionesPublicas).toHaveBeenLastCalledWith('clinica-1', { limite: 12, pagina: 1, especie: 'AVE' }, expect.anything()),
    );
  });

  it('sin consejos y sin filtros: estado vacío informativo', async () => {
    vi.mocked(listarRecomendacionesPublicas).mockResolvedValue(pagina([]));
    montar();
    expect(await screen.findByText('Aún no hay consejos publicados')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Quitar filtros' })).not.toBeInTheDocument();
  });

  it('sin resultados con filtros: ofrece quitar los filtros', async () => {
    vi.mocked(listarRecomendacionesPublicas).mockResolvedValueOnce(pagina([consejo('a')])).mockResolvedValue(pagina([]));
    const { user } = montar();
    await screen.findByText('Consejo a');
    await user.selectOptions(screen.getByLabelText('Tipo de animal'), 'CONEJO');

    expect(await screen.findByText('No encontramos consejos con esos filtros')).toBeInTheDocument();
    vi.mocked(listarRecomendacionesPublicas).mockResolvedValue(pagina([consejo('a')]));
    await user.click(screen.getByRole('button', { name: 'Quitar filtros' }));

    expect(await screen.findByText('Consejo a')).toBeInTheDocument();
    expect(screen.getByLabelText('Tipo de animal')).toHaveValue('');
  });

  it('un error muestra el mensaje y permite reintentar', async () => {
    vi.mocked(listarRecomendacionesPublicas).mockRejectedValueOnce(errorApi(500, 'ERROR_INTERNO', 'Error interno del servidor')).mockResolvedValue(pagina([consejo('a')]));
    const { user } = montar();

    expect(await screen.findByText('No pudimos cargar los consejos')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('Consejo a')).toBeInTheDocument();
  });

  it('mientras carga muestra un estado accesible y sin clínica no pide nada', async () => {
    vi.mocked(listarRecomendacionesPublicas).mockReturnValue(new Promise(() => {}));
    const { unmount } = montar();
    expect(await screen.findByText('Cargando consejos…')).toBeInTheDocument();
    unmount();

    vi.mocked(listarRecomendacionesPublicas).mockClear();
    renderConProviders(<ConsejosClinica clinicaId={undefined} />);
    expect(listarRecomendacionesPublicas).not.toHaveBeenCalled();
  });

  it('el contenido se escapa: un texto con HTML se muestra como texto, no se interpreta', async () => {
    vi.mocked(listarRecomendacionesPublicas).mockResolvedValue(
      pagina([consejo('x', { titulo: 'Título <b>raro</b>', contenido: 'Mira <img src=x onerror=alert(1)> esto' })]),
    );
    const { container } = montar();
    expect(await screen.findByText('Título <b>raro</b>')).toBeInTheDocument();
    expect(screen.getByText('Mira <img src=x onerror=alert(1)> esto')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });
});

describe('TarjetaConsejo', () => {
  it.each([
    ['CLASICA', 'rounded-xl border'],
    ['EDITORIAL', 'border-t'],
    ['MOSAICO', 'border-l-4'],
  ])('la plantilla %s tiene su aspecto y muestra título, texto, especie y tema', (variante, clase) => {
    const c = consejo('z', { titulo: 'Baño y cepillado', contenido: 'Báñalo cada 3 a 6 semanas.\nSeca bien las orejas.', categoria: 'LIMPIEZA', categoriaNombre: 'Limpieza' });
    const { container } = renderConProviders(<ul><TarjetaConsejo consejo={c} variante={variante} /></ul>);

    expect(container.querySelector('li').className).toContain(clase);
    expect(screen.getByRole('heading', { level: 3, name: 'Baño y cepillado' })).toBeInTheDocument();
    expect(screen.getByText(/Báñalo cada 3 a 6 semanas/)).toHaveClass('whitespace-pre-line');
    expect(screen.getByText('Perro')).toBeInTheDocument();
    expect(screen.getByText('Limpieza')).toBeInTheDocument();
  });

  it('una variante desconocida cae en el aspecto clásico', () => {
    const { container } = renderConProviders(<ul><TarjetaConsejo consejo={consejo('z')} variante="OTRA" /></ul>);
    expect(container.querySelector('li').className).toContain('rounded-xl border');
  });
});
