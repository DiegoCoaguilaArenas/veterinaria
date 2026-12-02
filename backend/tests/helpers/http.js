'use strict';

const request = require('supertest');

/**
 * Cliente HTTP de pruebas: supertest sobre la app Express (sin abrir puertos fijos).
 * El test debe haber hecho antes el jest.mock de '../../src/config/prisma' (fake de BD).
 *
 *   const res = await api().get('/api/servicios').set('Authorization', bearer(esc.usuarios.adminA));
 */
function api() {
  return request(require('../../src/app'));
}

// Si el status no coincide, el mensaje del fallo incluye el cuerpo de la respuesta (diagnóstico rápido).
function exigirStatus(res, status) {
  if (res.status !== status) {
    throw new Error(`Se esperaba HTTP ${status} y llegó ${res.status}. Cuerpo: ${String(res.text).slice(0, 600)}`);
  }
}

/**
 * Respuesta de éxito: comprueba status (200 por defecto), success:true, 'data' presente y message
 * de texto. Devuelve body.data. Para 204 comprueba que no haya cuerpo y devuelve undefined.
 */
function esperarExito(res, status = 200) {
  exigirStatus(res, status);
  if (status === 204) {
    expect(res.text).toBe('');
    return undefined;
  }
  expect(res.body.success).toBe(true);
  expect('data' in res.body).toBe(true);
  expect(typeof res.body.message).toBe('string');
  return res.body.data;
}

/**
 * Respuesta de error: comprueba status, success:false, message de texto y error.code. Además
 * verifica que no se filtre ningún stack. Devuelve body.error ({ code, details? }).
 */
function esperarError(res, status, code) {
  exigirStatus(res, status);
  expect(res.body.success).toBe(false);
  expect(typeof res.body.message).toBe('string');
  expect(res.body.error).toEqual(expect.objectContaining({ code }));
  expect(res.text).not.toContain('"stack"');
  return res.body.error;
}

/** La respuesta nunca debe contener el campo password ni un hash bcrypt. */
function noFiltraPassword(res) {
  expect(res.text).not.toContain('"password"');
  expect(res.text).not.toMatch(/\$2[aby]\$/);
}

module.exports = { api, esperarExito, esperarError, noFiltraPassword };
