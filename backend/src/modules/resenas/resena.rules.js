'use strict';

// Reglas puras del módulo reseñas (sin acceso a BD): resumen de calificaciones y serialización.

const { CALIFICACION_MIN, CALIFICACION_MAX } = require('../../constants/resenas');

/** Nombre para mostrar en público: «María Quispe Huamán» -> «María Q.» (la privacidad del cliente primero). */
function nombreCorto(nombre) {
  const partes = String(nombre ?? '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return 'Cliente';
  if (partes.length === 1) return partes[0];
  return `${partes[0]} ${partes[1][0].toUpperCase()}.`;
}

/** { promedio (1 decimal, 0 sin reseñas), total, distribucion: { 1..5 } } a partir de una lista de calificaciones. */
function resumir(calificaciones) {
  const distribucion = {};
  for (let n = CALIFICACION_MIN; n <= CALIFICACION_MAX; n += 1) distribucion[n] = 0;
  let suma = 0;
  for (const c of calificaciones) {
    distribucion[c] += 1;
    suma += c;
  }
  const total = calificaciones.length;
  return { promedio: total === 0 ? 0 : Math.round((suma / total) * 10) / 10, total, distribucion };
}

/** Vista PÚBLICA: nombre abreviado, sin ids de cliente ni de cita. */
function serializarResenaPublica(resena) {
  return {
    id: resena.id,
    calificacion: resena.calificacion,
    comentario: resena.comentario ?? null,
    autor: nombreCorto(resena.cliente?.nombre),
    createdAt: resena.createdAt,
    updatedAt: resena.updatedAt,
  };
}

/** Vista del CLIENTE (las suyas): con la cita y la clínica. */
function serializarResenaPropia(resena) {
  return {
    id: resena.id,
    citaId: resena.citaId,
    calificacion: resena.calificacion,
    comentario: resena.comentario ?? null,
    clinica: { id: resena.clinica.id, nombre: resena.clinica.nombre, slug: resena.clinica.slug },
    createdAt: resena.createdAt,
    updatedAt: resena.updatedAt,
  };
}

module.exports = { nombreCorto, resumir, serializarResenaPublica, serializarResenaPropia };
