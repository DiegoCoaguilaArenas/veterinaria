'use strict';

/**
 * Motor de intenciones del chatbot: PURO (sin Socket, sin Prisma, sin Express). Clasifica el mensaje
 * por reglas (raíces y frases normalizadas) y arma la respuesta; los datos reales llegan por
 * `fuentes` inyectadas (stubs en las pruebas unitarias, el servicio en producción).
 *
 * Decisiones:
 *   - Una intención no permitida para el rol se excluye ANTES de puntuar (rol desconocido: nada
 *     está permitido y se responde `no_entendido`).
 *   - Puntuación = suma de pesos de raíces distintas que coinciden + PESO_FRASE por frase. Gana la
 *     de mayor puntuación (siempre >= su umbral); empate: mayor prioridad y luego orden del catálogo.
 *   - El bot NUNCA repite el texto del usuario y las rutas de las acciones salen SOLO de `rutas()`.
 *   - Si una fuente lanza, el error se propaga (no se captura aquí): el servicio lo trata como
 *     ERROR_INTERNO.
 */

const { ROLES } = require('../../constants/roles');
const { tokenizar, coincideRaiz, MAX_TEXTO_CHAT } = require('./normalizar');
const {
  INTENCIONES,
  BIENVENIDA,
  SUGERENCIAS_INICIALES,
  PESO_FRASE,
  NECESITA_CLINICA,
} = require('./intenciones');

const LIMITES_CHAT = Object.freeze({ MAX_TEXTO: MAX_TEXTO_CHAT, MAX_SUGERENCIAS: 4, MAX_ACCIONES: 3 });

const NO_ENTENDIDO = INTENCIONES.find((i) => i.fallback);
const PUNTUABLES = INTENCIONES.filter((i) => !i.fallback);

// --- Contexto -----------------------------------------------------------------

// Los slugs reales cumplen esto; se vuelve a comprobar para no construir nunca una ruta rara.
const SLUG_VALIDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const esTexto = (valor) => typeof valor === 'string' && valor.trim() !== '';

/** Contexto interno saneado: nunca lanza con un `contexto` ausente o mal formado. */
function prepararContexto(contexto, entrada = { texto: '', tokens: [] }) {
  const usuario = contexto?.usuario ?? {};
  const c = contexto?.clinica;
  const clinica = c && esTexto(c.slug) && esTexto(c.nombre) ? c : null;
  const ahora = contexto?.ahora instanceof Date && !Number.isNaN(contexto.ahora.getTime()) ? contexto.ahora : new Date();
  return { usuario, rol: typeof usuario.rol === 'string' ? usuario.rol : '', clinica, ahora, entrada };
}

// --- Acciones y rutas (lista blanca) ---------------------------------------------

const ACCIONES = Object.freeze({
  buscar: () => ({ etiqueta: 'Buscar clínicas', ruta: '/' }),
  reservar: (ctx) =>
    ctx.clinica && SLUG_VALIDO.test(ctx.clinica.slug)
      ? { etiqueta: 'Reservar una cita', ruta: `/c/${ctx.clinica.slug}/reservar` }
      : { etiqueta: 'Buscar clínicas', ruta: '/' },
  citas: (ctx) => {
    if (ctx.rol === ROLES.CLIENTE) return { etiqueta: 'Ver mis citas', ruta: '/cuenta/citas' };
    if (ctx.rol === ROLES.ADMIN_CLINICA || ctx.rol === ROLES.VETERINARIO) return { etiqueta: 'Ver las citas', ruta: '/panel/citas' };
    return null;
  },
  mascotas: (ctx) => (ctx.rol === ROLES.CLIENTE ? { etiqueta: 'Ver mis mascotas', ruta: '/cuenta/mascotas' } : null),
  password: (ctx) => {
    if (ctx.rol === ROLES.CLIENTE) return { etiqueta: 'Cambiar contraseña', ruta: '/cuenta/password' };
    if (ctx.rol === ROLES.ADMIN_CLINICA || ctx.rol === ROLES.VETERINARIO) return { etiqueta: 'Cambiar contraseña', ruta: '/panel/password' };
    return null;
  },
});

/**
 * Generador de rutas de acción para un `contexto` (el mismo de `responder`): clave -> ruta interna, o
 * null si no aplica al rol. Es el ÚNICO
 * origen de rutas de la respuesta: `/`, `/c/{slug}/reservar`, `/cuenta/{citas,mascotas,password}`
 * y `/panel/{citas,password}`.
 */
function rutas(contexto) {
  const ctx = prepararContexto(contexto);
  return Object.fromEntries(Object.entries(ACCIONES).map(([clave, hacer]) => [clave, hacer(ctx)?.ruta ?? null]));
}

/** Claves de acción de una intención -> [{ etiqueta, ruta }] sin repetidos, claves desconocidas ni excesos. */
function resolverAcciones(claves, ctx) {
  const acciones = [];
  for (const clave of claves) {
    const accion = Object.hasOwn(ACCIONES, clave) ? ACCIONES[clave](ctx) : null;
    if (!accion || acciones.some((a) => a.ruta === accion.ruta)) continue;
    acciones.push(accion);
    if (acciones.length === LIMITES_CHAT.MAX_ACCIONES) break;
  }
  return acciones;
}

// --- Clasificación --------------------------------------------------------------

function puntuar(definicion, entrada) {
  let total = 0;
  for (const [raiz, peso] of Object.entries(definicion.palabras)) {
    if (entrada.tokens.some((token) => coincideRaiz(token, raiz))) total += peso;
  }
  const texto = ` ${entrada.texto} `;
  for (const frase of definicion.frases) {
    if (texto.includes(` ${frase} `)) total += PESO_FRASE;
  }
  return total;
}

/** Elige la intención ganadora para una entrada ya tokenizada: { definicion, puntuacion }. */
function elegir(entrada, rol) {
  let mejor = null;
  if (entrada.texto !== '') {
    for (const definicion of PUNTUABLES) {
      if (!definicion.roles.includes(rol)) continue;
      const puntuacion = puntuar(definicion, entrada);
      if (puntuacion < definicion.umbral) continue;
      // Desempate: mayor puntuación, luego mayor prioridad; si siguen empatadas, gana la primera del catálogo.
      if (!mejor || puntuacion > mejor.puntuacion || (puntuacion === mejor.puntuacion && definicion.prioridad > mejor.definicion.prioridad)) {
        mejor = { definicion, puntuacion };
      }
    }
  }
  return mejor ?? { definicion: NO_ENTENDIDO, puntuacion: 0 };
}

/** Clasifica el mensaje para un rol: { intencion: id, puntuacion }. Nunca lanza. */
function clasificar(texto, rol) {
  const { definicion, puntuacion } = elegir(tokenizar(texto), rol);
  return { intencion: definicion.id, puntuacion };
}

// --- Respuesta ------------------------------------------------------------------

/** Ensambla la `Respuesta` pública (sin eco del texto del usuario, con los topes de LIMITES_CHAT). */
async function armarRespuesta(definicion, ctx, fuentes) {
  const sinClinica = definicion.requiereClinica && !ctx.clinica;
  const resultado = sinClinica
    ? { texto: NECESITA_CLINICA, acciones: ['buscar'], sugerencias: SUGERENCIAS_INICIALES(ctx.rol, false) }
    : await definicion.responder(ctx, fuentes);

  const sugerencias = [...new Set(resultado.sugerencias ?? [])].slice(0, LIMITES_CHAT.MAX_SUGERENCIAS);
  return {
    intencion: definicion.id,
    texto: resultado.texto,
    sugerencias,
    acciones: resolverAcciones(resultado.acciones ?? [], ctx),
    clinica: ctx.clinica ? { slug: ctx.clinica.slug, nombre: ctx.clinica.nombre } : null,
  };
}

/**
 * Responde a un mensaje.
 * @param {{ texto: string, contexto: object, fuentes: object }} entrada
 * @returns {Promise<{ intencion, texto, sugerencias: string[], acciones: {etiqueta, ruta}[], clinica: {slug, nombre}|null }>}
 */
async function responder({ texto, contexto, fuentes } = {}) {
  const entrada = tokenizar(texto);
  const ctx = prepararContexto(contexto, entrada);
  const { definicion } = elegir(entrada, ctx.rol);
  return armarRespuesta(definicion, ctx, fuentes);
}

/** Respuesta de bienvenida (intención `bienvenida`) con las sugerencias iniciales del rol. */
async function bienvenida({ contexto } = {}) {
  return armarRespuesta(BIENVENIDA, prepararContexto(contexto), {});
}

module.exports = { clasificar, responder, bienvenida, rutas, LIMITES_CHAT };
