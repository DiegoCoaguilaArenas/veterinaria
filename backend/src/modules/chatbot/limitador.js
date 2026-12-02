'use strict';

// Límite de intentos por clave con ventana fija en memoria. Lo comparten el REST y el socket del chatbot (clave = id de
// usuario) y el límite de intentos fallidos de /auth/* (middlewares/limiteIntentos.js, que usa `devolver`).
// No persiste nada: se reinicia con el proceso.

const UMBRAL_PURGA = 1000;

/**
 * @param {{ max: number, ventanaMs: number, ahora?: () => number }} opciones
 *   max        intentos permitidos por clave dentro de una ventana
 *   ventanaMs  duración de la ventana fija, que empieza con el primer intento de la clave
 *   ahora      reloj inyectable (por defecto Date.now)
 * @returns {{ consumir(clave: string): { ok: boolean, reintentarEnMs: number }, devolver(clave: string, desde?: number): void, reiniciar(): void }}
 */
function crearLimitador({ max, ventanaMs, ahora = Date.now }) {
  const ventanas = new Map(); // clave -> { conteo, vence }

  function purgarVencidas(t) {
    for (const [clave, ventana] of ventanas) {
      if (ventana.vence <= t) ventanas.delete(clave);
    }
  }

  /** Cuenta un intento si hay cupo. Si no, devuelve cuánto falta para que venza la ventana. */
  function consumir(clave) {
    const t = ahora();
    if (ventanas.size > UMBRAL_PURGA) purgarVencidas(t);

    const ventana = ventanas.get(clave);
    if (!ventana || ventana.vence <= t) {
      ventanas.set(clave, { conteo: 1, vence: t + ventanaMs });
      return { ok: true, reintentarEnMs: 0 };
    }
    if (ventana.conteo < max) {
      ventana.conteo += 1;
      return { ok: true, reintentarEnMs: 0 };
    }
    return { ok: false, reintentarEnMs: Math.max(0, ventana.vence - t) };
  }

  /**
   * Deshace un intento que se contó con `consumir` (p. ej. un login que resultó correcto). `desde` es el instante en que
   * se consumió: si la ventana actual empezó DESPUÉS, el intento era de una ventana ya vencida y no se toca nada.
   */
  function devolver(clave, desde = ahora()) {
    const ventana = ventanas.get(clave);
    if (!ventana || ventana.vence - ventanaMs > desde) return;
    ventana.conteo -= 1;
    if (ventana.conteo <= 0) ventanas.delete(clave);
  }

  function reiniciar() {
    ventanas.clear();
  }

  return { consumir, devolver, reiniciar };
}

module.exports = { crearLimitador };
