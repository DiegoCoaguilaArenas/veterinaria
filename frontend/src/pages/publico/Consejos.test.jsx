import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarRecomendacionesGenerales } from '../../services/recomendacionService';
import { renderConProviders } from '../../test/utils';
import Consejos from './Consejos';

vi.mock('../../services/recomendacionService');

const consejo = (id, extras = {}) => ({
  id, especie: 'PERRO', especieNombre: 'Perro', categoria: 'CUIDADO', categoriaNombre: 'Cuidado',
  titulo: `Consejo ${id}`, contenido: 'Texto del consejo.', updatedAt: '2026-12-01T00:00:00Z',
  clinica: { id: 'c1', nombre: 'Patitas Felices', slug: 'patitas-felices' }, ...extras,
});
const pagina = (data, extras = {}) => ({ data, meta: { total: data.length, pagina: 1, limite: 12, paginas: 1, ...extras } });

beforeEach(() => {
  vi.mocked(listarRecomendacionesGenerales).mockResolvedValue(pagina([consejo('1'), consejo('2', { categoria: 'LIMPIEZA' })]));
});

describe('Consejos generales', () => {
  it('lista los consejos de las clínicas con su clínica y el aviso de que no reemplazan una consulta', async () => {
    renderConProviders(<Consejos />);
    expect(screen.getByRole('heading', { level: 1, name: 'Consejos para su día a día' })).toBeInTheDocument();
    expect(await screen.findByText('Consejo 1')).toBeInTheDocument();
    expect(screen.getByText('Consejo 2')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Patitas Felices' })[0]).toHaveAttribute('href', '/c/patitas-felices/consejos');
    expect(screen.getByText(/no reemplaza una consulta veterinaria/)).toBeInTheDocument();
  });

  it('filtra por tema y vuelve a pedir la primera página', async () => {
    const { user } = renderConProviders(<Consejos />);
    await screen.findByText('Consejo 1');
    await user.click(screen.getByRole('button', { name: 'Limpieza' }));
    expect(screen.getByRole('button', { name: 'Limpieza' })).toHaveAttribute('aria-pressed', 'true');
    await screen.findByText('Consejo 1');
    const [params] = vi.mocked(listarRecomendacionesGenerales).mock.calls.at(-1);
    expect(params).toEqual({ limite: 12, pagina: 1, categoria: 'LIMPIEZA' });
  });

  it('sin consejos muestra el vacío; con error, el reintento', async () => {
    vi.mocked(listarRecomendacionesGenerales).mockResolvedValueOnce(pagina([]));
    const { unmount } = renderConProviders(<Consejos />);
    expect(await screen.findByText('Aún no hay consejos')).toBeInTheDocument();
    unmount();

    vi.mocked(listarRecomendacionesGenerales).mockRejectedValueOnce({ response: { status: 500, data: { message: 'Servidor caído', error: { code: 'X' } } } });
    renderConProviders(<Consejos />);
    expect(await screen.findByText('Servidor caído')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /reintentar/i })).toBeInTheDocument();
  });

  it('con varias páginas ofrece Siguiente', async () => {
    vi.mocked(listarRecomendacionesGenerales).mockResolvedValue(pagina([consejo('1')], { total: 20, paginas: 2 }));
    const { user } = renderConProviders(<Consejos />);
    await user.click(await screen.findByRole('button', { name: 'Siguiente' }));
    const [params] = vi.mocked(listarRecomendacionesGenerales).mock.calls.at(-1);
    expect(params.pagina).toBe(2);
  });
});
