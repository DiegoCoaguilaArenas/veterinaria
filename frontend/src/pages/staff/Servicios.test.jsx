import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarIconos, listarServicios } from '../../services/servicioService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Servicios from './Servicios';

vi.mock('../../services/servicioService');
vi.mock('../../services/clinicaService');

const SERVICIO = { id: 's1', nombre: 'Consulta general', descripcion: null, nombreIcono: 'Stethoscope', duracionMin: 30, precio: 60, activo: true };

beforeEach(() => {
  vi.mocked(listarServicios).mockReset().mockResolvedValue([SERVICIO]);
  vi.mocked(listarIconos).mockReset().mockResolvedValue(undefined);
});

describe('Servicios (página)', () => {
  it('el administrador puede editar el catálogo', async () => {
    renderConProviders(<Servicios />, { usuario: usuarioDePrueba('ADMIN_CLINICA') });

    expect(screen.getByRole('heading', { level: 1, name: 'Servicios' })).toBeInTheDocument();
    expect(await screen.findByText('Consulta general')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nuevo servicio' })).toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeInTheDocument();
  });

  it('el veterinario ve el catálogo en solo lectura', async () => {
    renderConProviders(<Servicios />, { usuario: usuarioDePrueba('VETERINARIO') });

    expect(await screen.findByText('Consulta general')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Nuevo servicio' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(screen.getByText('Activo')).toBeInTheDocument();
  });
});
