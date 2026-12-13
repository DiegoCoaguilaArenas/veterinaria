'use strict';

// Reglas puras del contenido del inicio (sin acceso a BD): validación del enlace y serialización.

/**
 * ¿Es un enlace permitido? Una ruta interna ("/clinicas", sin "//" ni "\" al inicio: sería un enlace a otro sitio) o una URL
 * http(s). Cualquier otro esquema (javascript:, data:...) se rechaza.
 */
function esEnlacePermitido(valor) {
  if (/^\/(?![/\\])[^\s]*$/.test(valor)) return true;
  return /^https?:\/\/[^\s]+$/i.test(valor);
}

/** Vista del banner (la misma para el público y para la administración). */
function serializarBanner(banner) {
  return {
    id: banner.id,
    titulo: banner.titulo,
    texto: banner.texto ?? null,
    etiquetaBoton: banner.etiquetaBoton ?? null,
    enlace: banner.enlace ?? null,
    estilo: banner.estilo,
    orden: banner.orden,
    activo: banner.activo,
    createdAt: banner.createdAt,
    updatedAt: banner.updatedAt,
  };
}

module.exports = { esEnlacePermitido, serializarBanner };
