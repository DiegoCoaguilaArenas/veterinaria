import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarProductosPublicos } from '../../services/productoService';
import { listarRecomendacionesPublicas } from '../../services/recomendacionService';
import { renderConProviders } from '../../test/utils';
import { ConsejosDeLaClinica, ProductosDeLaClinica } from './AdelantosClinica';

vi.mock('../../services/productoService');
vi.mock('../../services/recomendacionService');

const meta = { total: 1, pagina: 1, limite: 3, paginas: 1 };
const CONSEJO = { id: 'r1', especie: 'PERRO', especieNombre: 'Perro', categoria: 'CUIDADO', categoriaNombre: 'Cuidado', titulo: 'Paseos diarios', contenido: 'Dos paseos al día.' };
const PRODUCTO = { id: 'p1', nombre: 'Collar', precio: 25.5, categoriaNombre: 'Accesorios', imagenUrl: null };

beforeEach(() => {
  vi.mocked(listarRecomendacionesPublicas).mockResolvedValue({ data: [CONSEJO], meta });
  vi.mocked(listarProductosPublicos).mockResolvedValue({ data: [PRODUCTO], meta });
});

describe.each(['CLASICA', 'EDITORIAL', 'MOSAICO'])('adelantos de la clínica (%s)', (variante) => {
  it('muestra tres consejos como máximo, con enlace a la sección completa de la clínica', async () => {
    renderConProviders(<ConsejosDeLaClinica clinicaId="c1" slug="patitas-felices" variante={variante} />);
    expect(await screen.findByText('Paseos diarios')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver todas las recomendaciones/ })).toHaveAttribute('href', '/c/patitas-felices/consejos');
    expect(vi.mocked(listarRecomendacionesPublicas).mock.calls[0][1]).toEqual({ limite: 3 });
  });

  it('muestra los productos con su precio y enlaza a la tienda de la clínica', async () => {
    renderConProviders(<ProductosDeLaClinica clinicaId="c1" slug="patitas-felices" variante={variante} />);
    expect(await screen.findByText('Collar')).toBeInTheDocument();
    expect(screen.getByText(/25[.,]50/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Ver todos los productos/ })).toHaveAttribute('href', '/c/patitas-felices/tienda');
  });

  it('sin datos no pinta nada (la ficha no deja huecos)', async () => {
    vi.mocked(listarRecomendacionesPublicas).mockResolvedValue({ data: [], meta: { ...meta, total: 0 } });
    vi.mocked(listarProductosPublicos).mockRejectedValue(new Error('falla'));
    const { container } = renderConProviders(
      <>
        <ConsejosDeLaClinica clinicaId="c1" slug="x" variante={variante} />
        <ProductosDeLaClinica clinicaId="c1" slug="x" variante={variante} />
      </>,
    );
    await vi.waitFor(() => expect(vi.mocked(listarProductosPublicos)).toHaveBeenCalled());
    expect(container.querySelector('section')).toBeNull();
  });
});
