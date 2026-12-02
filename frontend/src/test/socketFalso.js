import { act } from '@testing-library/react';
import { vi } from 'vitest';

/*
 * Socket.io falso para pruebas (useChat, ChatWidget...). Sin red ni temporizadores.
 *
 * Uso típico (el factory de vi.mock va izado, por eso se importa con `await import`):
 *
 *   vi.mock('socket.io-client', async () => {
 *     const { crearIoFalso } = await import('../test/socketFalso');
 *     return { io: crearIoFalso() };
 *   });
 *   import { io } from 'socket.io-client';
 *   ...
 *   beforeEach(() => io.reiniciar());            // vacía io.sockets (clearMocks no lo hace)
 *   ...
 *   const socket = io.ultimoSocket();            // el socket creado por la última llamada a io(url, opciones)
 *   socket.simularConexion();                    // dispara 'connect'
 *   socket.simularBienvenida();                  // dispara 'chat:bienvenida'
 *   socket.simularAckOk({ texto: 'Hola' });      // responde al último 'chat:mensaje' (ack con sobre de éxito)
 *
 * Todos los `simular*` se ejecutan dentro de `act()` de Testing Library, así que el test no necesita envolverlos.
 *
 * API del socket falso (la misma superficie que usa el hook):
 *   on / off / once (socket y `socket.io` = manager), emit (vi.fn), timeout(ms).emit(evento, payload, ack),
 *   connect / disconnect (vi.fn), connected, desconectado, url y opciones (los argumentos de io()).
 * Registro: `socket.emitidos` ([{ evento, args }] de emit directo) y `socket.enviados`
 *   ([{ evento, payload, ack, timeoutMs }] de timeout(ms).emit), `socket.cantidad(evento)` y
 *   `socket.io.cantidad(evento)` (nº de oyentes registrados).
 */

function crearBus() {
  const oyentes = new Map();
  const conjunto = (evento) => {
    if (!oyentes.has(evento)) oyentes.set(evento, new Set());
    return oyentes.get(evento);
  };
  return {
    on(evento, fn) {
      conjunto(evento).add(fn);
    },
    once(evento, fn) {
      const envoltorio = (...args) => {
        conjunto(evento).delete(envoltorio);
        fn(...args);
      };
      envoltorio.original = fn;
      conjunto(evento).add(envoltorio);
    },
    off(evento, fn) {
      if (!fn) {
        oyentes.delete(evento);
        return;
      }
      const set = conjunto(evento);
      set.delete(fn);
      [...set].filter((o) => o.original === fn).forEach((o) => set.delete(o));
    },
    disparar(evento, ...args) {
      [...conjunto(evento)].forEach((fn) => fn(...args));
    },
    cantidad: (evento) => conjunto(evento).size,
  };
}

/** Sobre de éxito del ack: `{ success: true, message, data: { ...Respuesta, enRespuestaA } }`. */
export const sobreExito = (data) => ({ success: true, message: 'Respuesta del asistente', data });

/** Sobre de error del ack: `{ success: false, message, error: { code, details? } }`. */
export const sobreError = (code, { details, message = 'Error' } = {}) => ({
  success: false,
  message,
  error: { code, ...(details === undefined ? {} : { details }) },
});

/** `Respuesta` del asistente con valores por defecto; `extra` sobrescribe campos. */
export const respuestaDePrueba = (extra = {}) => ({
  intencion: 'saludo',
  texto: '¡Hola! Soy el asistente de Clinipet.',
  sugerencias: [],
  acciones: [],
  clinica: null,
  ...extra,
});

/** Error de `connect_error` como lo entrega Socket.io: `Error` con `data.code` (sin código: fallo de red). */
export const errorDeConexion = (code, mensaje = code ?? 'xhr poll error') => {
  const err = new Error(mensaje);
  if (code) err.data = { code };
  return err;
};

export function crearSocketFalso({ url, opciones } = {}) {
  const bus = crearBus();
  const busManager = crearBus();

  const socket = {
    url,
    opciones,
    id: undefined,
    connected: false,
    desconectado: false,
    emitidos: [],
    enviados: [],
    on(evento, fn) {
      bus.on(evento, fn);
      return socket;
    },
    once(evento, fn) {
      bus.once(evento, fn);
      return socket;
    },
    off(evento, fn) {
      bus.off(evento, fn);
      return socket;
    },
    cantidad: (evento) => bus.cantidad(evento),
    emit: vi.fn((evento, ...args) => {
      socket.emitidos.push({ evento, args });
      return socket;
    }),
    /** `socket.timeout(ms).emit(evento, payload, (err, respuesta) => ...)`: el `ack` queda guardado para `simularAck*`. */
    timeout(timeoutMs) {
      return {
        emit(evento, ...args) {
          const ack = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : undefined;
          const payload = ack ? args.slice(0, -1)[0] : args[0];
          socket.enviados.push({ evento, payload, ack, timeoutMs });
          return true;
        },
      };
    },
    connect: vi.fn(() => {
      socket.desconectado = false;
      return socket;
    }),
    disconnect: vi.fn(() => {
      const estabaConectado = socket.connected;
      socket.connected = false;
      socket.desconectado = true;
      // Como el real: disconnect() manual dispara 'disconnect' con la razón 'io client disconnect'.
      if (estabaConectado) bus.disparar('disconnect', 'io client disconnect');
      return socket;
    }),
    io: {
      on(evento, fn) {
        busManager.on(evento, fn);
      },
      once(evento, fn) {
        busManager.once(evento, fn);
      },
      off(evento, fn) {
        busManager.off(evento, fn);
      },
      cantidad: (evento) => busManager.cantidad(evento),
    },

    // ---- Disparadores desde el test (siempre dentro de act) ----
    /** Dispara un evento del socket cualquiera: `simularEvento('chat:escribiendo', { activo: true })`. */
    simularEvento(evento, ...args) {
      act(() => bus.disparar(evento, ...args));
    },
    simularConexion() {
      act(() => {
        socket.connected = true;
        socket.id = 'socket-falso';
        bus.disparar('connect');
      });
    },
    simularDesconexion(razon = 'transport close') {
      act(() => {
        socket.connected = false;
        bus.disparar('disconnect', razon);
      });
    },
    /** `simularConnectError('TOKEN_INVALIDO')`; sin código simula un fallo de red (sin `err.data`). */
    simularConnectError(code, mensaje) {
      act(() => bus.disparar('connect_error', errorDeConexion(code, mensaje)));
    },
    simularReconnectAttempt(numero = 1) {
      act(() => busManager.disparar('reconnect_attempt', numero));
    },
    simularReconnectFailed() {
      act(() => busManager.disparar('reconnect_failed'));
    },
    simularBienvenida(respuesta = respuestaDePrueba({ intencion: 'bienvenida', texto: '¡Bienvenido!' })) {
      socket.simularEvento('chat:bienvenida', respuesta);
    },
    simularEscribiendo(activo = true) {
      socket.simularEvento('chat:escribiendo', { activo });
    },
    simularChatError(code, message = 'Error del chat') {
      socket.simularEvento('chat:error', { code, message });
    },

    // ---- Envíos y acks ----
    /** Envíos de `chat:mensaje` (payloads `{ id, texto, clinicaSlug }`). */
    mensajesEnviados: () => socket.enviados.filter((e) => e.evento === 'chat:mensaje').map((e) => e.payload),
    /** Último envío con ack (o el que está en `indice`, admite negativos). */
    envio(indice = -1) {
      const lista = socket.enviados;
      return lista.at(indice);
    },
    /** Llama al ack del envío con `(null, sobre)` (sobre completo del servidor). */
    simularAck(sobre, indice = -1) {
      const { ack } = socket.envio(indice);
      act(() => ack(null, sobre));
    },
    /** Ack de éxito: añade `enRespuestaA` con el id del envío salvo que se indique otro. */
    simularAckOk(respuesta = {}, { indice = -1, enRespuestaA } = {}) {
      const { payload } = socket.envio(indice);
      socket.simularAck(sobreExito({ ...respuestaDePrueba(respuesta), enRespuestaA: enRespuestaA ?? payload.id }), indice);
    },
    /** Ack con error del sobre: `simularAckError('DEMASIADOS_MENSAJES', { details: { reintentarEnSeg: 30 } })`. */
    simularAckError(code, { indice = -1, ...resto } = {}) {
      socket.simularAck(sobreError(code, resto), indice);
    },
    /** Ack con timeout: `socket.timeout(ms)` llama a `cb(new Error('operation has timed out'))`. */
    simularTimeoutAck(indice = -1) {
      const { ack } = socket.envio(indice);
      act(() => ack(new Error('operation has timed out')));
    },
  };

  return socket;
}

/**
 * `io` falso para `vi.mock('socket.io-client')`: cada llamada crea un socket falso nuevo y lo guarda en
 * `io.sockets`. Extras: `io.ultimoSocket()` y `io.reiniciar()`.
 */
export function crearIoFalso() {
  const io = vi.fn((url, opciones) => {
    const socket = crearSocketFalso({ url, opciones });
    io.sockets.push(socket);
    return socket;
  });
  io.sockets = [];
  io.ultimoSocket = () => io.sockets.at(-1);
  io.reiniciar = () => {
    io.sockets.length = 0;
  };
  return io;
}
