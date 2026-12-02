'use strict';

/**
 * Capa Socket.io del chatbot (namespace `/chat`). Es una capa fina: autentica, valida, limita y
 * delega la respuesta en `chatbot.service` (el mismo que usa el REST). No guarda historial.
 *
 * Protocolo (resumen; ver docs/PLAN_CHATBOT.md §3):
 *   handshake   auth: { token, clinicaSlug? }. Los errores llegan como `connect_error` con
 *               `err.data.code` (TOKEN_INVALIDO, USUARIO_INACTIVO, CLINICA_SUSPENDIDA,
 *               DEMASIADAS_CONEXIONES, ERROR_INTERNO).
 *   servidor →  `chat:bienvenida` (Respuesta) nada más conectar; `chat:escribiendo { activo }`;
 *               `chat:error { code, message }` + desconexión si la sesión deja de ser válida.
 *   cliente →   `chat:mensaje { id, texto, clinicaSlug? }` con ACK OBLIGATORIO. La respuesta viaja
 *               SOLO en el ack: { success, message, data | error:{ code, details? } }.
 *
 * Nada del contenido de la conversación se difunde a las salas (`usuario:{id}`, `clinica:{id}`).
 */

const { Server } = require('socket.io');
const env = require('../../config/env');
const { logger } = require('../../config/logger');
const AppError = require('../../utils/AppError');
const sesion = require('../../utils/sesion');
const { ROLES_PERSONAL_CLINICA } = require('../../constants/roles');
// Efecto de lado: instala el mapa de errores de Zod en español (mismos mensajes que el REST).
require('../../middlewares/validate');
const { slugSchema, mensajeSocketSchema } = require('./chatbot.schema');

const MENSAJE_ERROR_INTERNO = 'Error interno del servidor';
const MENSAJE_DEMASIADAS_CONEXIONES = 'Tienes demasiadas conversaciones abiertas; cierra alguna pestaña';
const MENSAJE_VALIDACION = 'Los datos enviados no son válidos';

/**
 * Error de handshake para `connect_error`: lleva el código en `data.code`. NO es un AppError a
 * propósito: así el código no entra en el catálogo de errores REST.
 */
function errorSocket(code, mensaje) {
  const error = new Error(mensaje);
  error.data = { code };
  return error;
}

/** Detalle por campo de un ZodError: [{ campo, mensaje }] (igual que el errorHandler del REST). */
function detallesZod(error) {
  return error.issues.map((issue) => ({
    campo: [...issue.path, ...(issue.code === 'unrecognized_keys' ? issue.keys : [])].join('.') || '(raíz)',
    mensaje: issue.message,
  }));
}

/** Error → { code, message, details? } para el ack. Un error que no es AppError es ERROR_INTERNO (se registra). */
function describirError(err) {
  if (err instanceof AppError) return { code: err.code, message: err.message, details: err.details };
  logger.error({ err }, '[chat] Error no controlado');
  return { code: 'ERROR_INTERNO', message: MENSAJE_ERROR_INTERNO };
}

/** Sobre de error del ack (mismo formato que las respuestas de error del REST). */
function sobreError({ code, message, details }) {
  const error = details === undefined ? { code } : { code, details };
  return { success: false, message, error };
}

/**
 * @param {import('http').Server} httpServer Servidor HTTP al que se engancha Socket.io (no abre puertos).
 * @param {object} [opciones]
 * @param {number} [opciones.maxSocketsPorUsuario] Conexiones simultáneas por usuario (def. env.CHAT_MAX_SOCKETS_POR_USUARIO).
 * @param {object} [opciones.servicio] Servicio con { atender, bienvenida } (def. chatbot.service).
 * @param {number} [opciones.ackTimeoutMs] Si se indica, tiempo máximo para generar una respuesta; al
 *   agotarse el ack es ERROR_INTERNO (sin él no hay límite de tiempo).
 * @returns {{ io, nsp, contarSockets(usuarioId: string): number, cerrar(): Promise<void> }}
 */
function crearServidorChat(httpServer, opciones = {}) {
  const {
    maxSocketsPorUsuario = env.CHAT_MAX_SOCKETS_POR_USUARIO,
    servicio = require('./chatbot.service'),
    ackTimeoutMs,
  } = opciones;

  const io = new Server(httpServer, {
    serveClient: false,
    maxHttpBufferSize: 4096,
    cors: { origin: env.CORS_ORIGINS.includes('*') ? '*' : env.CORS_ORIGINS, methods: ['GET', 'POST'] },
  });
  const nsp = io.of('/chat');

  // usuarioId -> ids de socket abiertos (o reservados durante el handshake).
  const socketsPorUsuario = new Map();

  function contarSockets(usuarioId) {
    return socketsPorUsuario.get(usuarioId)?.size ?? 0;
  }

  function reservar(usuarioId, socketId) {
    if (!socketsPorUsuario.has(usuarioId)) socketsPorUsuario.set(usuarioId, new Set());
    socketsPorUsuario.get(usuarioId).add(socketId);
  }

  function liberar(usuarioId, socketId) {
    const ids = socketsPorUsuario.get(usuarioId);
    ids.delete(socketId);
    if (ids.size === 0) socketsPorUsuario.delete(usuarioId);
  }

  /** Aplica el límite de tiempo opcional a una promesa. */
  function conLimite(promesa) {
    if (!ackTimeoutMs) return promesa;
    let temporizador;
    const limite = new Promise((_, rechazar) => {
      temporizador = setTimeout(() => rechazar(new Error(`El asistente superó ${ackTimeoutMs} ms sin responder`)), ackTimeoutMs);
    });
    return Promise.race([promesa, limite]).finally(() => clearTimeout(temporizador));
  }

  // --- Handshake --------------------------------------------------------------------------

  nsp.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      const usuario = await sesion.resolverSesion(token);

      // El cupo se comprueba y se RESERVA sin ningún await de por medio: varios handshakes
      // simultáneos del mismo usuario no pueden saltarse el límite.
      if (contarSockets(usuario.id) >= maxSocketsPorUsuario) {
        return next(errorSocket('DEMASIADAS_CONEXIONES', MENSAJE_DEMASIADAS_CONEXIONES));
      }
      // Si el cliente cerró mientras se validaba la sesión, Socket.io no emitirá `disconnect`:
      // no se reserva nada (si no, el hueco quedaría ocupado para siempre).
      if (socket.conn.readyState !== 'open') {
        return next(errorSocket('CONEXION_CERRADA', 'La conexión se cerró durante el handshake'));
      }
      reservar(usuario.id, socket.id);

      // El slug del handshake es solo una preferencia: si no es válido se ignora (sin error).
      const slug = slugSchema.optional().safeParse(socket.handshake.auth?.clinicaSlug);
      socket.data = { usuario, token, clinicaSlug: slug.success ? slug.data : undefined };
      return next();
    } catch (err) {
      const { code, message } = describirError(err);
      return next(errorSocket(code, message));
    }
  });

  // --- Conexión ---------------------------------------------------------------------------

  /** Emite `chat:bienvenida`. Un slug que no existe se descarta y se da la bienvenida sin clínica. */
  async function emitirBienvenida(socket) {
    try {
      const { usuario, clinicaSlug } = socket.data;
      let respuesta;
      try {
        respuesta = await servicio.bienvenida({ usuario, clinicaSlug });
      } catch (err) {
        if (!(clinicaSlug && err instanceof AppError && err.code === 'CLINICA_NO_ENCONTRADA')) throw err;
        socket.data.clinicaSlug = undefined;
        respuesta = await servicio.bienvenida({ usuario });
      }
      socket.emit('chat:bienvenida', respuesta);
    } catch (err) {
      describirError(err); // se registra; el chat sigue funcionando sin mensaje de bienvenida
    }
  }

  /**
   * Procesa un `chat:mensaje`. Devuelve el sobre del ack y si hay que desconectar al cliente DESPUÉS
   * de enviarlo (si se desconectara antes, el ack se perdería).
   */
  async function procesarMensaje(socket, payload) {
    // 1. La sesión se revalida en CADA mensaje: el token sigue vivo en el navegador, pero el
    //    usuario pudo desactivarse o su clínica suspenderse.
    let usuario;
    try {
      usuario = await sesion.resolverSesion(socket.data.token);
    } catch (err) {
      const error = describirError(err);
      if (err instanceof AppError) {
        socket.emit('chat:error', { code: error.code, message: error.message });
        return { sobre: sobreError(error), desconectar: true };
      }
      return { sobre: sobreError(error) };
    }
    socket.data.usuario = usuario;

    // 2. Validación (500 caracteres, id de correlación, sin campos extra).
    const validado = mensajeSocketSchema.safeParse(payload);
    if (!validado.success) {
      return {
        sobre: sobreError({ code: 'VALIDATION_ERROR', message: MENSAJE_VALIDACION, details: detallesZod(validado.error) }),
      };
    }
    const { id, texto, clinicaSlug } = validado.data;

    // 3. Respuesta del asistente (consume cupo, resuelve clínica y datos).
    socket.emit('chat:escribiendo', { activo: true });
    try {
      const respuesta = await conLimite(
        servicio.atender({ usuario, texto, clinicaSlug: clinicaSlug ?? socket.data.clinicaSlug })
      );
      return { sobre: { success: true, message: 'Respuesta del asistente', data: { ...respuesta, enRespuestaA: id } } };
    } catch (err) {
      return { sobre: sobreError(describirError(err)) };
    } finally {
      socket.emit('chat:escribiendo', { activo: false });
    }
  }

  nsp.on('connection', (socket) => {
    const { usuario } = socket.data;

    socket.on('disconnect', () => liberar(usuario.id, socket.id));

    socket.on('chat:mensaje', async (payload, ack) => {
      if (typeof ack !== 'function') return; // sin ack no hay dónde responder: se ignora
      let resultado;
      try {
        resultado = await procesarMensaje(socket, payload);
      } catch (err) {
        resultado = { sobre: sobreError(describirError(err)) };
      }
      ack(resultado.sobre);
      if (resultado.desconectar) socket.disconnect(true);
    });

    socket.join(`usuario:${usuario.id}`);
    if (ROLES_PERSONAL_CLINICA.includes(usuario.rol)) socket.join(`clinica:${usuario.clinicaId}`);

    emitirBienvenida(socket);
  });

  // --- Cierre -----------------------------------------------------------------------------

  let cierre = null;

  /** Desconecta a todos y cierra Socket.io (y, con él, el servidor HTTP). Idempotente. */
  function cerrar() {
    cierre ??= (async () => {
      nsp.disconnectSockets(true);
      // io.close llama al callback también si el servidor HTTP ya estaba cerrado (con un error que se descarta).
      await new Promise((resolver) => {
        io.close(() => resolver());
      });
    })();
    return cierre;
  }

  return { io, nsp, contarSockets, cerrar };
}

module.exports = { crearServidorChat };
