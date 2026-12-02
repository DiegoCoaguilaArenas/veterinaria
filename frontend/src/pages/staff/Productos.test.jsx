import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarProductos } from '../../services/productoService';
import { pagina, producto } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Productos from './Productos';

vi.mock('../../services/productoService');

beforeEach(() => {
  vi.mocked(listarProductos).mockReset().mockResolvedValue(pagina([producto('a', { nombre: 'Collar' })]));
});

describe('Productos (panel)', () => {
  it('el administrador gestiona: título, descripción y «Nuevo producto»', async () => {
    renderConProviders(<Productos />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });
    expect(screen.getByRole('heading', { level: 1, name: 'Productos' })).toBeInTheDocument();
    expect(screen.getByText(/precio, stock e imagen/)).toBeInTheDocument();
    expect(await screen.findByText('Collar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo producto' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar Collar' })).toBeInTheDocument();
  });

  it('el veterinario solo consulta', async () => {
    renderConProviders(<Productos />, { usuario: usuarioDePrueba('VETERINARIO') });
    expect(screen.getByText(/solo lectura/)).toBeInTheDocument();
    expect(await screen.findByText('Collar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo producto' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar Collar' })).not.toBeInTheDocument();
  });
});
