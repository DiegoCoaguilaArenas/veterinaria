'use strict';

/**
 * Rutas REST del asistente (chatbot) — paths relativos a servers[0] = /api.
 * Código real: src/modules/chatbot/{chatbot.routes,chatbot.schema,chatbot.service,chatbot.controller}.js
 *
 * El asistente es un motor determinista por reglas (palabras clave): sin IA generativa y sin guardar
 * nada en el servidor. Es para todos los roles (no hay `authorize`) y sus respuestas se adaptan al rol.
 * El mismo asistente está disponible en tiempo real por Socket.io (ver la sección «Chat en tiempo real»
 * de la descripción general): REST es el respaldo y comparte con el socket el límite de mensajes.
 *
 * Orden de middlewares: authenticate -> validate. Las constantes (longitud máxima, límites de la
 * respuesta) se IMPORTAN del código: las descripciones se generan a partir de ellas.
 */

const { ROLES } = require('../../../constants/roles');
const { MAX_TEXTO_CHAT } = require('../../../modules/chatbot/normalizar');
const { respuestaError } = require('../errores');
const { ref, refParametro, refRespuesta, respuestaExito, cuerpoJson, descripcionProtegida } = require('../utils');
const E = require('../ejemplos');

const TODOS_LOS_ROLES = Object.values(ROLES);

// --- Respuestas reutilizadas (cada llamada devuelve un objeto nuevo) -----------------------------

// Solo el personal de una clínica suspendida recibe 403 (lo rechaza `authenticate`); no hay `authorize`.
const clinicaSuspendida = () =>
  respuestaError(403, ['CLINICA_SUSPENDIDA'], 'El personal (ADMIN_CLINICA / VETERINARIO) de una clínica suspendida no puede usar el asistente');

const clinicaNoEncontrada = () =>
  respuestaError(
    404,
    ['CLINICA_NO_ENCONTRADA'],
    'El `clinicaSlug` no corresponde a ninguna clínica activa (inexistente o suspendida: no se distingue)',
    { CLINICA_NO_ENCONTRADA: { message: 'La clínica no existe o no está disponible' } }
  );

const slugInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR'], 'El `clinicaSlug` no tiene un formato de slug válido, o la query trae parámetros no permitidos', {
    VALIDATION_ERROR: { details: [{ campo: 'clinicaSlug', mensaje: 'Formato inválido' }] },
  });

const mensajeInvalido = () =>
  respuestaError(400, ['VALIDATION_ERROR', 'JSON_INVALIDO'], 'Datos inválidos (texto vacío o de más de 500 caracteres, campo extra) o cuerpo que no es JSON', {
    VALIDATION_ERROR: {
      details: [{ campo: 'texto', mensaje: `Debe tener como máximo ${MAX_TEXTO_CHAT} caracteres` }],
    },
  });

const demasiadosMensajes = () =>
  respuestaError(
    429,
    ['DEMASIADOS_MENSAJES'],
    'Se superó el límite de mensajes por usuario y minuto (compartido con el chat por Socket.io). `error.details.reintentarEnSeg` indica cuántos segundos esperar'
  );

// --- Ejemplos --------------------------------------------------------------------------------------

const EJEMPLOS_MENSAJE = {
  servicios: {
    summary: 'Preguntar por los servicios de una clínica (CLIENTE)',
    value: { texto: '¿Qué servicios ofrecen?', clinicaSlug: 'patitas-felices' },
  },
  medico: {
    summary: 'Una consulta médica: el asistente responde con su descargo y no da consejos',
    value: { texto: 'Mi perro vomita desde ayer', clinicaSlug: 'patitas-felices' },
  },
  sinClinica: {
    summary: 'Sin clínica (el personal siempre usa la suya)',
    value: { texto: '¿Cuál es mi próxima cita?' },
  },
};

const paths = {
  '/chatbot/bienvenida': {
    get: {
      tags: ['Chatbot'],
      summary: 'Bienvenida del asistente',
      description: descripcionProtegida(
        TODOS_LOS_ROLES,
        'Devuelve el saludo del asistente con las **sugerencias iniciales** según el rol (y la clínica, si la hay). ' +
          'Es la misma respuesta (intención `bienvenida`) que el servidor emite por el evento `chat:bienvenida` al conectarse por Socket.io; ' +
          'esta ruta sirve de respaldo cuando el socket no está disponible.\n\n' +
          '- `clinicaSlug` (opcional): lo usan **CLIENTE** y **SUPER_ADMIN**. El personal (ADMIN_CLINICA / VETERINARIO) siempre ' +
          'conversa en **su** clínica y el valor se ignora. Una clínica inexistente o suspendida responde 404.\n' +
          '- **No consume** el límite de mensajes.\n' +
          '- El asistente no da consejos médicos ni mantiene historial: el servidor no guarda nada de la conversación.'
      ),
      operationId: 'obtenerBienvenidaChatbot',
      'x-roles': TODOS_LOS_ROLES,
      parameters: [refParametro('ClinicaSlugQuery')],
      responses: {
        200: respuestaExito(
          'Bienvenida con las sugerencias iniciales',
          ref('RespuestaChatbot'),
          { data: E.RESPUESTA_CHAT_BIENVENIDA, message: 'Bienvenida del asistente' }
        ),
        400: slugInvalido(),
        401: refRespuesta('Unauthorized'),
        403: clinicaSuspendida(),
        404: clinicaNoEncontrada(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },

  '/chatbot/mensajes': {
    post: {
      tags: ['Chatbot'],
      summary: 'Enviar un mensaje al asistente',
      description: descripcionProtegida(
        TODOS_LOS_ROLES,
        'Envía una pregunta al asistente y devuelve su respuesta (**200**, no 201: no se crea ningún recurso). ' +
          'El asistente clasifica el mensaje por palabras clave **según tu rol** y responde con datos reales de tu cuenta ' +
          '(servicios y veterinarios de la clínica, tus mascotas, tus próximas citas); nunca repite lo que escribiste.\n\n' +
          `- \`texto\`: de 1 a ${MAX_TEXTO_CHAT} caracteres.\n` +
          '- `clinicaSlug` (opcional): lo usan **CLIENTE** y **SUPER_ADMIN**; el personal siempre conversa en su propia clínica ' +
          'y el valor se ignora. Una clínica inexistente o suspendida responde 404.\n' +
          '- **Límite:** 20 mensajes por usuario y minuto (valor por defecto de `CHAT_MAX_MENSAJES`), **compartidos con el chat por Socket.io**. Al superarlo ' +
          'responde 429 `DEMASIADOS_MENSAJES` con `error.details.reintentarEnSeg`. El cupo se descuenta antes de comprobar la clínica, ' +
          'así que un mensaje rechazado con 404 también cuenta.\n' +
          '- **Descargo médico:** el asistente **no da diagnósticos ni indica medicamentos**; ante una consulta médica responde con ' +
          'la intención `consejo_medico` y la sugerencia de reservar una cita.\n' +
          '- No hay historial en el servidor: cada mensaje se resuelve por sí solo.'
      ),
      operationId: 'enviarMensajeChatbot',
      'x-roles': TODOS_LOS_ROLES,
      requestBody: cuerpoJson(ref('MensajeChatbot'), EJEMPLOS_MENSAJE),
      responses: {
        200: respuestaExito(
          'Respuesta del asistente',
          ref('RespuestaChatbot'),
          { data: E.RESPUESTA_CHAT_SERVICIOS, message: 'Respuesta del asistente' }
        ),
        400: mensajeInvalido(),
        401: refRespuesta('Unauthorized'),
        403: clinicaSuspendida(),
        404: clinicaNoEncontrada(),
        413: refRespuesta('PayloadTooLarge'),
        429: demasiadosMensajes(),
        500: refRespuesta('InternalError'),
        503: refRespuesta('ServiceUnavailable'),
      },
    },
  },
};

module.exports = paths;
