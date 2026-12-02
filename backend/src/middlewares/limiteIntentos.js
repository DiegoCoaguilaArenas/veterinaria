'use strict';

// Límite de intentos FALLIDOS por clave (p. ej. IP + correo) con ventana fija en memoria, para los endpoints de /auth.
//
// Funcionamiento: cada petición reserva un intento ANTES de ejecutarse (así, 100 peticiones en paralelo no esquivan el
// límite mientras bcrypt tarda) y lo devuelve si la respuesta fue correcta (< 400). Solo los intentos fallidos
// quedan contados. Con el cupo agotado responde 429 DEMASIADOS_INTENTOS con la cabecera Retry-After, sin llegar al
// controlador: la respuesta no depende de si el correo existe ni de si la contraseña era buena.
//
// Se eligió una implementación propia (y no express-rate-limit) para reutilizar el limitador del chatbot, devolver
// el mismo sobre de error del proyecto (AppError -> errorHandler), poder inyectar el reloj en las pruebas y no
// añadir una dependencia más. Limitación: el estado vive en la memoria del proceso (se reinicia con él y no se
// comparte entre instancias); con varias réplicas el límite efectivo sería por réplica.

const AppError = require('../utils/AppError');
const { crearLimitador } = require('../modules/chatbot/limitador');

const MENSAJE = 'Demasiados intentos fallidos; espera unos minutos antes de volver a intentarlo';

// Los correos admiten 254 caracteres: más allá no pueden ser válidos, y así una clave no ocupa memoria sin medida.
const MAX_LONGITUD_CLAVE = 254;

/** Correo de un cuerpo JSON tal como lo normaliza el esquema Zod (recortado y en minúsculas); '' si no es un texto. */
function correoNormalizado(cuerpo) {
  const correo = cuerpo && typeof cuerpo === 'object' ? cuerpo.email : undefined;
  return typeof correo === 'string' ? correo.trim().toLowerCase().slice(0, MAX_LONGITUD_CLAVE) : '';
}

/**
 * @param {object} opciones
 * @param {number} opciones.max                 Intentos fallidos permitidos por clave y ventana.
 * @param {number} opciones.ventanaMs           Duración de la ventana fija (empieza con el primer intento de la clave).
 * @param {(req: import('express').Request) => string} opciones.claveDe  Clave del intento (debe incluir `req.ip`).
 * @param {() => number} [opciones.ahora]       Reloj inyectable (por defecto Date.now).
 * @returns {import('express').RequestHandler & { reiniciar(): void }}
 */
function crearLimiteIntentos({ max, ventanaMs, claveDe, ahora = Date.now }) {
  const limitador = crearLimitador({ max, ventanaMs, ahora });

  function limite(req, res, next) {
    const clave = claveDe(req);
    const instante = ahora();
    const { ok, reintentarEnMs } = limitador.consumir(clave);

    if (!ok) {
      const reintentarEnSeg = Math.max(1, Math.ceil(reintentarEnMs / 1000));
      res.set('Retry-After', String(reintentarEnSeg));
      return next(new AppError(429, 'DEMASIADOS_INTENTOS', MENSAJE, { reintentarEnSeg }));
    }

    // Un intento correcto no cuenta. Si el cliente corta antes de la respuesta, el intento se mantiene contado.
    res.once('finish', () => {
      if (res.statusCode < 400) limitador.devolver(clave, instante);
    });
    return next();
  }

  limite.reiniciar = limitador.reiniciar;
  return limite;
}

module.exports = { crearLimiteIntentos, correoNormalizado, MENSAJE_DEMASIADOS_INTENTOS: MENSAJE };
