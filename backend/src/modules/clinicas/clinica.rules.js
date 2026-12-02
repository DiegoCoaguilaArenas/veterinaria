'use strict';

// Reglas puras del módulo clínicas (sin acceso a BD): slugs, distancias, caja de búsqueda y tipo de imagen del logo.

const { detectarTipoImagen, extensionDeMime, versionDeClave } = require('../../storage/imagen');

const RADIO_TIERRA_KM = 6371;
const KM_POR_GRADO = 111.045; // km por grado de latitud (y de longitud en el ecuador)
const RADIO_POR_DEFECTO_KM = 10;
const RADIO_MAX_KM = 50;
const LIMITE_CERCANAS = 50;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// Segmentos que chocan con rutas fijas (/public/clinicas/cercanas, /public/clinicas/buscar, /public/etiquetas, /clinicas/mia, ...).
const SLUGS_RESERVADOS = Object.freeze(['cercanas', 'buscar', 'etiquetas', 'mia', 'admin', 'api', 'public', 'docs']);

const SLUG_MAX = 80;
const recortarGuiones = (texto) => texto.replace(/^-+|-+$/g, '');

/** "Clínica Ñandú & Co!" -> "clinica-nandu-co" (máx. 80 caracteres, sin guiones en los extremos). */
function slugificar(nombre) {
  const base = String(nombre)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  return recortarGuiones(recortarGuiones(base).slice(0, SLUG_MAX));
}

const aRadianes = (grados) => (grados * Math.PI) / 180;

/** Distancia en km sobre la esfera terrestre (fórmula de Haversine). */
function haversineKm(lat1, lng1, lat2, lng2) {
  const dLat = aRadianes(lat2 - lat1);
  const dLng = aRadianes(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(aRadianes(lat1)) * Math.cos(aRadianes(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

const redondear2 = (n) => Math.round(n * 100) / 100;

/**
 * Caja (where de Prisma) que contiene el círculo de `radioKm` alrededor de (lat, lng).
 * Cerca de un polo o del antimeridiano se omite el filtro de longitud (la caja sería inválida
 * o abarcaría todas las longitudes) y el filtro fino Haversine en JS resuelve el resto.
 */
function cajaBusqueda(lat, lng, radioKm) {
  const dLat = radioKm / KM_POR_GRADO;
  const latMin = Math.max(-90, lat - dLat);
  const latMax = Math.min(90, lat + dLat);
  const soloLatitud = { latitud: { gte: latMin, lte: latMax } };

  if (latMin === -90 || latMax === 90) return soloLatitud;

  const dLng = radioKm / (KM_POR_GRADO * Math.cos(aRadianes(Math.max(Math.abs(latMin), Math.abs(latMax)))));
  if (lng - dLng < -180 || lng + dLng > 180) return soloLatitud;

  return { ...soloLatitud, longitud: { gte: lng - dLng, lte: lng + dLng } };
}

// --- Logo subido -----------------------------------------------------------------------------
// El tipo real de la imagen (magic bytes) y la extensión viven en storage/imagen.js: los comparten el logo, los
// productos y las fotos de adopción. Aquí se reexportan para no cambiar a quienes ya los importan de este módulo.

/**
 * Ruta pública del logo SUBIDO de una clínica (o null si no tiene). El "?v=" son los 8 primeros caracteres del
 * uuid de la clave: cambia en cada subida y permite cachear la imagen un año sin servir un logo viejo.
 */
function logoArchivoUrl(clinicaId, logoClave) {
  if (!logoClave) return null;
  return `/public/clinicas/${clinicaId}/logo?v=${versionDeClave(logoClave)}`;
}

module.exports = {
  detectarTipoImagen,
  extensionDeMime,
  logoArchivoUrl,
  RADIO_TIERRA_KM,
  KM_POR_GRADO,
  RADIO_POR_DEFECTO_KM,
  RADIO_MAX_KM,
  LIMITE_CERCANAS,
  SLUG_RE,
  SLUGS_RESERVADOS,
  slugificar,
  haversineKm,
  redondear2,
  cajaBusqueda,
};
