import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CarritoProvider } from '../../context/CarritoProvider';
import { useTenant } from '../../context/TenantProvider';
import { listarProductosPublicos } from '../../services/productoService';
import { pagina, productoPublico } from '../../test/tienda';
import { renderConProviders } from '../../test/utils';
import FichaTienda from './FichaTienda';

vi.mock('../../services/productoService');
vi.mock('../../services/pedidoService');
vi.mock('../../context/TenantProvider', () => ({ useTenant: vi.fn() }));

const CLINICA = { id: 'clinica-1', nombre: 'Patitas Felices', slug: 'patitas-felices', logoUrl: null };

function montar(plantilla) {
  vi.mocked(useTenant).mockReturnValue({ clinica: { ...CLINICA, plantilla }, loading: false, error: null });
  return renderConProviders(
    <Routes>
      <Route
        path="/c/:slug/tienda"
        element={
          <CarritoProvider clinicaId={CLINICA.id}>
            <FichaTienda />
          </CarritoProvider>
        }
      />
    </Routes>,
    { ruta: '/c/patitas-felices/tienda' },
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
  vi.mocked(listarProductosPublicos).mockReset().mockResolvedValue(pagina([productoPublico('a')]));
});

describe('FichaTienda', () => {
  it.each([undefined, 'CLASICA', 'EDITORIAL', 'MOSAICO'])('con la plantilla %s: un solo h1 con el nombre, pestañas y catálogo', async (plantilla) => {
    montar(plantilla);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1, name: 'Patitas Felices' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Secciones de la clínica' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Productos' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByRole('list', { name: 'Productos' })).toBeInTheDocument();
  });

  it('pide el catálogo de la clínica del tenant (el id sale de la clínica, no de la URL)', async () => {
    montar('CLASICA');
    await screen.findByRole('list', { name: 'Productos' });
    expect(listarProductosPublicos).toHaveBeenCalledWith('clinica-1', expect.any(Object), expect.anything());
  });

  it('una plantilla desconocida cae a la clásica sin romper', async () => {
    montar('INVENTADA');
    expect(await screen.findByRole('list', { name: 'Productos' })).toBeInTheDocument();
  });
});
