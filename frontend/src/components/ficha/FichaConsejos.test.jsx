import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTenant } from '../../context/TenantProvider';
import { listarRecomendacionesPublicas } from '../../services/recomendacionService';
import { consejo } from '../../test/recomendaciones';
import { pagina } from '../../test/tienda';
import { renderConProviders } from '../../test/utils';
import FichaConsejos from './FichaConsejos';

vi.mock('../../services/recomendacionService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

const CLINICA = { id: 'clinica-1', nombre: 'Patitas Felices', slug: 'patitas-felices', logoUrl: null };

function montar(plantilla) {
  vi.mocked(useTenant).mockReturnValue({ clinica: { ...CLINICA, plantilla }, loading: false, error: null });
  return renderConProviders(
    <Routes>
      <Route path="/c/:slug/consejos" element={<FichaConsejos />} />
    </Routes>,
    { ruta: '/c/patitas-felices/consejos' },
  );
}

beforeEach(() => {
  vi.mocked(listarRecomendacionesPublicas).mockReset().mockResolvedValue(pagina([consejo('a', { titulo: 'Paseos diarios' })]));
});

describe('FichaConsejos', () => {
  it.each([undefined, 'CLASICA', 'EDITORIAL', 'MOSAICO'])(
    'con la plantilla %s: un solo h1, pestañas con «Consejos» activa, aviso y los consejos de ESA clínica',
    async (plantilla) => {
      montar(plantilla);

      expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
      expect(screen.getByRole('heading', { level: 1, name: 'Patitas Felices' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Recomendaciones' })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: 'Inicio' })).toHaveAttribute('href', '/c/patitas-felices');
      expect(screen.getByRole('heading', { level: 2, name: 'Consejos de Patitas Felices' })).toBeInTheDocument();
      expect(screen.getByText(/no reemplaza una consulta veterinaria/)).toBeInTheDocument();
      expect(await screen.findByRole('heading', { level: 3, name: 'Paseos diarios' })).toBeInTheDocument();
      expect(listarRecomendacionesPublicas).toHaveBeenCalledWith('clinica-1', expect.any(Object), expect.anything());
    },
  );

  it('las demás pestañas enlazan a Tienda y Adopción de la misma clínica', async () => {
    montar('CLASICA');
    await screen.findByText('Paseos diarios');
    expect(screen.getByRole('link', { name: 'Productos' })).toHaveAttribute('href', '/c/patitas-felices/tienda');
    expect(screen.getByRole('link', { name: 'Adopción' })).toHaveAttribute('href', '/c/patitas-felices/adopcion');
  });
});
