import MockAdapter from 'axios-mock-adapter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import api from './api';
import { enviarMensaje, obtenerBienvenida } from './chatService';

let mock;

const RESPUESTA = {
  intencion: 'saludo',
  texto: '¡Hola!',
  sugerencias: ['¿Qué servicios ofrecen?'],
  acciones: [{ etiqueta: 'Reservar', ruta: '/c/patitas-felices/reservar' }],
  clinica: { slug: 'patitas-felices', nombre: 'Patitas Felices' },
};
const envelope = [200, { success: true, message: 'ok', data: RESPUESTA }];
const ultima = () => mock.history[mock.history.length - 1];

beforeEach(() => {
  mock = new MockAdapter(api);
});

afterEach(() => {
  mock.restore();
});

describe('obtenerBienvenida', () => {
  it('GET /chatbot/bienvenida con clinicaSlug como query y devuelve data', async () => {
    mock.onGet('/chatbot/bienvenida').reply(...envelope);
    expect(await obtenerBienvenida('patitas-felices')).toEqual(RESPUESTA);
    expect(ultima().method).toBe('get');
    expect(ultima().url).toBe('/chatbot/bienvenida');
    expect(ultima().params).toEqual({ clinicaSlug: 'patitas-felices' });
  });

  it('sin clinicaSlug no envía query', async () => {
    mock.onGet('/chatbot/bienvenida').reply(...envelope);
    await obtenerBienvenida();
    expect(ultima().params).toBeUndefined();
    await obtenerBienvenida(null);
    expect(ultima().params).toBeUndefined();
  });

  it('pasa `config` (p. ej. signal) a axios', async () => {
    mock.onGet('/chatbot/bienvenida').reply(...envelope);
    const controller = new AbortController();
    await obtenerBienvenida(undefined, { signal: controller.signal });
    expect(ultima().signal).toBe(controller.signal);
  });
});

describe('enviarMensaje', () => {
  it('POST /chatbot/mensajes con { texto, clinicaSlug } y devuelve data', async () => {
    mock.onPost('/chatbot/mensajes').reply(...envelope);
    expect(await enviarMensaje({ texto: 'hola', clinicaSlug: 'patitas-felices' })).toEqual(RESPUESTA);
    expect(ultima().method).toBe('post');
    expect(ultima().url).toBe('/chatbot/mensajes');
    expect(JSON.parse(ultima().data)).toEqual({ texto: 'hola', clinicaSlug: 'patitas-felices' });
  });

  it('sin clinicaSlug el cuerpo solo lleva el texto (el backend es strict)', async () => {
    mock.onPost('/chatbot/mensajes').reply(...envelope);
    await enviarMensaje({ texto: 'hola', clinicaSlug: undefined });
    expect(JSON.parse(ultima().data)).toEqual({ texto: 'hola' });
    await enviarMensaje({ texto: 'hola', clinicaSlug: '' });
    expect(JSON.parse(ultima().data)).toEqual({ texto: 'hola' });
  });

  it('propaga el error de axios (429 con reintentarEnSeg)', async () => {
    mock
      .onPost('/chatbot/mensajes')
      .reply(429, { success: false, message: 'x', error: { code: 'DEMASIADOS_MENSAJES', details: { reintentarEnSeg: 30 } } });
    await expect(enviarMensaje({ texto: 'hola' })).rejects.toMatchObject({ response: { status: 429 } });
  });
});
