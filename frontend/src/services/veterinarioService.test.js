import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import * as veterinarioService from './veterinarioService';

let mock;
const ID = '3f1d1e1c-8d0e-4f6e-9d57-0d7c4f2b9a11';
const VET = { id: ID, nombre: 'Ana Vet', email: 'ana@vet.test', telefono: null, rol: 'VETERINARIO', activo: true };

beforeEach(() => {
  mock = new MockAdapter(api);
});
afterEach(() => {
  mock.restore();
});

const ultima = () => mock.history[mock.history.length - 1];
const cuerpo = () => JSON.parse(ultima().data);

describe('veterinarioService', () => {
  it('listarVeterinarios: GET /veterinarios -> { data, meta }', async () => {
    mock.onGet('/veterinarios').reply(200, { success: true, data: [VET], meta: { total: 1 } });
    const r = await veterinarioService.listarVeterinarios();
    expect(r).toEqual({ data: [VET], meta: { total: 1 } });
    expect(ultima().method).toBe('get');
  });

  it('listarVeterinarios: acepta { signal } en config', async () => {
    mock.onGet('/veterinarios').reply(200, { success: true, data: [], meta: { total: 0 } });
    const controller = new AbortController();
    await veterinarioService.listarVeterinarios({ signal: controller.signal });
    expect(ultima().signal).toBe(controller.signal);
  });

  it('obtenerVeterinario: GET /veterinarios/:id -> data', async () => {
    mock.onGet(`/veterinarios/${ID}`).reply(200, { success: true, data: VET });
    expect(await veterinarioService.obtenerVeterinario(ID)).toEqual(VET);
  });

  it('crearVeterinario: POST /veterinarios con el cuerpo tal cual', async () => {
    mock.onPost('/veterinarios').reply(201, { success: true, data: VET });
    const payload = { nombre: 'Ana Vet', email: 'ana@vet.test', password: 'Demo1234', telefono: '999111222' };
    expect(await veterinarioService.crearVeterinario(payload)).toEqual(VET);
    expect(ultima().method).toBe('post');
    expect(cuerpo()).toEqual(payload);
  });

  it('actualizarVeterinario: PUT /veterinarios/:id con el cuerpo tal cual', async () => {
    mock.onPut(`/veterinarios/${ID}`).reply(200, { success: true, data: VET });
    const payload = { nombre: 'Ana Vet', email: 'ana@vet.test', telefono: null };
    expect(await veterinarioService.actualizarVeterinario(ID, payload)).toEqual(VET);
    expect(ultima().method).toBe('put');
    expect(cuerpo()).toEqual(payload);
  });

  it('cambiarEstadoVeterinario: PATCH /veterinarios/:id/estado con { activo }', async () => {
    mock.onPatch(`/veterinarios/${ID}/estado`).reply(200, { success: true, data: { ...VET, activo: false } });
    const r = await veterinarioService.cambiarEstadoVeterinario(ID, false);
    expect(r.activo).toBe(false);
    expect(ultima().method).toBe('patch');
    expect(cuerpo()).toEqual({ activo: false });
  });
});
