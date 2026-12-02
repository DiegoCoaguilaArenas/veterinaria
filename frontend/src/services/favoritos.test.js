import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import * as favoritoService from './favoritoService';

let mock;
const CLINICA = '9b2f6c3a-1d4e-4a8b-8c11-5e7f0a1b2c3d';
beforeEach(() => {
  mock = new MockAdapter(api);
});
afterEach(() => mock.restore());

const ultima = () => mock.history[mock.history.length - 1];

describe('favoritoService', () => {
  it('listarFavoritos: GET /favoritos -> lista de clínicas (sin parámetros: el cliente sale del token)', async () => {
    mock.onGet('/favoritos').reply(200, { success: true, data: [{ id: CLINICA }], message: 'OK' });
    expect(await favoritoService.listarFavoritos()).toEqual([{ id: CLINICA }]);
    expect(ultima().params).toBeUndefined();
  });

  it('listarFavoritos acepta { signal } para cancelar', async () => {
    mock.onGet('/favoritos').reply(200, { success: true, data: [], message: 'OK' });
    const controlador = new AbortController();
    await favoritoService.listarFavoritos({ signal: controlador.signal });
    expect(ultima().signal).toBe(controlador.signal);
  });

  it('agregarFavorito: POST /favoritos/:clinicaId sin cuerpo -> la clínica', async () => {
    mock.onPost(`/favoritos/${CLINICA}`).reply(200, { success: true, data: { id: CLINICA, nombre: 'Patitas' }, message: 'OK' });
    expect(await favoritoService.agregarFavorito(CLINICA)).toEqual({ id: CLINICA, nombre: 'Patitas' });
    expect(ultima().data).toBeUndefined();
  });

  it('quitarFavorito: DELETE /favoritos/:clinicaId (204 sin cuerpo)', async () => {
    mock.onDelete(`/favoritos/${CLINICA}`).reply(204);
    await expect(favoritoService.quitarFavorito(CLINICA)).resolves.toBeUndefined();
    expect(ultima().method).toBe('delete');
  });
});
