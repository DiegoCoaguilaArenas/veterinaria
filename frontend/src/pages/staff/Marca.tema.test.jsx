import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantProvider } from '../../context/TenantProvider';
import { actualizarMarca, listarEtiquetas, obtenerMiClinica } from '../../services/clinicaService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import Marca from './Marca';

// Con el TenantProvider real: la marca guardada solo llega al documento tras guardar (`actualizarClinica`).
vi.mock('../../services/clinicaService');

const CLINICA = {
  id: 'clinica-1',
  nombre: 'Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Primavera 123, Lima',
  telefono: '999111222',
  logoUrl: null,
  logoArchivoUrl: null,
  plantilla: 'CLASICA',
  especialidades: [],
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
};

const variable = (nombre) => document.documentElement.style.getPropertyValue(nombre);

beforeEach(() => {
  vi.mocked(obtenerMiClinica).mockReset().mockResolvedValue(CLINICA);
  vi.mocked(actualizarMarca).mockReset();
  vi.mocked(listarEtiquetas).mockReset().mockResolvedValue([]);
});

describe('Marca con el TenantProvider real', () => {
  it('la vista previa no toca el documento; guardar re-tematiza el panel al instante', async () => {
    vi.mocked(actualizarMarca).mockResolvedValue({ ...CLINICA, colorPrimario: '#1D4ED8' });
    const { user } = renderConProviders(
      <TenantProvider staff>
        <Marca />
      </TenantProvider>,
      { usuario: usuarioDePrueba('ADMIN_CLINICA') },
    );

    const campo = await screen.findByLabelText(/^Color primario/);
    // El formulario y el tema cargan por separado: se espera a que el tenant aplique la marca guardada.
    await waitFor(() => expect(variable('--color-primary')).toBe('15 118 110'));

    fireEvent.change(campo, { target: { value: '#1d4ed8' } });
    expect(variable('--color-primary')).toBe('15 118 110'); // el borrador no se aplica

    // El borrador no se aplica ni siquiera al pedir confirmación: solo tras confirmar y guardar.
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Guardar los cambios de la marca' });
    expect(variable('--color-primary')).toBe('15 118 110');
    await user.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(variable('--color-primary')).toBe('29 78 216'));
    expect(actualizarMarca).toHaveBeenCalledWith({ colorPrimario: '#1d4ed8' });
    // Sin cambios pendientes tras guardar.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled());
  });
});
