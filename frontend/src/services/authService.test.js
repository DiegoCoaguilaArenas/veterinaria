import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import { cambiarPassword } from './authService';

let mock;

beforeEach(() => {
  mock = new MockAdapter(api);
});
afterEach(() => {
  mock.restore();
});

describe('authService.cambiarPassword', () => {
  it('PATCH /auth/password con { passwordActual, passwordNueva } y devuelve el usuario', async () => {
    mock.onPatch('/auth/password').reply(200, { success: true, data: { id: 'u1', rol: 'VETERINARIO' } });
    const r = await cambiarPassword({ passwordActual: 'Demo1234', passwordNueva: 'Nueva12345', extra: 'ignorado' });
    expect(r).toEqual({ id: 'u1', rol: 'VETERINARIO' });
    const peticion = mock.history[mock.history.length - 1];
    expect(peticion.method).toBe('patch');
    expect(JSON.parse(peticion.data)).toEqual({ passwordActual: 'Demo1234', passwordNueva: 'Nueva12345' });
  });

  it('un 400 de validación se propaga con sus details', async () => {
    mock.onPatch('/auth/password').reply(400, {
      success: false,
      message: 'Datos inválidos',
      error: {
        code: 'VALIDATION_ERROR',
        details: [{ campo: 'passwordActual', mensaje: 'La contraseña actual no es correcta' }],
      },
    });
    await expect(cambiarPassword({ passwordActual: 'x', passwordNueva: 'Nueva12345' })).rejects.toMatchObject({
      response: { status: 400 },
    });
  });
});
