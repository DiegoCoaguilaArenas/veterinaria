import { describe, expect, it } from 'vitest';
import { decodificarToken, expiracionMs, tokenExpirado } from './jwt';

const b64url = (obj) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(obj))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const crearToken = (payload) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.firma`;

describe('decodificarToken', () => {
  it('lee el payload base64url (incluye caracteres no ASCII)', () => {
    const token = crearToken({ sub: 'u1', rol: 'CLIENTE', nombre: 'María Quispe ñ', exp: 123 });
    expect(decodificarToken(token)).toMatchObject({ sub: 'u1', nombre: 'María Quispe ñ', exp: 123 });
  });

  it.each([[null], [undefined], [''], ['abc'], ['a.b'], ['a.%%%.c'], ['a.bm9fanNvbg.c'], [123]])(
    'devuelve null para %j',
    (valor) => {
      expect(decodificarToken(valor)).toBeNull();
    },
  );
});

describe('tokenExpirado', () => {
  const ahora = Date.UTC(2026, 10, 20, 12, 0, 0);

  it('false si exp es futuro', () => {
    expect(tokenExpirado(crearToken({ exp: ahora / 1000 + 60 }), ahora)).toBe(false);
  });

  it('true si exp ya pasó o es justo ahora', () => {
    expect(tokenExpirado(crearToken({ exp: ahora / 1000 - 1 }), ahora)).toBe(true);
    expect(tokenExpirado(crearToken({ exp: ahora / 1000 }), ahora)).toBe(true);
  });

  it('un token sin exp no caduca', () => {
    expect(tokenExpirado(crearToken({ sub: 'u1' }), ahora)).toBe(false);
  });

  it('un token ilegible o vacío se considera expirado', () => {
    expect(tokenExpirado('basura', ahora)).toBe(true);
    expect(tokenExpirado(null, ahora)).toBe(true);
  });

  it('usa el reloj actual por defecto', () => {
    expect(tokenExpirado(crearToken({ exp: Math.floor(Date.now() / 1000) + 3600 }))).toBe(false);
  });
});

describe('expiracionMs', () => {
  it('devuelve exp en milisegundos o null', () => {
    expect(expiracionMs(crearToken({ exp: 10 }))).toBe(10_000);
    expect(expiracionMs(crearToken({}))).toBeNull();
  });
});
