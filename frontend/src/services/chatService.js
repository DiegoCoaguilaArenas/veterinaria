import api, { unwrap } from './api';

/*
 * REST del chatbot (docs/PLAN_CHATBOT.md, §4): respaldo cuando el socket no está disponible.
 * Ambas funciones devuelven la `Respuesta` del asistente:
 *   { intencion, texto, sugerencias: string[], acciones: [{ etiqueta, ruta }], clinica: { slug, nombre } | null }
 */

/** GET /chatbot/bienvenida?clinicaSlug= (sin slug no se envía query). No consume cupo de mensajes. */
export const obtenerBienvenida = (clinicaSlug, config = {}) =>
  api.get('/chatbot/bienvenida', { ...config, params: clinicaSlug ? { clinicaSlug } : undefined }).then(unwrap);

/** POST /chatbot/mensajes con { texto, clinicaSlug? }. Un 429 DEMASIADOS_MENSAJES trae `details.reintentarEnSeg`. */
export const enviarMensaje = ({ texto, clinicaSlug }, config = {}) =>
  api.post('/chatbot/mensajes', { texto, ...(clinicaSlug ? { clinicaSlug } : {}) }, config).then(unwrap);
