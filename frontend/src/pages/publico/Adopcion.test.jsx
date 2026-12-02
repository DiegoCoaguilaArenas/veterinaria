import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarAdopcionesPublicas } from '../../services/adopcionService';
import { tarjeta } from '../../test/adopcion';
import { pagina } from '../../test/tienda';
import { renderConProviders } from '../../test/utils';
import Adopcion from './Adopcion';

vi.mock('../../services/adopcionService');

beforeEach(() => {
  vi.mocked(listarAdopcionesPublicas).mockReset().mockResolvedValue(pagina([tarjeta('a', { nombre: 'Rocky' })]));
});

describe('Adopcion (catálogo público)', () => {
  it('título, descripción y el catálogo de todas las clínicas (sin clinicaId)', async () => {
    renderConProviders(<Adopcion />, { ruta: '/adopcion' });
    expect(screen.getByRole('heading', { level: 1, name: 'Adopta una mascota' })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Rocky' })).toHaveAttribute('href', '/adopcion/a');
    expect(listarAdopcionesPublicas).toHaveBeenCalledWith({ limite: 12, pagina: 1 }, expect.anything());
    expect(screen.getByRole('button', { name: 'Cerca de mí' })).toBeInTheDocument();
  });

  it('es público: se ve sin iniciar sesión', async () => {
    renderConProviders(<Adopcion />, { ruta: '/adopcion', usuario: null });
    expect(await screen.findByRole('list', { name: 'Mascotas en adopción' })).toBeInTheDocument();
  });
});
