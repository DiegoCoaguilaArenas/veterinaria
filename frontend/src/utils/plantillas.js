/*
 * Plantillas de la ficha pública de una clínica (PLAN_MEJORAS §F). La elige el ADMIN_CLINICA con
 * `actualizarMarca({ plantilla })` y viaja como `clinica.plantilla` en la ficha, el listado y `mia`.
 * Las claves son las del enum del backend (`PlantillaFicha`); `nombre` y `descripcion` son para la interfaz.
 */

export const PLANTILLAS = Object.freeze([
  Object.freeze({
    clave: 'CLASICA',
    nombre: 'Consultorio',
    descripcion:
      'Una sola columna, tipografía sin serifa y densidad media: la ficha de siempre, ordenada y fácil de leer. Es la opción por defecto.',
  }),
  Object.freeze({
    clave: 'EDITORIAL',
    nombre: 'Cercana',
    descripcion:
      'Cabecera a todo ancho con tu color y un logo grande, titulares con serifa y mucho aire. Destaca en qué se especializa la clínica y deja el botón de reservar siempre a mano en el móvil.',
  }),
  Object.freeze({
    clave: 'MOSAICO',
    nombre: 'Panel',
    descripcion:
      'Paneles compactos de alta densidad: contacto, cómo llegar, especialidades y servicios por etiqueta de un vistazo, con la reserva fija en una columna lateral en pantallas grandes.',
  }),
]);

export const PLANTILLA_POR_DEFECTO = 'CLASICA';

const CLAVES = new Set(PLANTILLAS.map((p) => p.clave));

/** Devuelve `valor` si es una plantilla conocida; cualquier otra cosa (null, texto raro, minúsculas) -> `PLANTILLA_POR_DEFECTO`. */
export function normalizarPlantilla(valor) {
  return typeof valor === 'string' && CLAVES.has(valor) ? valor : PLANTILLA_POR_DEFECTO;
}

/** Ancho de las páginas de una clínica (cabecera, contenido y pie): aprovecha la pantalla del ordenador sin pegarse a los bordes. */
export const ANCHO_CLINICA = 'mx-auto max-w-screen-2xl px-4 sm:px-6 lg:px-10';
