'use strict';

const jwt = require('jsonwebtoken');

/**
 * Firma un JWT HS256 con el payload que emite la app: { sub, rol, clinicaId, ...payload }.
 * (La app solo usa `sub`: rol y clínica se recargan siempre desde la BD. Por eso `payload` permite
 * falsificar rol/clínica en el token y comprobar que se ignoran.)
 *
 *   tokenDe(usuario)                                  token válido 1 h
 *   tokenDe(usuario, { expiresIn: '5m' })             otra caducidad (string de jsonwebtoken o segundos)
 *   tokenDe(usuario, { expiresIn: null })             sin caducidad
 *   tokenDe(usuario, { secret: 'otro-secreto-123456' })   firma errónea
 *   tokenDe(usuario, { payload: { sub: 'no-uuid' } })     sobrescribe campos del payload
 *
 * OJO con el reloj: `iat`/`exp` salen del reloj ACTUAL (real o congelado). Firma el token dentro
 * del test, después de congelar/mover el reloj (ver helpers/reloj.js).
 */
function tokenDe(usuario, { expiresIn = '1h', secret = process.env.JWT_SECRET, payload = {} } = {}) {
  const opciones = { algorithm: 'HS256' };
  if (expiresIn !== null) opciones.expiresIn = expiresIn;
  return jwt.sign(
    { sub: usuario.id, rol: usuario.rol, clinicaId: usuario.clinicaId ?? null, ...payload },
    secret,
    opciones
  );
}

/** Valor listo para la cabecera Authorization: 'Bearer <token>'. */
function bearer(usuario, opts) {
  return `Bearer ${tokenDe(usuario, opts)}`;
}

/** Token válido en firma pero ya expirado (expira 10 s antes de emitirse). */
function tokenExpirado(usuario) {
  return tokenDe(usuario, { expiresIn: -10 });
}

module.exports = { tokenDe, bearer, tokenExpirado };
