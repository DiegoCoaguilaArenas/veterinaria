'use strict';

// Reglas puras del módulo adopciones (sin acceso a BD ni a Express): estado editable, orden de las fotos, URL de las
// fotos y serialización (la vista pública nunca incluye datos de clientes).

const { ESPECIES_ADOPCION } = require('../../constants/especies');
const { ESTADO_ADOPCION, ESTADOS_ADOPCION_ABIERTOS } = require('../../constants/tienda');
const { versionDeClave } = require('../../storage/imagen');

// Estados que el personal puede fijar a mano (el estado ADOPTADA solo se alcanza al aprobar una solicitud).
const ESTADOS_EDITABLES = Object.freeze([ESTADO_ADOPCION.DISPONIBLE, ESTADO_ADOPCION.EN_PROCESO]);

/** ¿La mascota sigue abierta (se muestra al público y admite solicitudes)? */
const estaAbierta = (mascota) => ESTADOS_ADOPCION_ABIERTOS.includes(mascota.estado);

/**
 * Ruta pública de una foto: /public/adopciones/<mascota>/fotos/<foto>?v=<8 caracteres de la clave>. El `?v=` cambia con
 * cada archivo nuevo y permite cachear la imagen un año.
 */
const fotoUrl = (mascotaId, foto) => `/public/adopciones/${mascotaId}/fotos/${foto.id}?v=${versionDeClave(foto.clave)}`;

/** Fotos ordenadas por `orden` (la 0 es la portada) con su URL pública; nunca la clave interna del archivo. */
function serializarFotos(mascotaId, fotos) {
  return [...fotos]
    .sort((a, b) => a.orden - b.orden)
    .map((foto) => ({ id: foto.id, orden: foto.orden, url: fotoUrl(mascotaId, foto) }));
}

/** URL de la portada (la foto de orden 0) o null si la mascota no tiene fotos. */
function portadaUrl(mascotaId, fotos) {
  const primera = [...fotos].sort((a, b) => a.orden - b.orden)[0];
  return primera ? fotoUrl(mascotaId, primera) : null;
}

/** ¿`fotoIds` es exactamente el conjunto de fotos actuales (sin repetir ni faltar), en el orden nuevo? */
function ordenValido(fotosActuales, fotoIds) {
  if (fotoIds.length !== fotosActuales.length) return false;
  const actuales = new Set(fotosActuales.map((f) => f.id));
  return new Set(fotoIds).size === fotoIds.length && fotoIds.every((id) => actuales.has(id));
}

/** Campos de la ficha comunes a todas las vistas. */
function fichaDe(mascota) {
  return {
    id: mascota.id,
    nombre: mascota.nombre,
    especie: mascota.especie,
    especieNombre: ESPECIES_ADOPCION[mascota.especie] ?? mascota.especie,
    raza: mascota.raza,
    sexo: mascota.sexo,
    edadMeses: mascota.edadMeses,
    tamano: mascota.tamano,
    vacunado: mascota.vacunado,
    esterilizado: mascota.esterilizado,
    estado: mascota.estado,
  };
}

/** Vista del PERSONAL: ficha completa, fotos y cuántas solicitudes pendientes tiene. */
function serializarMascota(mascota, fotos, { solicitudesPendientes = 0 } = {}) {
  return {
    ...fichaDe(mascota),
    clinicaId: mascota.clinicaId,
    descripcion: mascota.descripcion,
    estadoSalud: mascota.estadoSalud,
    caracter: mascota.caracter,
    adoptadaEn: mascota.adoptadaEn,
    createdAt: mascota.createdAt,
    updatedAt: mascota.updatedAt,
    fotos: serializarFotos(mascota.id, fotos),
    portadaUrl: portadaUrl(mascota.id, fotos),
    solicitudesPendientes,
  };
}

const clinicaResumen = (clinica) => ({ id: clinica.id, nombre: clinica.nombre, slug: clinica.slug, direccion: clinica.direccion });

/** Tarjeta del listado PÚBLICO: ficha corta, portada y la clínica (con la distancia si se pidió con ubicación). */
function serializarTarjetaPublica(mascota, fotos, distanciaKm) {
  const tarjeta = { ...fichaDe(mascota), portadaUrl: portadaUrl(mascota.id, fotos), clinica: clinicaResumen(mascota.clinica) };
  if (distanciaKm !== undefined) tarjeta.distanciaKm = distanciaKm;
  return tarjeta;
}

/** Detalle PÚBLICO: ficha completa, galería y datos de la clínica (teléfono incluido, que ya es público en su ficha). */
function serializarDetallePublico(mascota, fotos) {
  return {
    ...fichaDe(mascota),
    descripcion: mascota.descripcion,
    estadoSalud: mascota.estadoSalud,
    caracter: mascota.caracter,
    createdAt: mascota.createdAt,
    fotos: serializarFotos(mascota.id, fotos),
    portadaUrl: portadaUrl(mascota.id, fotos),
    clinica: { ...clinicaResumen(mascota.clinica), telefono: mascota.clinica.telefono },
  };
}

module.exports = {
  ESTADOS_EDITABLES,
  estaAbierta,
  fotoUrl,
  serializarFotos,
  portadaUrl,
  ordenValido,
  serializarMascota,
  serializarTarjetaPublica,
  serializarDetallePublico,
};
