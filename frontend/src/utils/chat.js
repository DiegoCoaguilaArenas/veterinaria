/*
 * Utilidades del chatbot (ver docs/PLAN_CHATBOT.md, §3 y §8). Sin dependencias de React.
 */

/** Longitud máxima del texto de un mensaje (igual que el backend: `MAX_TEXTO_CHAT`). */
export const MAX_TEXTO_CHAT = 500;

/** Mensajes que se conservan en memoria (el historial vive solo en el cliente). */
export const MAX_MENSAJES = 100;

/** Mismos textos que usa AuthContext al cerrar la sesión por el sistema. */
export const MSG_SESION_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo.';
export const MSG_CLINICA_SUSPENDIDA = 'Tu clínica está suspendida. Contacta al administrador de la plataforma.';

/** Ruta interna segura para un `<Link>`: empieza con una sola «/» y solo lleva letras, números, «/», «_» y «-». */
export function esRutaInterna(ruta) {
  return typeof ruta === 'string' && /^\/(?!\/)[A-Za-z0-9/_-]*$/.test(ruta);
}

let contador = 0;

/** Id de mensaje que cumple `/^[A-Za-z0-9_-]{1,64}$/` (lo exige el backend en `chat:mensaje`). */
export function nuevoIdMensaje() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  contador += 1;
  return `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}_${contador}`;
}

/** URL del namespace de Socket.io: el ORIGEN de la API (sin `/api`) más `/chat`. */
export function urlSocketChat(apiUrl = import.meta.env.VITE_API_URL ?? 'http://localhost:3000/api') {
  return `${new URL(apiUrl, window.location.origin).origin}/chat`;
}

const MENSAJES = {
  TOKEN_INVALIDO: MSG_SESION_EXPIRADA,
  USUARIO_INACTIVO: 'Tu cuenta está desactivada. Contacta al administrador de tu clínica.',
  CLINICA_SUSPENDIDA: MSG_CLINICA_SUSPENDIDA,
  CLINICA_NO_ENCONTRADA: 'Esa clínica ya no está disponible. Abre la página de otra clínica para consultarla.',
  VALIDATION_ERROR: `Tu mensaje no es válido. Escribe entre 1 y ${MAX_TEXTO_CHAT} caracteres.`,
  DEMASIADOS_MENSAJES: 'Has enviado demasiados mensajes seguidos. Espera un momento antes de escribir de nuevo.',
  DEMASIADAS_CONEXIONES: 'Tienes el asistente abierto en demasiadas pestañas. Cierra alguna; mientras tanto usaremos el modo de respaldo.',
  ERROR_INTERNO: 'El asistente tuvo un problema. Inténtalo de nuevo en unos momentos.',
  TIMEOUT: 'El asistente tardó demasiado en responder.',
  SIN_RED: 'No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.',
};

const MENSAJE_POR_DEFECTO = 'No pudimos atender tu mensaje. Inténtalo de nuevo en un momento.';

/**
 * Mensaje amable en español para un código de error del chat (`connect_error`, `chat:error`, error del
 * ack o error REST). `detalles` es opcional: con `{ reintentarEnSeg }` (DEMASIADOS_MENSAJES) añade la espera.
 */
export function mensajeErrorChat(code, detalles) {
  const base = Object.hasOwn(MENSAJES, code) ? MENSAJES[code] : MENSAJE_POR_DEFECTO;
  const espera = Number(detalles?.reintentarEnSeg);
  if (code === 'DEMASIADOS_MENSAJES' && Number.isFinite(espera) && espera > 0) {
    const seg = Math.ceil(espera);
    return `${base} Puedes volver a intentarlo en ${seg} ${seg === 1 ? 'segundo' : 'segundos'}.`;
  }
  return base;
}
