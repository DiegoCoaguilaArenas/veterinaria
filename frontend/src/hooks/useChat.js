import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from '../context/AuthContext';
import { extraerError } from '../services/api';
import { enviarMensaje, obtenerBienvenida } from '../services/chatService';
import {
  MAX_MENSAJES,
  MAX_TEXTO_CHAT,
  MSG_CLINICA_SUSPENDIDA,
  MSG_SESION_EXPIRADA,
  mensajeErrorChat,
  nuevoIdMensaje,
  urlSocketChat,
} from '../utils/chat';

/*
 * Chat con el asistente: Socket.io (namespace /chat) con respaldo REST (docs/PLAN_CHATBOT.md, §3, §4 y §8).
 *
 *   const { estado, mensajes, escribiendo, enviando, sugerencias, puedeReintentar,
 *           enviar, reintentar, reconectar } = useChat({ clinicaSlug, activo });
 *
 * - Conexión PEREZOSA: no se abre el socket hasta la primera vez que `activo` es true (después se mantiene
 *   aunque `activo` vuelva a false). Sin `token` (sesión) no conecta. Cambiar `clinicaSlug` o el token
 *   vacía la conversación y reconecta.
 * - `estado`: 'conectando' | 'conectado' | 'reconectando' | 'respaldo' | 'sin_conexion'.
 *     · 'sin_conexion': aún no se abrió el chat, no hay sesión o el servidor cerró la conexión
 *       (`reconectar()` la reabre).
 *     · 'respaldo': el socket no es viable (`reconnect_failed`, 3 `connect_error` que no son de
 *       autenticación o DEMASIADAS_CONEXIONES); los mensajes viajan por REST.
 * - Un mensaje es `{ id, autor: 'usuario' | 'bot' | 'sistema', texto, acciones?, sugerencias?, intencion?, clinica?, error? }`:
 *     · usuario: `{ id, autor, texto }`.
 *     · bot: `{ id, autor, texto, acciones: [{ etiqueta, ruta }], sugerencias: string[], intencion, clinica }`
 *       (la bienvenida tiene `intencion: 'bienvenida'`).
 *     · sistema (errores): `{ id, autor, texto, error: { code, details?, reintentable } }`. Con
 *       `error.reintentable === true` la interfaz ofrece «Reintentar» (`reintentar()`).
 *   Se conservan como máximo MAX_MENSAJES (100); la UI debe tratar `texto` SIEMPRE como texto plano.
 * - `enviar(texto)` -> true si el mensaje salió; false si es vacío, supera 500 caracteres, hay otro mensaje en
 *   vuelo o no hay sesión/chat abierto. `reintentar()` reenvía el último mensaje fallido (mismo id).
 */

const TIMEOUT_ACK_MS = 8000;
const MAX_ERRORES_CONEXION = 3;
const CODIGOS_SESION = ['TOKEN_INVALIDO', 'USUARIO_INACTIVO', 'CLINICA_SUSPENDIDA'];
const CODIGOS_REINTENTABLES = ['TIMEOUT', 'SIN_RED', 'ERROR_INTERNO'];

const mensajeDeBot = (data) => ({
  id: nuevoIdMensaje(),
  autor: 'bot',
  texto: data.texto,
  acciones: Array.isArray(data.acciones) ? data.acciones : [],
  sugerencias: Array.isArray(data.sugerencias) ? data.sugerencias : [],
  intencion: data.intencion,
  clinica: data.clinica ?? null,
});

const mensajeDeSistema = (code, details, reintentable = false) => ({
  id: nuevoIdMensaje(),
  autor: 'sistema',
  texto: mensajeErrorChat(code, details),
  error: { code, ...(details === undefined || details === null ? {} : { details }), reintentable },
});

export function useChat({ clinicaSlug, activo = false } = {}) {
  const { token, logout } = useAuth();
  const slug = clinicaSlug || undefined;

  const [yaActivado, setYaActivado] = useState(Boolean(activo));
  const [estado, setEstado] = useState('sin_conexion');
  const [mensajes, setMensajes] = useState([]);
  const [escribiendo, setEscribiendo] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [intento, setIntento] = useState(0);

  const estadoRef = useRef('sin_conexion');
  const socketRef = useRef(null);
  const generacion = useRef(0); // sube al reiniciar la conversación: las respuestas tardías de la anterior se descartan
  const pendiente = useRef(null); // { id, texto, clinicaSlug } del único mensaje en vuelo
  const ultimoFallo = useRef(null); // mensaje que se puede reintentar
  const respondidos = useRef(new Set());
  const bienvenidaMostrada = useRef(false);
  const claveRef = useRef(`${token ?? ''}|${slug ?? ''}`);
  const logoutRef = useRef(logout);

  useEffect(() => {
    logoutRef.current = logout;
  }, [logout]);

  useEffect(() => {
    if (activo) setYaActivado(true);
  }, [activo]);

  const cambiarEstado = useCallback((nuevo) => {
    estadoRef.current = nuevo;
    setEstado(nuevo);
  }, []);

  const agregar = useCallback((mensaje) => {
    setMensajes((previos) => [...previos, mensaje].slice(-MAX_MENSAJES));
  }, []);

  const reiniciar = useCallback(() => {
    generacion.current += 1;
    pendiente.current = null;
    ultimoFallo.current = null;
    respondidos.current = new Set();
    bienvenidaMostrada.current = false;
    setMensajes([]);
    setEscribiendo(false);
    setEnviando(false);
  }, []);

  /** Sesión inválida o clínica suspendida: cierra la sesión con el aviso adecuado. */
  const manejarSesion = useCallback((code) => {
    if (!CODIGOS_SESION.includes(code)) return false;
    logoutRef.current(code === 'CLINICA_SUSPENDIDA' ? MSG_CLINICA_SUSPENDIDA : MSG_SESION_EXPIRADA);
    return true;
  }, []);

  const mostrarBienvenida = useCallback(
    (data) => {
      if (bienvenidaMostrada.current || typeof data?.texto !== 'string') return;
      bienvenidaMostrada.current = true;
      agregar(mensajeDeBot(data));
    },
    [agregar],
  );

  const cargarBienvenidaRest = useCallback(
    (slugActual, gen) => {
      obtenerBienvenida(slugActual)
        .then((data) => {
          if (gen === generacion.current) mostrarBienvenida(data);
        })
        .catch((err) => {
          if (gen === generacion.current) agregar(mensajeDeSistema(extraerError(err).codigo));
        });
    },
    [mostrarBienvenida, agregar],
  );

  /** Procesa la respuesta de un envío (ack del socket o REST con el mismo sobre). */
  const resolver = useCallback(
    (idEmision, gen, err, res) => {
      if (gen !== generacion.current) return;
      const idRespondido = res?.data?.enRespuestaA ?? idEmision;
      // Un ack tardío o repetido (de un mensaje ya respondido o que ya no está en vuelo) se ignora.
      if (pendiente.current?.id !== idEmision || respondidos.current.has(idRespondido)) return;

      const envio = pendiente.current;
      pendiente.current = null;
      setEnviando(false);
      setEscribiendo(false);

      if (err) {
        ultimoFallo.current = envio;
        agregar(mensajeDeSistema('TIMEOUT', undefined, true));
        return;
      }
      if (res?.success && typeof res.data?.texto === 'string') {
        respondidos.current.add(idRespondido);
        agregar(mensajeDeBot(res.data));
        return;
      }
      const code = res?.error?.code ?? 'ERROR_INTERNO';
      if (manejarSesion(code)) return;
      const reintentable = CODIGOS_REINTENTABLES.includes(code);
      // Un fallo reintentable no cuenta como respondido: el reintento reutiliza el mismo id.
      if (reintentable) ultimoFallo.current = envio;
      else respondidos.current.add(idRespondido);
      agregar(mensajeDeSistema(code, res?.error?.details, reintentable));
    },
    [agregar, manejarSesion],
  );

  /** Envía por el socket (conectado o en reconexión) o por REST (respaldo / sin socket). */
  const despachar = useCallback(
    (envio) => {
      const gen = generacion.current;
      const socket = socketRef.current;
      pendiente.current = envio;
      setEnviando(true);
      // Los avisos «Reintentar» anteriores dejan de tener sentido en cuanto sale otro envío.
      setMensajes((previos) => (previos.some((m) => m.error?.reintentable) ? previos.filter((m) => !m.error?.reintentable) : previos));

      const porRest = !socket || estadoRef.current === 'respaldo' || estadoRef.current === 'sin_conexion';
      if (porRest) {
        setEscribiendo(true);
        enviarMensaje({ texto: envio.texto, clinicaSlug: envio.clinicaSlug })
          .then((data) => resolver(envio.id, gen, null, { success: true, data }))
          .catch((error) => {
            const { codigo, detalles } = extraerError(error);
            resolver(envio.id, gen, null, { success: false, error: { code: codigo, details: detalles ?? undefined } });
          });
        return;
      }
      socket
        .timeout(TIMEOUT_ACK_MS)
        .emit('chat:mensaje', { id: envio.id, texto: envio.texto, clinicaSlug: envio.clinicaSlug }, (err, res) =>
          resolver(envio.id, gen, err, res),
        );
    },
    [resolver],
  );

  // Conexión: se abre la primera vez que `activo` es true y se rehace al cambiar token, clínica o `reconectar()`.
  useEffect(() => {
    if (!yaActivado) return undefined;

    const clave = `${token ?? ''}|${slug ?? ''}`;
    if (claveRef.current !== clave) {
      claveRef.current = clave;
      reiniciar();
    }
    if (!token) {
      cambiarEstado('sin_conexion');
      return undefined;
    }

    cambiarEstado('conectando');
    const socket = io(urlSocketChat(), {
      auth: { token, clinicaSlug: slug },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.5,
    });
    socketRef.current = socket;
    const gen = generacion.current;
    let erroresSeguidos = 0;

    const pasarARespaldo = () => {
      if (estadoRef.current === 'respaldo') return;
      cambiarEstado('respaldo');
      setEscribiendo(false);
      socket.disconnect();
      if (!bienvenidaMostrada.current) cargarBienvenidaRest(slug, gen);
    };

    const cerrarPorSesion = (code) => {
      if (!manejarSesion(code)) return false;
      cambiarEstado('sin_conexion');
      socket.disconnect();
      return true;
    };

    const oyentes = {
      connect: () => {
        erroresSeguidos = 0;
        cambiarEstado('conectado');
      },
      connect_error: (err) => {
        const code = err?.data?.code;
        if (cerrarPorSesion(code)) return;
        if (code === 'DEMASIADAS_CONEXIONES') {
          pasarARespaldo();
          return;
        }
        erroresSeguidos += 1;
        if (erroresSeguidos >= MAX_ERRORES_CONEXION) pasarARespaldo();
        else cambiarEstado('reconectando');
      },
      disconnect: (razon) => {
        if (razon === 'io client disconnect') return;
        setEscribiendo(false);
        // 'io server disconnect': el servidor cerró y el cliente no reintenta solo; el resto se reconecta.
        cambiarEstado(razon === 'io server disconnect' ? 'sin_conexion' : 'reconectando');
      },
      'chat:bienvenida': mostrarBienvenida,
      'chat:escribiendo': (payload) => setEscribiendo(Boolean(payload?.activo)),
      'chat:error': (payload) => {
        const code = payload?.code ?? 'ERROR_INTERNO';
        if (cerrarPorSesion(code)) return;
        agregar(mensajeDeSistema(code));
      },
    };
    const oyentesManager = {
      reconnect_attempt: () => {
        if (estadoRef.current !== 'respaldo') cambiarEstado('reconectando');
      },
      reconnect_failed: pasarARespaldo,
    };
    Object.entries(oyentes).forEach(([evento, fn]) => socket.on(evento, fn));
    Object.entries(oyentesManager).forEach(([evento, fn]) => socket.io.on(evento, fn));

    return () => {
      Object.entries(oyentes).forEach(([evento, fn]) => socket.off(evento, fn));
      Object.entries(oyentesManager).forEach(([evento, fn]) => socket.io.off(evento, fn));
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [yaActivado, token, slug, intento, reiniciar, cambiarEstado, agregar, manejarSesion, mostrarBienvenida, cargarBienvenidaRest]);

  const enviar = useCallback(
    (texto) => {
      const limpio = typeof texto === 'string' ? texto.trim() : '';
      if (!limpio || limpio.length > MAX_TEXTO_CHAT) return false;
      if (!token || !yaActivado || pendiente.current) return false;

      const id = nuevoIdMensaje();
      ultimoFallo.current = null;
      agregar({ id, autor: 'usuario', texto: limpio });
      despachar({ id, texto: limpio, clinicaSlug: slug });
      return true;
    },
    [token, yaActivado, slug, agregar, despachar],
  );

  const reintentar = useCallback(() => {
    const envio = ultimoFallo.current;
    if (!envio || pendiente.current) return false;
    ultimoFallo.current = null;
    despachar(envio);
    return true;
  }, [despachar]);

  /** Reabre el socket (p. ej. desde «respaldo» o «sin_conexion»). La conversación se conserva. */
  const reconectar = useCallback(() => setIntento((n) => n + 1), []);

  const sugerencias = useMemo(() => {
    for (let i = mensajes.length - 1; i >= 0; i -= 1) {
      if (mensajes[i].autor === 'bot') return mensajes[i].sugerencias ?? [];
    }
    return [];
  }, [mensajes]);

  const ultimo = mensajes[mensajes.length - 1];
  const puedeReintentar = !enviando && Boolean(ultimo?.error?.reintentable);

  return { estado, mensajes, escribiendo, enviando, sugerencias, puedeReintentar, enviar, reintentar, reconectar };
}
