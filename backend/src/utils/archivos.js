'use strict';

const { logger } = require('../config/logger');
const { obtenerAlmacen } = require('../storage');

/**
 * Borra un archivo del almacenamiento SIN bloquear ni romper la operación que lo pide: la fila de la base de datos
 * ya quedó actualizada y un archivo huérfano es un residuo inofensivo; el error solo se registra.
 */
async function eliminarArchivoSinFallar(clave) {
  try {
    await obtenerAlmacen().eliminar(clave);
  } catch (error) {
    logger.error({ err: error, clave }, 'No se pudo eliminar el archivo del almacenamiento');
  }
}

module.exports = { eliminarArchivoSinFallar };
