import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { cambiarPassword } from '../../services/authService';
import { renderConProviders, usuarioDePrueba } from '../../test/utils';
import CambiarPassword from './CambiarPassword';

vi.mock('../../services/authService');

describe('CambiarPassword (página)', () => {
  it.each(['ADMIN_CLINICA', 'VETERINARIO', 'CLIENTE'])('un %s ve el título y el formulario', (rol) => {
    renderConProviders(<CambiarPassword />, { usuario: usuarioDePrueba(rol) });
    expect(screen.getByRole('heading', { level: 1, name: 'Contraseña' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Cambiar contraseña' })).toBeInTheDocument();
    expect(document.title).toBe('Contraseña · Clinipet');
  });

  it('el envío llama al servicio con la contraseña actual y la nueva', async () => {
    vi.mocked(cambiarPassword).mockResolvedValue(usuarioDePrueba('CLIENTE'));
    const { user } = renderConProviders(<CambiarPassword />, { usuario: usuarioDePrueba('CLIENTE') });

    await user.type(screen.getByLabelText(/^Contraseña actual/), 'Demo1234');
    await user.type(screen.getByLabelText(/^Nueva contraseña/), 'Nueva1234');
    await user.type(screen.getByLabelText(/^Repite la nueva contraseña/), 'Nueva1234');
    await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Cambiar tu contraseña' });
    await user.click(within(dialogo).getByRole('button', { name: 'Cambiar contraseña' }));

    expect(cambiarPassword).toHaveBeenCalledWith({ passwordActual: 'Demo1234', passwordNueva: 'Nueva1234' });
    expect(await screen.findByText('Contraseña actualizada')).toBeInTheDocument();
  });
});
