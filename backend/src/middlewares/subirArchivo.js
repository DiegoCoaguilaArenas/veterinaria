'use strict';

const multer = require('multer');
const AppError = require('../utils/AppError');

// Subida de archivos (multipart/form-data) con multer en memoria. Solo se monta DESPUÉS de authenticate,
// authorize y tenantScope: el cuerpo multipart de quien no tiene permiso nunca se procesa.
//
// El archivo se valida por su contenido (magic bytes) en el servicio; aquí solo se acotan los recursos:
// 1 archivo de hasta 1 MiB, ningún campo de texto y ninguna parte más (parts = 1: solo el archivo).

const CAMPO_LOGO = 'logo';
const CAMPO_IMAGEN_PRODUCTO = 'imagen';
const CAMPO_FOTO_ADOPCION = 'foto';
const MAX_BYTES_IMAGEN = 1024 * 1024; // 1 MiB (logo, imagen de producto y foto de adopción)
const MAX_BYTES_LOGO = MAX_BYTES_IMAGEN;

const LIMITES_IMAGEN = Object.freeze({
  fileSize: MAX_BYTES_IMAGEN,
  files: 1,
  fields: 0,
  parts: 1,
  fieldNameSize: 20,
});

const validacion = (campo, mensaje) =>
  new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [{ campo, mensaje }]);

/**
 * Traduce un error de multer (o de busboy, que multer reenvía tal cual) a un AppError:
 *   LIMIT_FILE_SIZE        -> 413 ARCHIVO_DEMASIADO_GRANDE
 *   LIMIT_UNEXPECTED_FILE  -> 400 (campo de archivo distinto de `logo`)
 *   cualquier otro (partes de más, campos de texto, nombre largo, multipart mal formado) -> 400
 * Con memoryStorage no hay E/S: todo error de multer es un defecto de la petición del cliente.
 */
function traducirErrorMulter(error, campo = CAMPO_LOGO) {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return new AppError(413, 'ARCHIVO_DEMASIADO_GRANDE', 'El archivo supera el tamaño máximo permitido de 1 MB');
    }
    if (error.code === 'LIMIT_UNEXPECTED_FILE') {
      return validacion(error.field || '(archivo)', `El archivo debe enviarse en el campo "${campo}"`);
    }
    return validacion('(multipart)', `Solo se admite un archivo en el campo "${campo}" y ningún otro campo`);
  }
  return validacion('(multipart)', 'El cuerpo multipart/form-data no es válido');
}

/** Middleware: sube UN archivo del campo `campo` a req.file (Buffer en memoria) o responde con el error. */
function subirImagen(campo) {
  const cargar = multer({ storage: multer.memoryStorage(), limits: LIMITES_IMAGEN }).single(campo);
  return (req, res, next) => {
    cargar(req, res, (error) => {
      if (error) return next(traducirErrorMulter(error, campo));
      if (!req.file) {
        return next(new AppError(400, 'ARCHIVO_REQUERIDO', `Debes adjuntar un archivo en el campo "${campo}"`));
      }
      return next();
    });
  };
}

/** Logo de la clínica (campo `logo`). */
const subirLogo = () => subirImagen(CAMPO_LOGO);
/** Imagen de un producto (campo `imagen`). */
const subirImagenProducto = () => subirImagen(CAMPO_IMAGEN_PRODUCTO);
/** Foto de una mascota en adopción (campo `foto`; una por petición). */
const subirFotoAdopcion = () => subirImagen(CAMPO_FOTO_ADOPCION);

module.exports = {
  subirImagen,
  subirLogo,
  subirImagenProducto,
  subirFotoAdopcion,
  traducirErrorMulter,
  CAMPO_LOGO,
  CAMPO_IMAGEN_PRODUCTO,
  CAMPO_FOTO_ADOPCION,
  MAX_BYTES_IMAGEN,
  MAX_BYTES_LOGO,
  LIMITES_IMAGEN,
  LIMITES_LOGO: LIMITES_IMAGEN,
};
