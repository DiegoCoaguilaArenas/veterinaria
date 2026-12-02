import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import * as servicio from './recomendacionService';

let mock;
const ID = '3c8e5a14-7b92-4d06-a1f3-9e2d4b7c6a58';
const REC = { id: ID, especie: 'PERRO', categoria: 'CUIDADO', titulo: 'Paseos', contenido: 'Dos paseos al día.', activa: true };
const META = { total: 1, pagina: 1, limite: 10, paginas: 1 };

beforeEach(() => {
  mock = new MockAdapter(api);
});
afterEach(() => {
  mock.restore();
});

const ultima = () => mock.history[mock.history.length - 1];
const cuerpo = () => JSON.parse(ultima().data);

describe('recomendacionService', () => {
  it('listarRecomendaciones: GET /recomendaciones con los filtros como query -> { data, meta }', async () => {
    mock.onGet('/recomendaciones').reply(200, { success: true, data: [REC], meta: META });
    const r = await servicio.listarRecomendaciones({ especie: 'PERRO', activa: false, mias: true, pagina: 2, limite: 10 });
    expect(r).toEqual({ data: [REC], meta: META });
    expect(ultima().method).toBe('get');
    expect(ultima().params).toEqual({ especie: 'PERRO', activa: false, mias: true, pagina: 2, limite: 10 });
  });

  it('listarRecomendaciones: acepta { signal } y funciona sin parámetros', async () => {
    mock.onGet('/recomendaciones').reply(200, { success: true, data: [], meta: { ...META, total: 0 } });
    const controller = new AbortController();
    await servicio.listarRecomendaciones({}, { signal: controller.signal });
    expect(ultima().signal).toBe(controller.signal);
    await servicio.listarRecomendaciones();
    expect(mock.history.get).toHaveLength(2);
  });

  it('crearRecomendacion: POST /recomendaciones con el cuerpo y devuelve la recomendación', async () => {
    mock.onPost('/recomendaciones').reply(201, { success: true, data: REC, message: 'Recomendación creada' });
    const creada = await servicio.crearRecomendacion({ especie: 'PERRO', categoria: 'CUIDADO', titulo: 'Paseos', contenido: 'Dos paseos al día.' });
    expect(creada).toEqual(REC);
    expect(cuerpo()).toEqual({ especie: 'PERRO', categoria: 'CUIDADO', titulo: 'Paseos', contenido: 'Dos paseos al día.' });
  });

  it('actualizarRecomendacion: PATCH /recomendaciones/:id solo con los cambios', async () => {
    mock.onPatch(`/recomendaciones/${ID}`).reply(200, { success: true, data: { ...REC, activa: false } });
    const r = await servicio.actualizarRecomendacion(ID, { activa: false });
    expect(r.activa).toBe(false);
    expect(ultima().method).toBe('patch');
    expect(cuerpo()).toEqual({ activa: false });
  });

  it('eliminarRecomendacion: DELETE /recomendaciones/:id (204 sin cuerpo)', async () => {
    mock.onDelete(`/recomendaciones/${ID}`).reply(204);
    await expect(servicio.eliminarRecomendacion(ID)).resolves.toBeUndefined();
    expect(ultima().method).toBe('delete');
  });

  it('listarRecomendacionesPublicas: ruta pública de la clínica con los filtros y sin token', async () => {
    mock.onGet('/public/clinicas/c1/recomendaciones').reply(200, { success: true, data: [REC], meta: META });
    const r = await servicio.listarRecomendacionesPublicas('c1', { especie: 'GATO', categoria: 'LIMPIEZA', pagina: 1, limite: 12 });
    expect(r).toEqual({ data: [REC], meta: META });
    expect(ultima().params).toEqual({ especie: 'GATO', categoria: 'LIMPIEZA', pagina: 1, limite: 12 });
  });

  it('propaga los errores de la API', async () => {
    mock.onPatch(`/recomendaciones/${ID}`).reply(403, { success: false, message: 'ajena', error: { code: 'RECOMENDACION_AJENA' } });
    await expect(servicio.actualizarRecomendacion(ID, { activa: true })).rejects.toMatchObject({ response: { status: 403 } });
  });
});
