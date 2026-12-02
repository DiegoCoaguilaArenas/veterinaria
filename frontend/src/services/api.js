import axios from 'axios';

/**
 * Cliente HTTP único de la aplicación.
 * - baseURL desde VITE_API_URL (incluye el prefijo /api).
 * - Adjunta el JWT guardado en cada petición.
 * - Ante un 401 con sesión activa (o un 403 CLINICA_SUSPENDIDA) limpia la sesión y avisa a quien
 *   se haya suscrito con `onErrorSesion` (AuthContext).
 */

const CLAVE_TOKEN = 'vetsaas_token';

// Respaldo en memoria: SOLO se usa si localStorage lanza (modo privado, datos bloqueados); así la
// sesión sigue funcionando mientras no se recargue la página.
let tokenEnMemoria = null;

// Acceso defensivo: localStorage puede lanzar.
export function getToken() {
  try {
    return window.localStorage.getItem(CLAVE_TOKEN);
  } catch {
    return tokenEnMemoria;
  }
}

export function setToken(token) {
  tokenEnMemoria = token || null;
  try {
    if (token) window.localStorage.setItem(CLAVE_TOKEN, token);
    else window.localStorage.removeItem(CLAVE_TOKEN);
  } catch {
    /* sin almacenamiento: queda solo el respaldo en memoria */
  }
}

export function clearSession() {
  setToken(null);
}

// AuthContext se suscribe aquí para limpiar la sesión y redirigir al login cuando el servidor la invalida.
let manejadorErrorSesion = null;

/**
 * Registra el gestor global de errores de sesión (uno solo; el último gana).
 * Se llama con `{ motivo: 'EXPIRADA' }` (401) o `{ motivo: 'SUSPENDIDA' }` (403 CLINICA_SUSPENDIDA).
 * Devuelve la función para cancelar la suscripción.
 */
export function onErrorSesion(callback) {
  manejadorErrorSesion = callback;
  return () => {
    if (manejadorErrorSesion === callback) manejadorErrorSesion = null;
  };
}

/** Alias histórico de `onErrorSesion`. */
export const onSesionExpirada = onErrorSesion;

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api',
  timeout: 15000,
  headers: { Accept: 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // Un FormData (subida de archivos) NUNCA lleva Content-Type fijado: el navegador/Axios lo ponen como
  // `multipart/form-data; boundary=...`. Si algún valor por defecto lo hubiera fijado (p. ej. JSON), se quita.
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    config.headers.delete?.('Content-Type');
  }
  return config;
});

// En login y registro un 401/403 es un error del formulario, no una sesión que expira.
const esRutaDeCredenciales = (url = '') => /\/auth\/(login|register)$/.test(url);

api.interceptors.response.use(
  (respuesta) => respuesta,
  (error) => {
    const status = error.response?.status;
    if (getToken() && !esRutaDeCredenciales(error.config?.url)) {
      if (status === 401) {
        clearSession();
        manejadorErrorSesion?.({ motivo: 'EXPIRADA' });
      } else if (status === 403 && error.response?.data?.error?.code === 'CLINICA_SUSPENDIDA') {
        clearSession();
        manejadorErrorSesion?.({ motivo: 'SUSPENDIDA' });
      }
    }
    return Promise.reject(error);
  },
);

/** Devuelve el `data` del envelope `{ success, data, message, meta }` (undefined en 204). */
export const unwrap = (respuesta) => respuesta.data?.data;

/** Devuelve `{ data, meta }` del envelope (listados con `meta`: total, radioKm, limite...). */
export const unwrapConMeta = (respuesta) => ({ data: respuesta.data?.data, meta: respuesta.data?.meta });

const MENSAJES_HTTP = {
  400: 'Los datos enviados no son válidos.',
  401: 'Tu sesión no es válida o expiró. Inicia sesión de nuevo.',
  403: 'No tienes permiso para realizar esta acción.',
  404: 'No se encontró el recurso solicitado.',
  409: 'La operación entra en conflicto con datos existentes.',
  422: 'La operación no cumple las reglas del sistema.',
  500: 'Error interno del servidor. Inténtalo más tarde.',
};

/**
 * Normaliza cualquier error de axios al formato de la UI:
 * { mensaje, codigo, detalles, status }.
 * Envelope de error esperado: { success:false, message, error:{ code, details } }.
 */
export function extraerError(error) {
  if (axios.isCancel(error)) {
    return { mensaje: 'Solicitud cancelada.', codigo: 'CANCELADO', detalles: null, status: null };
  }

  const respuesta = error?.response;
  if (respuesta) {
    const cuerpo = typeof respuesta.data === 'object' && respuesta.data !== null ? respuesta.data : {};
    return {
      mensaje: cuerpo.message ?? MENSAJES_HTTP[respuesta.status] ?? 'Ocurrió un error inesperado.',
      codigo: cuerpo.error?.code ?? `HTTP_${respuesta.status}`,
      detalles: cuerpo.error?.details ?? null,
      status: respuesta.status,
    };
  }

  if (error?.code === 'ECONNABORTED') {
    return { mensaje: 'El servidor tardó demasiado en responder.', codigo: 'TIMEOUT', detalles: null, status: null };
  }
  if (error?.request) {
    return {
      mensaje: 'No se pudo conectar con el servidor. Revisa tu conexión.',
      codigo: 'SIN_RED',
      detalles: null,
      status: null,
    };
  }
  return { mensaje: error?.message ?? 'Ocurrió un error inesperado.', codigo: 'DESCONOCIDO', detalles: null, status: null };
}

/** Convierte `details: [{ campo, mensaje }]` (error de validación) en `{ campo: mensaje }` para formularios. */
export function detallesPorCampo(detalles) {
  if (!Array.isArray(detalles)) return {};
  return Object.fromEntries(detalles.filter((d) => d?.campo).map((d) => [d.campo, d.mensaje]));
}

export default api;
