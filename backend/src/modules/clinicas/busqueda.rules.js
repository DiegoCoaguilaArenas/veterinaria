'use strict';

/**
 * Reglas PURAS de la búsqueda de clínicas «por necesidad» (sin BD, sin Express, sin reloj).
 *
 * `interpretarNecesidad` convierte un texto libre («mi perro se rasca mucho») en etiquetas del
 * catálogo cerrado (constants/etiquetas.js) con un diccionario de sinónimos: determinista, sin
 * servicios externos. Reutiliza `tokenizar` / `coincideRaiz` del chatbot (minúsculas, sin tildes,
 * sin palabras vacías, máx. 60 palabras) y no usa expresiones regulares propias.
 *
 * Importante: NUNCA devuelve el texto del usuario (misma regla que el chatbot): solo claves y
 * nombres del catálogo.
 */

const { ETIQUETAS, CLAVES_ETIQUETAS, esEtiquetaValida, etiquetaPorClave } = require('../../constants/etiquetas');
const { tokenizar, coincideRaiz } = require('../chatbot/normalizar');

const MAX_TEXTO_BUSQUEDA = 200; // el texto se recorta a este tamaño ANTES de cualquier otro paso
const MAX_ETIQUETAS_INTERPRETADAS = 3; // etiquetas que se deducen del texto
const MAX_ETIQUETAS_ELEGIDAS = 5; // chips y especialidades por clínica
const MAX_COINCIDENCIAS_POR_ETIQUETA = 2; // servicios mostrados por etiqueta
const PUNTOS_RAIZ = 1; // por cada raíz distinta del diccionario que aparece en el texto
const PUNTOS_FRASE = 2; // por cada frase del diccionario contenida en el texto
const PESO_ESPECIALIDAD = 3; // relevancia de una clínica: por especialidad coincidente
const PESO_SERVICIO = 2; // relevancia de una clínica: por servicio coincidente

const TIPO_COINCIDENCIA = Object.freeze({ ESPECIALIDAD: 'ESPECIALIDAD', SERVICIO: 'SERVICIO' });

const ORDEN_CATALOGO = new Map(CLAVES_ETIQUETAS.map((clave, indice) => [clave, indice]));

const COLLATOR = new Intl.Collator('es');

/** Claves únicas y válidas (se descartan las demás), conservando el orden recibido. */
function clavesValidas(claves) {
  const lista = Array.isArray(claves) ? claves : [];
  return [...new Set(lista.filter(esEtiquetaValida))];
}

/**
 * Claves ordenadas según el catálogo (el orden de declaración), sin repetidas. Se descartan las que
 * ya no estén en el catálogo (p. ej. una etiqueta retirada que aún quede guardada en la BD).
 */
function ordenarClaves(claves) {
  return clavesValidas(claves).sort((a, b) => ORDEN_CATALOGO.get(a) - ORDEN_CATALOGO.get(b));
}

/** Catálogo que se publica en GET /public/etiquetas: sin raíces ni frases (son el diccionario interno). */
function catalogoPublico() {
  return ETIQUETAS.map(({ clave, nombre, icono }) => ({ clave, nombre, icono }));
}

/** { clave, nombre } de cada clave del catálogo (para `meta.interpretacion`). */
function describirEtiquetas(claves) {
  return claves.map((clave) => ({ clave, nombre: etiquetaPorClave(clave).nombre }));
}

/**
 * Puntos de cada etiqueta para un texto: +1 por cada raíz DISTINTA que coincide con alguna palabra
 * (igualdad, o prefijo si la raíz tiene 4+ letras) y +2 por cada frase contenida en el texto
 * (palabras completas). Devuelve solo las de 1 punto o más, de más a menos puntos y, a igualdad,
 * según el orden del catálogo.
 *
 * @param {*} q  Texto libre (cualquier valor que no sea texto cuenta como vacío).
 * @returns {{ clave: string, puntos: number }[]}
 */
function puntuarEtiquetas(q) {
  const entrada = typeof q === 'string' ? q.slice(0, MAX_TEXTO_BUSQUEDA) : '';
  const { texto, tokens } = tokenizar(entrada);
  if (tokens.length === 0) return [];

  const rodeado = ` ${texto} `;
  const puntuadas = [];
  for (const etiqueta of ETIQUETAS) {
    const raices = etiqueta.raices.filter((raiz) => tokens.some((token) => coincideRaiz(token, raiz)));
    const frases = etiqueta.frases.filter((frase) => rodeado.includes(` ${frase} `));
    const puntos = raices.length * PUNTOS_RAIZ + frases.length * PUNTOS_FRASE;
    if (puntos >= 1) puntuadas.push({ clave: etiqueta.clave, puntos });
  }
  // Array.prototype.sort es estable: a igualdad de puntos queda el orden del catálogo (el de ETIQUETAS).
  return puntuadas.sort((a, b) => b.puntos - a.puntos);
}

/**
 * Etiquetas que se buscarán: primero las elegidas como chips (prioridad, solo las válidas y sin
 * repetir) y después hasta 3 deducidas del texto que no estén ya.
 *
 * @param {*} q  Texto libre del usuario (puede ser vacío).
 * @param {string[]} [etiquetasElegidas]  Claves elegidas en la interfaz.
 * @returns {string[]}  Claves del catálogo, sin repetir. Vacío si no se entendió nada.
 */
function interpretarNecesidad(q, etiquetasElegidas = []) {
  const elegidas = clavesValidas(etiquetasElegidas);
  const deducidas = puntuarEtiquetas(q)
    .slice(0, MAX_ETIQUETAS_INTERPRETADAS)
    .map(({ clave }) => clave)
    .filter((clave) => !elegidas.includes(clave));
  return [...elegidas, ...deducidas];
}

/**
 * ¿Coincide el servicio con alguna de las etiquetas buscadas? Devuelve la lista de claves con las
 * que coincide (puede ser vacía). Un servicio con `etiqueta` solo coincide con ella; uno SIN etiqueta
 * coincide por su nombre: alguna palabra del nombre encaja con una raíz de la etiqueta.
 *
 * @param {{ nombre: string, etiqueta: string | null }} servicio
 * @param {string[]} buscadas  Claves buscadas.
 * @returns {string[]}
 */
function etiquetasDelServicio(servicio, buscadas) {
  if (servicio.etiqueta !== null && servicio.etiqueta !== undefined) {
    return buscadas.includes(servicio.etiqueta) ? [servicio.etiqueta] : [];
  }
  const { tokens } = tokenizar(servicio.nombre);
  return buscadas.filter((clave) =>
    etiquetaPorClave(clave).raices.some((raiz) => tokens.some((token) => coincideRaiz(token, raiz)))
  );
}

/**
 * Coincidencias de UNA clínica con las etiquetas buscadas, en el orden de `buscadas`: por cada una,
 * la especialidad (si la tiene) y hasta 2 servicios (por nombre y luego id).
 *
 * @param {string[]} buscadas  Claves buscadas (de interpretarNecesidad).
 * @param {string[]} especialidades  Claves de las especialidades de la clínica.
 * @param {{ id: string, nombre: string, etiqueta: string | null }[]} servicios  Servicios ACTIVOS de la clínica.
 * @returns {object[]}  [{ tipo:'ESPECIALIDAD', etiqueta, texto } | { tipo:'SERVICIO', etiqueta, servicio:{id,nombre}, texto }]
 */
function construirCoincidencias(buscadas, especialidades, servicios) {
  const ordenados = [...servicios].sort((a, b) => COLLATOR.compare(a.nombre, b.nombre) || COLLATOR.compare(a.id, b.id));
  const coincidencias = [];

  for (const clave of buscadas) {
    const { nombre } = etiquetaPorClave(clave);
    if (especialidades.includes(clave)) {
      coincidencias.push({ tipo: TIPO_COINCIDENCIA.ESPECIALIDAD, etiqueta: clave, texto: `Se especializa en ${nombre}` });
    }
    ordenados
      .filter((servicio) => etiquetasDelServicio(servicio, [clave]).length > 0)
      .slice(0, MAX_COINCIDENCIAS_POR_ETIQUETA)
      .forEach((servicio) => {
        coincidencias.push({
          tipo: TIPO_COINCIDENCIA.SERVICIO,
          etiqueta: clave,
          servicio: { id: servicio.id, nombre: servicio.nombre },
          texto: `Ofrece el servicio ${servicio.nombre}`,
        });
      });
  }
  return coincidencias;
}

/** Relevancia de una clínica: 3 por cada especialidad coincidente y 2 por cada servicio coincidente. */
function calcularRelevancia(coincidencias) {
  return coincidencias.reduce(
    (suma, c) => suma + (c.tipo === TIPO_COINCIDENCIA.ESPECIALIDAD ? PESO_ESPECIALIDAD : PESO_SERVICIO),
    0
  );
}

/**
 * Comparador de resultados: más relevancia primero; a igualdad, la más cercana (sin distancia, al
 * final) y, a igualdad, por nombre.
 */
function compararResultados(a, b) {
  if (a.relevancia !== b.relevancia) return b.relevancia - a.relevancia;
  const da = a.distanciaKm ?? Infinity;
  const db = b.distanciaKm ?? Infinity;
  if (da !== db) return da - db;
  return COLLATOR.compare(a.nombre, b.nombre);
}

/** Qué claves sobran y cuáles faltan para pasar del conjunto `actuales` al `deseadas` (especialidades de una clínica). */
function diferenciaEspecialidades(actuales, deseadas) {
  return {
    sobran: actuales.filter((clave) => !deseadas.includes(clave)),
    nuevas: deseadas.filter((clave) => !actuales.includes(clave)),
  };
}

module.exports = {
  MAX_TEXTO_BUSQUEDA,
  MAX_ETIQUETAS_INTERPRETADAS,
  MAX_ETIQUETAS_ELEGIDAS,
  MAX_COINCIDENCIAS_POR_ETIQUETA,
  PUNTOS_RAIZ,
  PUNTOS_FRASE,
  PESO_ESPECIALIDAD,
  PESO_SERVICIO,
  TIPO_COINCIDENCIA,
  clavesValidas,
  ordenarClaves,
  catalogoPublico,
  describirEtiquetas,
  puntuarEtiquetas,
  interpretarNecesidad,
  etiquetasDelServicio,
  construirCoincidencias,
  calcularRelevancia,
  compararResultados,
  diferenciaEspecialidades,
};
