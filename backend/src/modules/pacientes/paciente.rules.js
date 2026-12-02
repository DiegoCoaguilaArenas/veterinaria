'use strict';

/**
 * Reglas PURAS de los pacientes (sin Prisma ni Express). Un «paciente» es un CLIENTE con al menos una
 * cita en la clínica del personal que consulta; el personal solo ve lo mínimo para agendarle citas.
 */

const LIMITE_PACIENTES = 100; // máximo de pacientes por respuesta
const MAX_BUSQUEDA = 80; // longitud máxima del texto de búsqueda `q`

/** Texto comparable: sin tildes, en minúsculas y sin espacios sobrantes en los extremos. */
function normalizarTexto(texto) {
  return String(texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** ¿El nombre contiene el texto buscado (sin tildes ni mayúsculas)? Una búsqueda vacía coincide con todo. */
function coincideNombre(nombre, q) {
  const buscado = normalizarTexto(q);
  return buscado === '' || normalizarTexto(nombre).includes(buscado);
}

module.exports = { LIMITE_PACIENTES, MAX_BUSQUEDA, normalizarTexto, coincideNombre };
