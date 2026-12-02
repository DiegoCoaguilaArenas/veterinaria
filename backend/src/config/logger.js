'use strict';

/**
 * Logger de la API (pino): salida JSON (una línea por evento) en producción y una línea legible en desarrollo.
 *
 * - Nivel: LOG_LEVEL (por defecto `info`; `silent` en las pruebas, ver tests/setup/env.js).
 * - Formato: JSON salvo con NODE_ENV=development, donde cada línea es `HH:MM:SS NIVEL mensaje {detalles}`.
 *   El formato legible es propio (sin pino-pretty ni dependencias de colores).
 * - Datos sensibles: NUNCA se escriben contraseñas, tokens JWT, cabecera Authorization ni cookies. Se garantiza
 *   con tres capas: (1) los serializadores de petición/respuesta no incluyen cabeceras ni cuerpo, (2) `censurar`
 *   sustituye por [REDACTADO] cualquier clave sensible (a cualquier profundidad) y cualquier texto con aspecto
 *   de JWT / "Bearer ..." / credenciales dentro de una URL, y se aplica a CADA línea ya serializada justo antes de
 *   escribirla, y (3) `redact` de pino para las rutas de cabeceras.
 *
 * env.js NO usa este módulo (el logger depende de env.js): sus mensajes de configuración inválida van a console.error.
 */

const pino = require('pino');
const env = require('./env');

const CENSURA = '[REDACTADO]';

// Claves cuyo valor jamás se registra (sin distinguir mayúsculas): password, passwordActual, token, authorization...
const CLAVE_SENSIBLE = /pass|token|secret|authoriz|cookie|jwt|credencial|api[-_]?key|database_url/i;
// Texto sensible dentro de un valor: cabecera "Bearer xxx", un JWT (eyJ....) o usuario:clave@ de una URL.
const TEXTO_BEARER = /\bBearer\s+[\w.~+/=-]+/gi;
const TEXTO_JWT = /\beyJ[\w-]+\.[\w-]+\.[\w-]*/g;
const TEXTO_CREDENCIALES_URL = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi;

const PROFUNDIDAD_MAXIMA = 8;

function censurarTexto(texto) {
  return texto
    .replace(TEXTO_BEARER, `Bearer ${CENSURA}`)
    .replace(TEXTO_JWT, CENSURA)
    .replace(TEXTO_CREDENCIALES_URL, `$1${CENSURA}@`);
}

/**
 * Copia de `valor` sin datos sensibles. No modifica el original. Las claves sensibles pierden su valor, los
 * textos se limpian y los ciclos / estructuras muy profundas se cortan.
 */
function censurar(valor, profundidad = 0, vistos = new WeakSet()) {
  if (typeof valor === 'string') return censurarTexto(valor);
  if (valor === null || typeof valor !== 'object') return valor;
  if (profundidad >= PROFUNDIDAD_MAXIMA || vistos.has(valor)) return '[…]';
  vistos.add(valor);

  if (Array.isArray(valor)) return valor.map((item) => censurar(item, profundidad + 1, vistos));
  if (valor instanceof Date || Buffer.isBuffer(valor)) return valor;

  const copia = {};
  for (const [clave, contenido] of Object.entries(valor)) {
    copia[clave] = CLAVE_SENSIBLE.test(clave) ? CENSURA : censurar(contenido, profundidad + 1, vistos);
  }
  return copia;
}

/** Ruta de una URL con los valores de los parámetros sensibles de la query censurados (el resto se conserva). */
function sanitizarUrl(url) {
  if (typeof url !== 'string') return url;
  const corte = url.indexOf('?');
  if (corte === -1) return url;
  const ruta = url.slice(0, corte);
  const consulta = url
    .slice(corte + 1)
    .split('&')
    .map((par) => {
      const igual = par.indexOf('=');
      if (igual === -1) return par;
      const nombre = par.slice(0, igual);
      let nombreDecodificado = nombre;
      try {
        nombreDecodificado = decodeURIComponent(nombre);
      } catch {
        /* nombre mal codificado: se evalúa tal cual */
      }
      return CLAVE_SENSIBLE.test(nombreDecodificado) ? `${nombre}=${CENSURA}` : censurarTexto(par);
    })
    .join('&');
  return `${ruta}?${consulta}`;
}

/** Línea JSON de pino con los datos sensibles censurados (si no fuera JSON, solo se limpian los textos sensibles). */
function limpiarLinea(linea) {
  try {
    return JSON.stringify(censurar(JSON.parse(linea)));
  } catch {
    return censurarTexto(String(linea)).trimEnd();
  }
}

// --- Formato legible para desarrollo -------------------------------------------------------------------------

const NOMBRE_NIVEL = { 10: 'TRACE', 20: 'DEBUG', 30: 'INFO ', 40: 'WARN ', 50: 'ERROR', 60: 'FATAL' };

/** Una línea JSON de pino -> `HH:MM:SS NIVEL mensaje {detalles}` (+ el stack debajo si lo hay). */
function formatearLineaDev(linea) {
  let registro;
  try {
    registro = JSON.parse(linea);
  } catch {
    return String(linea).trimEnd();
  }
  const { level, time, msg, err, servicio: _servicio, ...detalles } = registro;
  const hora = new Date(time).toTimeString().slice(0, 8);
  let texto = `${hora} ${NOMBRE_NIVEL[level] || level} ${msg || ''}`.trimEnd();
  if (Object.keys(detalles).length > 0) texto += ` ${JSON.stringify(detalles)}`;
  if (err) texto += `\n${err.stack || err.message || JSON.stringify(err)}`;
  return texto;
}

// --- Construcción --------------------------------------------------------------------------------------------

// Serializadores: solo método, ruta (sin valores sensibles de la query), IP y estado. Sin cabeceras ni cuerpo.
const serializadores = {
  req(req) {
    const crudo = req.raw || req;
    return { id: crudo.id, method: crudo.method, url: sanitizarUrl(crudo.originalUrl || crudo.url), ip: crudo.ip };
  },
  res(res) {
    return { statusCode: res.statusCode };
  },
  err: pino.stdSerializers.err,
};

/**
 * @param {{ nivel?: string, entorno?: string, destino?: { write(linea: string): void } }} [opciones]
 *   nivel    nivel mínimo (por defecto env.LOG_LEVEL)
 *   entorno  `development` -> formato legible; cualquier otro -> JSON (por defecto env.NODE_ENV)
 *   destino  objeto con write(linea) (por defecto, process.stdout; se resuelve en cada escritura para poder
 *            interceptarlo en pruebas)
 */
function crearLogger({ nivel = env.LOG_LEVEL, entorno = env.NODE_ENV, destino } = {}) {
  const legible = entorno === 'development';
  const salida = destino || { write: (linea) => process.stdout.write(linea) };
  // Última barrera: cada línea ya serializada (con el error y su stack) se censura antes de escribirse.
  const flujo = {
    write: (linea) => {
      const limpia = limpiarLinea(linea);
      salida.write(legible ? `${formatearLineaDev(limpia)}\n` : `${limpia}\n`);
    },
  };

  return pino(
    {
      level: nivel,
      base: { servicio: 'vetsaas-api' },
      serializers: serializadores,
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]', 'headers.authorization', 'headers.cookie'],
        censor: CENSURA,
      },
    },
    flujo
  );
}

const logger = crearLogger();

module.exports = { logger, crearLogger, serializadores, censurar, sanitizarUrl, limpiarLinea, formatearLineaDev, CENSURA };
