import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import * as historiaService from './historiaService';

let mock;
const CITA = '3f1d1e1c-8d0e-4f6e-9d57-0d7c4f2b9a11';
const MASCOTA = '7b0c2f5a-1a3e-4c55-8d2e-5a6f0c9d1e22';
const HISTORIA = {
  id: 'h1',
  citaId: CITA,
  diagnostico: 'Otitis leve',
  receta: null,
  observaciones: null,
  createdAt: '2026-11-18T15:00:00.000Z',
  updatedAt: '2026-11-18T15:00:00.000Z',
  editableHasta: '2026-11-21T15:00:00.000Z',
};

beforeEach(() => {
  mock = new MockAdapter(api);
});
afterEach(() => {
  mock.restore();
});

const ultima = () => mock.history[mock.history.length - 1];
const cuerpo = () => JSON.parse(ultima().data);

describe('historiaService', () => {
  it('obtenerHistoria: GET /citas/:id/historia -> data', async () => {
    mock.onGet(`/citas/${CITA}/historia`).reply(200, { success: true, data: HISTORIA });
    expect(await historiaService.obtenerHistoria(CITA)).toEqual(HISTORIA);
    expect(ultima().method).toBe('get');
  });

  it('obtenerHistoria: el 404 HISTORIA_NO_ENCONTRADA se propaga como error', async () => {
    mock.onGet(`/citas/${CITA}/historia`).reply(404, {
      success: false,
      message: 'La cita no tiene historia clínica',
      error: { code: 'HISTORIA_NO_ENCONTRADA' },
    });
    await expect(historiaService.obtenerHistoria(CITA)).rejects.toMatchObject({ response: { status: 404 } });
  });

  it('obtenerHistoria: acepta { signal } en config', async () => {
    mock.onGet(`/citas/${CITA}/historia`).reply(200, { success: true, data: HISTORIA });
    const controller = new AbortController();
    await historiaService.obtenerHistoria(CITA, { signal: controller.signal });
    expect(ultima().signal).toBe(controller.signal);
  });

  it('crearHistoria: POST /citas/:id/historia con el cuerpo', async () => {
    mock.onPost(`/citas/${CITA}/historia`).reply(201, { success: true, data: HISTORIA });
    const payload = { diagnostico: 'Otitis leve', receta: 'Gotas', observaciones: null };
    expect(await historiaService.crearHistoria(CITA, payload)).toEqual(HISTORIA);
    expect(ultima().method).toBe('post');
    expect(cuerpo()).toEqual(payload);
  });

  it('actualizarHistoria: PUT /citas/:id/historia con el cuerpo', async () => {
    mock.onPut(`/citas/${CITA}/historia`).reply(200, { success: true, data: HISTORIA });
    const payload = { diagnostico: 'Otitis leve', receta: null, observaciones: null };
    expect(await historiaService.actualizarHistoria(CITA, payload)).toEqual(HISTORIA);
    expect(ultima().method).toBe('put');
    expect(cuerpo()).toEqual(payload);
  });

  it('historialMascota: GET /mascotas/:id/historial -> { data, meta }', async () => {
    mock.onGet(`/mascotas/${MASCOTA}/historial`).reply(200, {
      success: true,
      data: [{ ...HISTORIA, cita: { id: CITA } }],
      meta: { total: 1 },
    });
    const r = await historiaService.historialMascota(MASCOTA);
    expect(r.meta).toEqual({ total: 1 });
    expect(r.data).toHaveLength(1);
    expect(ultima().method).toBe('get');
  });
});
