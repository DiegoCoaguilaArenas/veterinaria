'use strict';

// Límites de intentos fallidos de /auth/* (configurables con LOGIN_MAX_INTENTOS y LOGIN_VENTANA_MS).
// La clave siempre incluye la IP del cliente (req.ip: depende de TRUST_PROXY, ver app.js) para que un atacante no
// bloquee a toda una red al fallar con un correo, y el correo para que no pueda probar muchas contraseñas desde una IP.

const env = require('../../config/env');
const { crearLimiteIntentos, correoNormalizado } = require('../../middlewares/limiteIntentos');

// El registro admite el triple de intentos fallidos que el login: sus fallos son 409 (correo repetido) o 400 de formato.
const MULTIPLICADOR_REGISTRO = 3;

const limiteLogin = crearLimiteIntentos({
  max: env.LOGIN_MAX_INTENTOS,
  ventanaMs: env.LOGIN_VENTANA_MS,
  claveDe: (req) => `login|${req.ip}|${correoNormalizado(req.body)}`,
});

const limiteRegistro = crearLimiteIntentos({
  max: env.LOGIN_MAX_INTENTOS * MULTIPLICADOR_REGISTRO,
  ventanaMs: env.LOGIN_VENTANA_MS,
  claveDe: (req) => `registro|${req.ip}|${correoNormalizado(req.body)}`,
});

// El cambio de contraseña va autenticado: no hay correo en el cuerpo, la clave usa el id del usuario del token.
// Los fallos son la "contraseña actual incorrecta" (400): sin límite permitiría adivinar la contraseña con un token robado.
const limiteCambioPassword = crearLimiteIntentos({
  max: env.LOGIN_MAX_INTENTOS,
  ventanaMs: env.LOGIN_VENTANA_MS,
  claveDe: (req) => `password|${req.ip}|${req.user.id}`,
});

/** Borra los contadores (las pruebas aíslan así el estado entre casos). */
function reiniciarLimites() {
  limiteLogin.reiniciar();
  limiteRegistro.reiniciar();
  limiteCambioPassword.reiniciar();
}

module.exports = { limiteLogin, limiteRegistro, limiteCambioPassword, reiniciarLimites, MULTIPLICADOR_REGISTRO };
