'use strict';

/**
 * Ayudantes para probar el chat por Socket.io contra un servidor EFÍMERO (puerto 0, solo 127.0.0.1).
 *
 * Requiere que el test haya hecho antes `jest.mock('../../src/config/prisma', ...)` con el fake (este
 * archivo carga `app`, que a su vez carga Prisma).
 *
 *   const { levantar, conectar, emitir, cerrarTodo } = require('../helpers/socket');
 *   afterEach(() => cerrarTodo());
 *
 *   const srv = await levantar({ maxSocketsPorUsuario: 2 });   // { url, urlBase, chat, io, nsp, contarSockets, cerrar, servidor }
 *   const s = await conectar(srv.url, { token, clinicaSlug: 'clinica-norte' });
 *   const bienvenida = await s.bienvenida;                      // registrada ANTES de conectar
 *   const ack = await emitir(s, { id: 'm1', texto: 'hola' });   // sobre { success, message, data | error }
 *   s.escribiendo   // [{ activo:true }, { activo:false }] recibidos     s.errores   // payloads de `chat:error`
 *   s.eventos       // [[evento, ...args]] de TODO lo que llega (onAny)  s.desconectado  // Promise<motivo>
 *   await expect(conectar(srv.url, {})).rejects.toBe('TOKEN_INVALIDO');   // rechaza con err.data.code
 *   const { code, message } = await rechazo(srv.url, {});                // igual, pero devuelve código y mensaje
 *
 * `cerrarTodo()` desconecta todos los clientes y cierra todos los servidores levantados (idempotente).
 */

const http = require('http');
const { io: crearCliente } = require('socket.io-client');
const app = require('../../src/app');
const { crearServidorChat } = require('../../src/modules/chatbot/chat.socket');

const TIMEOUT_MS = 2000;

const servidores = [];
const clientes = [];

/**
 * Levanta `http.createServer(app)` en un puerto libre y le engancha el chat.
 * @param {object} [opciones] Las de `crearServidorChat` ({ maxSocketsPorUsuario, servicio, ackTimeoutMs }).
 */
async function levantar(opciones) {
  const servidor = http.createServer(app);
  await new Promise((resolver, rechazar) => {
    servidor.once('error', rechazar);
    servidor.listen(0, '127.0.0.1', resolver);
  });
  const chat = crearServidorChat(servidor, opciones);
  servidores.push({ servidor, chat });
  const { port } = servidor.address();
  const urlBase = `http://127.0.0.1:${port}`;
  return { ...chat, chat, servidor, urlBase, url: `${urlBase}/chat` };
}

/** Crea el cliente y registra, ANTES de conectar, los receptores de eventos. */
function crearSocket(url, auth) {
  const socket = crearCliente(url, {
    auth,
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    timeout: TIMEOUT_MS,
  });
  clientes.push(socket);
  socket.eventos = [];
  socket.escribiendo = [];
  socket.errores = [];
  socket.onAny((evento, ...args) => socket.eventos.push([evento, ...args]));
  socket.on('chat:escribiendo', (payload) => socket.escribiendo.push(payload));
  socket.on('chat:error', (payload) => socket.errores.push(payload));
  socket.bienvenida = new Promise((resolver) => socket.once('chat:bienvenida', resolver));
  socket.desconectado = new Promise((resolver) => socket.once('disconnect', resolver));
  return socket;
}

/**
 * Conecta un cliente. Resuelve con el socket al `connect`; rechaza con `err.data.code` (string) en
 * `connect_error` (o con el mensaje si el error no trae código, p. ej. el servidor no responde).
 */
function conectar(url, auth = {}) {
  const socket = crearSocket(url, auth);
  return new Promise((resolver, rechazar) => {
    socket.once('connect', () => resolver(socket));
    socket.once('connect_error', (err) => {
      socket.disconnect();
      rechazar(err.data?.code ?? err.message);
    });
  });
}

/** Como `conectar`, pero un rechazo se devuelve como { code, message } (y una conexión aceptada lanza). */
async function rechazo(url, auth = {}) {
  const socket = crearSocket(url, auth);
  return new Promise((resolver, rechazar) => {
    socket.once('connect', () => rechazar(new Error('Se esperaba un connect_error, pero la conexión se aceptó')));
    socket.once('connect_error', (err) => {
      socket.disconnect();
      resolver({ code: err.data?.code ?? err.message, message: err.message });
    });
  });
}

/** Envía `chat:mensaje` y espera el ack (rechaza si no llega en 2 s). */
function emitir(socket, payload) {
  return socket.timeout(TIMEOUT_MS).emitWithAck('chat:mensaje', payload);
}

/** Espera hasta que `condicion()` sea verdadera (sondeo cada 10 ms; rechaza a los 2 s). */
async function esperarHasta(condicion, ms = TIMEOUT_MS) {
  const limite = Date.now() + ms;
  while (!condicion()) {
    if (Date.now() > limite) throw new Error('esperarHasta: la condición no se cumplió a tiempo');
    await new Promise((resolver) => setTimeout(resolver, 10));
  }
}

/** Desconecta todos los clientes y cierra todos los servidores levantados. Idempotente. */
async function cerrarTodo() {
  for (const socket of clientes.splice(0)) socket.disconnect();
  for (const { servidor, chat } of servidores.splice(0)) {
    await chat.cerrar();
    // io.close ya cierra el servidor HTTP; esto solo corta conexiones residuales (keep-alive).
    servidor.closeAllConnections?.();
  }
}

module.exports = { levantar, conectar, rechazo, emitir, esperarHasta, cerrarTodo, TIMEOUT_MS };
