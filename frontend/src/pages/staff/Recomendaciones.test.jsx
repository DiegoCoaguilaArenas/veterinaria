import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listarRecomendaciones } from '../../services/recomendacionService';
import { recomendacion } from '../../test/recomendaciones';
import { pagina } from '../../test/tienda';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Recomendaciones from './Recomendaciones';

vi.mock('../../services/recomendacionService');

beforeEach(() => {
  vi.mocked(listarRecomendaciones).mockReset().mockResolvedValue(pagina([recomendacion('a', { titulo: 'Paseos diarios' })]));
});

describe('Recomendaciones (panel)', () => {
  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('el %s ve el título, el aviso de que no reemplaza una consulta y la lista', async (rol) => {
    renderConProviders(<Recomendaciones />, { usuario: usuarioDePrueba(rol) });

    expect(screen.getByRole('heading', { level: 1, name: 'Recomendaciones' })).toBeInTheDocument();
    expect(screen.getByText(/no reemplaza una consulta veterinaria/)).toBeInTheDocument();
    expect(screen.getByText(/evita indicar medicamentos o dosis/)).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 3, name: 'Paseos diarios' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nueva recomendación' })).toBeInTheDocument();
  });

  it('fija el título del documento', async () => {
    renderConProviders(<Recomendaciones />, { usuario: usuarioDePrueba('VETERINARIO') });
    await screen.findByText('Paseos diarios');
    expect(document.title).toBe('Recomendaciones · Clinipet');
  });
});
