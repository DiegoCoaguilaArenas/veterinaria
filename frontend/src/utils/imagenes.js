/*
 * Validación previa y mensajes de error para subir imágenes (productos de la tienda y, en la Fase 5, fotos de mascotas).
 * La validación del navegador es SOLO por comodidad (evita subir de balde): el servidor decide por el contenido real
 * del archivo (magic bytes) e ignora el nombre y el tipo MIME que declare el cliente.
 */

export const TIPOS_IMAGEN = Object.freeze(['image/png', 'image/jpeg', 'image/webp']);
export const ACEPTA_IMAGEN = TIPOS_IMAGEN.join(',');
export const TAMANO_MAXIMO_IMAGEN = 1024 * 1024; // 1 MiB, igual que el servidor

export const formatoPeso = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** Devuelve el motivo por el que el archivo no sirve, o null si es válido. */
export function validarImagen(archivo) {
  if (!archivo) return 'Elige una imagen.';
  if (!TIPOS_IMAGEN.includes(archivo.type)) return 'Formato no admitido. Usa una imagen PNG, JPEG o WebP.';
  if (archivo.size === 0) return 'El archivo está vacío. Elige otra imagen.';
  if (archivo.size > TAMANO_MAXIMO_IMAGEN) {
    return `La imagen pesa ${formatoPeso(archivo.size)} y el máximo es 1 MB. Reduce su tamaño e inténtalo de nuevo.`;
  }
  return null;
}

/** Mensaje legible de los errores del backend al subir o quitar una imagen (`error` viene de `extraerError`). */
export function mensajeErrorImagen(error) {
  if (error?.codigo === 'ARCHIVO_DEMASIADO_GRANDE' || error?.status === 413) {
    return 'La imagen supera el máximo de 1 MB. Reduce su tamaño e inténtalo de nuevo.';
  }
  if (error?.codigo === 'TIPO_ARCHIVO_NO_PERMITIDO' || error?.status === 415) {
    return 'El servidor no aceptó el formato. Usa una imagen PNG, JPEG o WebP.';
  }
  if (error?.codigo === 'ARCHIVO_REQUERIDO') return 'Elige una imagen antes de subir.';
  return error?.mensaje ?? 'No se pudo completar la operación con la imagen.';
}
