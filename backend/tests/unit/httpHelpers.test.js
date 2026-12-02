'use strict';

// Los helpers de aserción HTTP (tests/helpers/http.js) no deben ser triviales: se comprueba que
// FALLAN cuando la respuesta no cumple el contrato (con respuestas simuladas, sin app ni BD).

const { esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');

const respuesta = (status, body, text = JSON.stringify(body)) => ({ status, body, text });
const exito = (data = { id: 1 }, extra = {}) => ({ success: true, data, message: 'OK', ...extra });
const fallo = (code = 'X', extra = {}) => ({ success: false, message: 'mal', error: { code, ...extra } });

describe('esperarExito', () => {
  it('devuelve body.data (también null y arreglos vacíos) con el status esperado', () => {
    expect(esperarExito(respuesta(200, exito({ id: 7 })))).toEqual({ id: 7 });
    expect(esperarExito(respuesta(201, exito(null)), 201)).toBeNull();
    expect(esperarExito(respuesta(200, exito([])))).toEqual([]);
  });

  it('204: comprueba que no haya cuerpo y devuelve undefined', () => {
    expect(esperarExito(respuesta(204, {}, ''), 204)).toBeUndefined();
    expect(() => esperarExito(respuesta(204, {}, '{"x":1}'), 204)).toThrow();
  });

  it.each([
    ['status distinto del esperado', respuesta(201, exito()), 200],
    ['success distinto de true', respuesta(200, { ...exito(), success: false }), 200],
    ['sin la clave data', respuesta(200, { success: true, message: 'OK' }), 200],
    ['message que no es texto', respuesta(200, { success: true, data: 1, message: 5 }), 200],
    ['sin message', respuesta(200, { success: true, data: 1 }), 200],
  ])('falla: %s', (_nombre, res, status) => {
    expect(() => esperarExito(res, status)).toThrow();
  });

  it('el mensaje de fallo por status incluye el cuerpo de la respuesta (para diagnosticar)', () => {
    expect(() => esperarExito(respuesta(409, fallo('HORARIO_NO_DISPONIBLE')))).toThrow(/HORARIO_NO_DISPONIBLE/);
  });
});

describe('esperarError', () => {
  it('devuelve body.error cuando status, success, message y code coinciden', () => {
    const error = esperarError(respuesta(409, fallo('HORARIO_NO_DISPONIBLE', { details: [1] })), 409, 'HORARIO_NO_DISPONIBLE');
    expect(error).toEqual({ code: 'HORARIO_NO_DISPONIBLE', details: [1] });
  });

  it.each([
    ['status distinto', respuesta(400, fallo('X')), 409, 'X'],
    ['code distinto', respuesta(409, fallo('OTRO')), 409, 'X'],
    ['success true', respuesta(409, { ...fallo('X'), success: true }), 409, 'X'],
    ['sin message', respuesta(409, { success: false, error: { code: 'X' } }), 409, 'X'],
    ['sin error', respuesta(409, { success: false, message: 'm' }), 409, 'X'],
    ['respuesta de éxito', respuesta(200, exito()), 409, 'X'],
    ['se filtra un stack', respuesta(500, fallo('ERROR_INTERNO', { details: { stack: 'Error: x\n at f (a.js:1)' } })), 500, 'ERROR_INTERNO'],
  ])('falla: %s', (_nombre, res, status, code) => {
    expect(() => esperarError(res, status, code)).toThrow();
  });
});

describe('noFiltraPassword', () => {
  it('pasa con una respuesta limpia', () => {
    expect(() => noFiltraPassword(respuesta(200, exito({ email: 'a@b.pe' })))).not.toThrow();
  });

  it.each([
    ['el campo "password"', '{"success":true,"data":{"password":"x"}}'],
    ['un hash bcrypt $2b$', '{"data":{"clave":"$2b$04$abcdefghijklmnopqrstuv"}}'],
    ['un hash bcrypt $2a$', '{"data":"$2a$10$xyz"}'],
    ['un hash bcrypt $2y$', '{"data":"$2y$10$xyz"}'],
  ])('falla si la respuesta contiene %s', (_nombre, texto) => {
    expect(() => noFiltraPassword({ text: texto })).toThrow();
  });
});
