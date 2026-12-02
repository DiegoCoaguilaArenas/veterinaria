/*
 * Recomendaciones por especie: constantes y validación local (sin React). Los nombres y límites coinciden con los del
 * backend (backend/src/constants/{especies,recomendaciones}.js y modules/recomendaciones/recomendacion.{rules,schema}.js).
 */

import { Apple, Brain, HeartPulse, Sparkles } from 'lucide-react';
import { ESPECIES, etiquetaEspecie } from './adopcion';

export { ESPECIES, etiquetaEspecie };

export const TITULO_MIN = 3;
export const TITULO_MAX = 100;
export const CONTENIDO_MIN = 10;
export const CONTENIDO_MAX = 2000;

/** Aviso fijo de la ficha pública (coherente con el asistente virtual: sin consejo médico). */
export const AVISO_CONSEJOS = 'Información general de la clínica; no reemplaza una consulta veterinaria.';

export const CATEGORIAS_RECOMENDACION = Object.freeze([
  { valor: 'LIMPIEZA', etiqueta: 'Limpieza', icono: Sparkles },
  { valor: 'CUIDADO', etiqueta: 'Cuidado', icono: HeartPulse },
  { valor: 'ALIMENTACION', etiqueta: 'Alimentación', icono: Apple },
  { valor: 'COMPORTAMIENTO', etiqueta: 'Comportamiento', icono: Brain },
]);

export const infoCategoria = (valor) =>
  CATEGORIAS_RECOMENDACION.find((c) => c.valor === valor) ?? { valor, etiqueta: String(valor ?? ''), icono: HeartPulse };

// Mismo criterio que el backend: texto plano, sin nada que parezca una etiqueta HTML (<b>, </p>, <script ...>).
const ETIQUETA_HTML = /<\/?[a-zA-Z!][^>]*>/;
export const contieneHtml = (texto) => ETIQUETA_HTML.test(String(texto ?? ''));

const MENSAJE_HTML = 'El texto no admite etiquetas HTML.';

function validarTexto(valor, etiqueta, min, max) {
  const texto = valor.trim();
  if (texto.length < min) return `${etiqueta} debe tener al menos ${min} caracteres.`;
  if (texto.length > max) return `${etiqueta} no puede superar ${max} caracteres.`;
  if (contieneHtml(texto)) return MENSAJE_HTML;
  return undefined;
}

/** Validación local del formulario (espejo de recomendacion.schema.js); devuelve `{ campo: mensaje }` (vacío si es válido). */
export function validarRecomendacion({ especie, categoria, titulo, contenido }) {
  const errores = {};
  if (!ESPECIES.some((e) => e.valor === especie)) errores.especie = 'Elige la especie.';
  if (!CATEGORIAS_RECOMENDACION.some((c) => c.valor === categoria)) errores.categoria = 'Elige la categoría.';
  const eTitulo = validarTexto(titulo, 'El título', TITULO_MIN, TITULO_MAX);
  if (eTitulo) errores.titulo = eTitulo;
  const eContenido = validarTexto(contenido, 'El texto', CONTENIDO_MIN, CONTENIDO_MAX);
  if (eContenido) errores.contenido = eContenido;
  return errores;
}

/** Cambios (PATCH parcial) entre el formulario y la recomendación guardada; `{}` si no cambió nada. */
export function cambiosDeRecomendacion(valores, guardada) {
  const nuevo = { ...valores, titulo: valores.titulo.trim(), contenido: valores.contenido.trim() };
  const cambios = {};
  for (const campo of ['especie', 'categoria', 'titulo', 'contenido', 'activa']) {
    if (nuevo[campo] !== guardada[campo]) cambios[campo] = nuevo[campo];
  }
  return cambios;
}
