import { screen, waitFor, within } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import api, { clearSession, getToken } from '../../services/api';
import { envelope, envelopeError, iniciarSesionGuardada, montarApp, simularApiBase, usuarioDePrueba } from './montarApp';

/*
 * Cambio de contraseña de punta a punta: AppRouter + AuthProvider + authService + cliente HTTP reales (red simulada).
 * Comprueba lo que motivó que el backend responda 400 y no 401 a una contraseña actual incorrecta: el interceptor
 * cierra la sesión ante cualquier 401, y aquí la sesión debe seguir viva.
 */

const mock = new MockAdapter(api);

beforeEach(() => {
  mock.reset();
  clearSession();
  simularApiBase(mock);
});

afterAll(() => mock.restore());

const detalle = (campo, mensaje) => ({
  success: false,
  message: 'Los datos enviados no son válidos',
  error: { code: 'VALIDATION_ERROR', details: [{ campo, mensaje }] },
});

async function rellenar(user, actual, nueva) {
  await user.type(await screen.findByLabelText(/^Contraseña actual/), actual);
  await user.type(screen.getByLabelText(/^Nueva contraseña/), nueva);
  await user.type(screen.getByLabelText(/^Repite la nueva contraseña/), nueva);
  await user.click(screen.getByRole('button', { name: 'Cambiar contraseña' }));
  // Confirmación previa al cambio.
  const dialogo = await screen.findByRole('dialog', { name: 'Cambiar tu contraseña' });
  await user.click(within(dialogo).getByRole('button', { name: 'Cambiar contraseña' }));
}

describe.each([
  ['CLIENTE', '/cuenta/password'],
  ['VETERINARIO', '/panel/password'],
  ['ADMIN_CLINICA', '/panel/password'],
])('cambio de contraseña como %s en %s', (rol, ruta) => {
  it('una contraseña actual incorrecta (400) se muestra bajo el campo y NO cierra la sesión', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba(rol));
    mock.onPatch('/auth/password').reply(400, detalle('passwordActual', 'La contraseña actual no es correcta'));
    const { user } = montarApp(ruta);

    await rellenar(user, 'Equivocada1', 'Nueva12345');

    expect(await screen.findByText('La contraseña actual no es correcta')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Contraseña actual/)).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('ubicacion')).toHaveTextContent(ruta);
    expect(getToken()).not.toBeNull();
  });

  it('un cambio correcto envía el Bearer y solo las dos contraseñas, avisa y vacía el formulario', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba(rol));
    mock.onPatch('/auth/password').reply(200, envelope(usuarioDePrueba(rol), { message: 'Contraseña actualizada' }));
    const { user } = montarApp(ruta);

    await rellenar(user, 'Demo1234', 'Nueva12345');

    expect(await screen.findByText('Contraseña actualizada')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Contraseña actual/)).toHaveValue(''));
    const [peticion] = mock.history.patch;
    expect(JSON.parse(peticion.data)).toEqual({ passwordActual: 'Demo1234', passwordNueva: 'Nueva12345' });
    expect(peticion.headers.Authorization).toBe(`Bearer ${getToken()}`);
    expect(getToken()).not.toBeNull();
  });
});

describe('cambio de contraseña: casos límite', () => {
  it('un 400 del servidor sobre passwordNueva se muestra bajo su campo y conserva la sesión', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('CLIENTE'));
    mock.onPatch('/auth/password').reply(400, detalle('passwordNueva', 'La nueva contraseña debe ser distinta de la actual'));
    const { user } = montarApp('/cuenta/password');

    await rellenar(user, 'Demo1234', 'Nueva12345');

    expect(await screen.findByText('La nueva contraseña debe ser distinta de la actual')).toBeInTheDocument();
    expect(getToken()).not.toBeNull();
  });

  it('si el token ya no vale (401), la sesión sí se cierra y se vuelve al login', async () => {
    iniciarSesionGuardada(mock, usuarioDePrueba('CLIENTE'));
    mock.onPatch('/auth/password').reply(401, envelopeError('TOKEN_INVALIDO', 'Token inválido'));
    const { user } = montarApp('/cuenta/password');

    await rellenar(user, 'Demo1234', 'Nueva12345');

    await waitFor(() => expect(screen.getByTestId('ubicacion')).toHaveTextContent('/login'));
    expect(getToken()).toBeNull();
  });
});
