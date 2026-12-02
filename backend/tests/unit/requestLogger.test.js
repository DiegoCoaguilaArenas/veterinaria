'use strict';

// Piezas del registro de peticiones (middlewares/requestLogger.js). El comportamiento sobre la app completa (líneas reales,
// datos sensibles, niveles) está en tests/integration/logs.http.test.js.

const {
  generarIdPeticion,
  nivelDeEstado,
  rutaSinQuery,
  mensajeExito,
  mensajeError,
  objetoDeError,
  esHealthcheck,
} = require('../../src/middlewares/requestLogger');

describe('generarIdPeticion', () => {
  const resMock = () => ({ setHeader: jest.fn() });

  it('genera un UUID si no llega X-Request-Id y lo devuelve en la respuesta', () => {
    const res = resMock();
    const id = generarIdPeticion({ headers: {} }, res);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(res.setHeader).toHaveBeenCalledWith('X-Request-Id', id);
  });

  it.each(['abc-123', 'a'.repeat(64), 'trace_1.2-3'])('acepta el id entrante seguro %s', (entrante) => {
    expect(generarIdPeticion({ headers: { 'x-request-id': entrante } }, resMock())).toBe(entrante);
  });

  it.each([
    ['vacío', ''],
    ['demasiado largo', 'a'.repeat(65)],
    ['con salto de línea (inyección en logs)', 'abc\n{"level":60}'],
    ['con espacios', 'a b'],
    ['no es un texto (cabecera repetida)', ['a', 'b']],
  ])('descarta el id entrante %s', (_nombre, entrante) => {
    const id = generarIdPeticion({ headers: { 'x-request-id': entrante } }, resMock());
    expect(id).not.toBe(entrante);
    expect(id).toHaveLength(36);
  });
});

describe('nivelDeEstado', () => {
  it.each([
    [200, undefined, 'info'],
    [201, undefined, 'info'],
    [302, undefined, 'info'],
    [400, undefined, 'warn'],
    [401, undefined, 'warn'],
    [404, undefined, 'warn'],
    [429, undefined, 'warn'],
    [499, undefined, 'warn'],
    [500, undefined, 'error'],
    [503, undefined, 'error'],
    [200, new Error('x'), 'error'],
    [404, new Error('x'), 'error'],
  ])('estado %i con error %p -> %s', (statusCode, err, nivel) => {
    expect(nivelDeEstado({}, { statusCode }, err)).toBe(nivel);
  });
});

describe('mensajes y ruta', () => {
  it('rutaSinQuery usa originalUrl (con el prefijo /api) y quita la query', () => {
    expect(rutaSinQuery({ originalUrl: '/api/x?token=abc', url: '/x?token=abc' })).toBe('/api/x');
    expect(rutaSinQuery({ url: '/x?a=1' })).toBe('/x');
    expect(rutaSinQuery({ originalUrl: '/api/y' })).toBe('/api/y');
  });

  it('mensajeExito: método, ruta sin query, estado y duración redondeada', () => {
    expect(mensajeExito({ method: 'GET', originalUrl: '/api/x?token=abc' }, { statusCode: 200 }, 12.6)).toBe('GET /api/x 200 13ms');
  });

  it('mensajeError: método, ruta sin query y estado', () => {
    expect(mensajeError({ method: 'POST', url: '/api/x?p=1' }, { statusCode: 500 })).toBe('POST /api/x 500 (error)');
  });
});

describe('objetoDeError', () => {
  const res = { statusCode: 500 };

  it('descarta el error inventado por pino-http ("failed with status code 500")', () => {
    const valores = { res, err: new Error('failed with status code 500'), responseTime: 4 };
    expect(objetoDeError({}, res, valores.err, valores)).toEqual({ res, responseTime: 4 });
  });

  it('conserva un error real (p. ej. fallo al escribir la respuesta)', () => {
    const real = new Error('write EPIPE');
    const valores = { res, err: real, responseTime: 4 };
    expect(objetoDeError({}, res, real, valores)).toBe(valores);
  });

  it('un error "failed with status code N" de OTRO estado tampoco se descarta', () => {
    const otro = new Error('failed with status code 502');
    const valores = { res, err: otro };
    expect(objetoDeError({}, res, otro, valores)).toBe(valores);
  });
});

describe('esHealthcheck', () => {
  it.each([
    [{ originalUrl: '/api/health' }, true],
    [{ url: '/api/health' }, true],
    [{ originalUrl: '/api/health?x=1' }, false],
    [{ originalUrl: '/api/healthz' }, false],
    [{ originalUrl: '/api/servicios' }, false],
  ])('%j -> %p', (req, esperado) => {
    expect(esHealthcheck(req)).toBe(esperado);
  });
});
