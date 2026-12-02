'use strict';

/**
 * Normalización del texto del usuario para el motor de intenciones del chatbot.
 *
 * Módulo PURO (sin Prisma, sin Express, sin env). Solo usa expresiones regulares LINEALES (clases de
 * caracteres con cuantificador simple, sin alternancias ni grupos anidados), por lo que no hay
 * backtracking catastrófico con entradas hostiles.
 */

const MAX_TEXTO_CHAT = 500; // el texto se corta a este tamaño ANTES de cualquier otro paso
const MAX_TOKENS = 60; // tope de palabras analizadas por mensaje

// Palabras vacías: no aportan a la clasificación. `mi` y `mis` NO lo son (distinguen «mi cita»).
const STOPWORDS = new Set([
  'a', 'al', 'de', 'del', 'el', 'la', 'las', 'los', 'lo', 'un', 'una', 'unos', 'unas',
  'y', 'o', 'u', 'en', 'por', 'para', 'con', 'se', 'es', 'son', 'esta', 'este', 'como',
  'que', 'me', 'te', 'le', 'su', 'sus', 'yo', 'tu', 'hay', 'puedo', 'quiero', 'quisiera',
  'favor', 'porfa',
]);

// Quita los caracteres de control (ASCII 0-31 y DEL) del texto del usuario: coincidir con ellos es justo el objetivo.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]+/g;
const MARCAS_COMBINADAS = /[̀-ͯ]/g; // tildes y diéresis tras NFD
const NO_ALFANUMERICO = /[^a-z0-9]+/g;

/**
 * Texto en minúsculas, sin tildes ni signos, con las palabras separadas por un único espacio.
 * Cualquier valor que no sea una cadena (null, número, objeto...) se trata como texto vacío.
 * Los caracteres de control se sustituyen por un espacio (así «hola\nmundo» no se pega).
 */
function normalizar(texto) {
  const cadena = typeof texto === 'string' ? texto : '';
  return cadena
    .slice(0, MAX_TEXTO_CHAT)
    .replace(CONTROL, ' ')
    .normalize('NFD')
    .replace(MARCAS_COMBINADAS, '')
    .toLowerCase()
    .replace(NO_ALFANUMERICO, ' ')
    .trim();
}

/** { texto, tokens }: `texto` normalizado (para frases) y `tokens` sin stopwords (máx. 60). */
function tokenizar(texto) {
  const normalizado = normalizar(texto);
  const tokens = [];
  for (const palabra of normalizado.split(' ')) {
    if (palabra === '' || STOPWORDS.has(palabra)) continue;
    tokens.push(palabra);
    if (tokens.length === MAX_TOKENS) break;
  }
  return { texto: normalizado, tokens };
}

/**
 * ¿El token coincide con la raíz? Igualdad exacta, o prefijo cuando la raíz tiene 4+ letras
 * (`cancel` reconoce «cancelar», «cancelo», «cancelación»; `tos` solo reconoce «tos»).
 */
function coincideRaiz(token, raiz) {
  return token === raiz || (raiz.length >= 4 && token.startsWith(raiz));
}

module.exports = { normalizar, tokenizar, coincideRaiz, STOPWORDS, MAX_TEXTO_CHAT, MAX_TOKENS };
