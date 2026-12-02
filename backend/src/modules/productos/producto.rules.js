'use strict';

// Reglas puras del módulo productos (sin acceso a BD): serialización y URL de la imagen.

const { NOMBRE_CATEGORIA } = require('../../constants/tienda');
const { versionDeClave } = require('../../storage/imagen');

// Un producto con stock <= este valor aparece como «stock bajo» (filtro `bajoStock` del panel).
const UMBRAL_STOCK_BAJO = 5;

/**
 * Ruta pública de la imagen de un producto (o null si no tiene). El "?v=" son los 8 primeros caracteres del uuid de la
 * clave: cambia en cada subida y permite cachear la imagen un año sin servir una vieja.
 */
function imagenProductoUrl(clinicaId, productoId, imagenClave) {
  if (!imagenClave) return null;
  return `/public/clinicas/${clinicaId}/productos/${productoId}/imagen?v=${versionDeClave(imagenClave)}`;
}

/** Vista del PERSONAL: todos los campos, con el precio como número y la URL de la imagen (nunca la clave interna). */
function serializarProducto(producto) {
  return {
    id: producto.id,
    clinicaId: producto.clinicaId,
    nombre: producto.nombre,
    descripcion: producto.descripcion,
    precio: Number(producto.precio),
    stock: producto.stock,
    stockBajo: producto.stock <= UMBRAL_STOCK_BAJO,
    categoria: producto.categoria,
    categoriaNombre: NOMBRE_CATEGORIA[producto.categoria],
    imagenUrl: imagenProductoUrl(producto.clinicaId, producto.id, producto.imagenClave),
    activo: producto.activo,
    createdAt: producto.createdAt,
    updatedAt: producto.updatedAt,
  };
}

/** Vista PÚBLICA: solo lo necesario para comprar (sin estado ni fechas internas). */
function serializarProductoPublico(producto) {
  return {
    id: producto.id,
    nombre: producto.nombre,
    descripcion: producto.descripcion,
    precio: Number(producto.precio),
    stock: producto.stock,
    categoria: producto.categoria,
    categoriaNombre: NOMBRE_CATEGORIA[producto.categoria],
    imagenUrl: imagenProductoUrl(producto.clinicaId, producto.id, producto.imagenClave),
  };
}

module.exports = { UMBRAL_STOCK_BAJO, imagenProductoUrl, serializarProducto, serializarProductoPublico };
