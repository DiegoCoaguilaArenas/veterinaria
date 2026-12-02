import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { listarAdopcionesPublicas } from '../../services/adopcionService';
import { tarjeta } from '../../test/adopcion';
import { pagina } from '../../test/tienda';
import { renderConProviders } from '../../test/utils';
import FichaAdopcion from './FichaAdopcion';

vi.mock('../../services/adopcionService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

const CLINICA = { id: 'clinica-1', nombre: 'Patitas Felices', slug: 'patitas-felices', logoUrl: null };

function montar(plantilla) {
  vi.mocked(useTenant).mockReturnValue({ clinica: { ...CLINICA, plantilla }, loading: false, error: null });
  return renderConProviders(
    <Routes>
      <Route path="/c/:slug/adopcion" element={<FichaAdopcion />} />
    </Routes>,
    { ruta: '/c/patitas-felices/adopcion' },
  );
}

beforeEach(() => {
  vi.mocked(listarAdopcionesPublicas).mockReset().mockResolvedValue(pagina([tarjeta('a', { nombre: 'Rocky' })]));
});

describe('FichaAdopcion', () => {
  it.each([undefined, 'CLASICA', 'EDITORIAL', 'MOSAICO'])('con la plantilla %s: un solo h1, pestañas y catálogo de ESA clínica', async (plantilla) => {
    montar(plantilla);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Patitas Felices' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Adopción' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { level: 2, name: 'Mascotas en adopción de Patitas Felices' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Rocky' })).toBeInTheDocument();
    expect(listarAdopcionesPublicas).toHaveBeenCalledWith(expect.objectContaining({ clinicaId: 'clinica-1' }), expect.anything());
  });

  it('dentro de la ficha de la clínica no repite el nombre de la clínica en cada tarjeta', async () => {
    montar('CLASICA');
    await screen.findByRole('link', { name: 'Rocky' });
    expect(screen.queryByText(/Patitas Felices ·/)).not.toBeInTheDocument();
  });
});
