import { act, renderHook, waitFor } from '@testing-library/react';
import MockAdapter from 'axios-mock-adapter';
import { io } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../context/AuthContext';
import api from '../services/api';
import { respuestaDePrueba, sobreExito } from '../test/socketFalso';
import { MAX_MENSAJES, MSG_CLINICA_SUSPENDIDA, MSG_SESION_EXPIRADA, urlSocketChat } from '../utils/chat';
import { useChat } from './useChat';

vi.mock('socket.io-client', async () => {
  const { crearIoFalso } = await import('../test/socketFalso');
  return { io: crearIoFalso() };
});

const sesion = { token: 'jwt-1', logout: vi.fn() };
const wrapper = ({ children }) => (
  <AuthContext.Provider value={{ usuario: null, token: sesion.token, logout: sesion.logout }}>{children}</AuthContext.Provider>
);

let mock;

beforeEach(() => {
  io.reiniciar();
  sesion.token = 'jwt-1';
  sesion.logout = vi.fn();
  mock = new MockAdapter(api);
});

afterEach(() => {
  mock.restore();
});

/** Monta el hook con el chat abierto y devuelve también su socket (aún sin conectar). */
function montar(props = { activo: true, clinicaSlug: 'patitas-felices' }) {
  const r = renderHook((p) => useChat(p), { wrapper, initialProps: props });
  return { ...r, socket: io.ultimoSocket() };
}

/** Monta, conecta y recibe la bienvenida. */
function montarConectado(props) {
  const m = montar(props);
  m.socket.simularConexion();
  return m;
}

function enviar(r, texto) {
  let ok;
  act(() => {
    ok = r.result.current.enviar(texto);
  });
  return ok;
}

const textos = (r) => r.result.current.mensajes.map((m) => `${m.autor}:${m.texto}`);

describe('conexión', () => {
  it('es perezosa: no conecta hasta que `activo` es true, y luego se mantiene', () => {
    const r = renderHook((p) => useChat(p), { wrapper, initialProps: { activo: false, clinicaSlug: 'patitas-felices' } });
    expect(io).not.toHaveBeenCalled();
    expect(r.result.current.estado).toBe('sin_conexion');

    r.rerender({ activo: true, clinicaSlug: 'patitas-felices' });
    expect(io).toHaveBeenCalledTimes(1);
    expect(r.result.current.estado).toBe('conectando');

    r.rerender({ activo: false, clinicaSlug: 'patitas-felices' });
    r.rerender({ activo: true, clinicaSlug: 'patitas-felices' });
    expect(io).toHaveBeenCalledTimes(1);
    expect(io.ultimoSocket().desconectado).toBe(false);
  });

  it('llama a io() con la URL del chat y las opciones del plan', () => {
    const { socket } = montar();
    expect(io).toHaveBeenCalledWith(urlSocketChat(), {
      auth: { token: 'jwt-1', clinicaSlug: 'patitas-felices' },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.5,
    });
    expect(socket.url).toMatch(/\/chat$/);
  });

  it('sin clínica envía clinicaSlug undefined (nunca null ni cadena vacía)', () => {
    montar({ activo: true, clinicaSlug: '' });
    expect(io.ultimoSocket().opciones.auth).toEqual({ token: 'jwt-1', clinicaSlug: undefined });
  });

  it('sin token no conecta y no deja enviar', () => {
    sesion.token = null;
    const r = renderHook((p) => useChat(p), { wrapper, initialProps: { activo: true } });
    expect(io).not.toHaveBeenCalled();
    expect(r.result.current.estado).toBe('sin_conexion');
    expect(enviar(r, 'hola')).toBe(false);
    expect(r.result.current.mensajes).toEqual([]);
  });

  it('sin argumentos tampoco conecta (activo por defecto false)', () => {
    const r = renderHook(() => useChat(), { wrapper });
    expect(io).not.toHaveBeenCalled();
    expect(r.result.current.estado).toBe('sin_conexion');
  });

  it('estados: conectando -> conectado -> reconectando -> conectado', () => {
    const { result, socket } = montar();
    expect(result.current.estado).toBe('conectando');
    socket.simularConexion();
    expect(result.current.estado).toBe('conectado');
    socket.simularDesconexion('transport close');
    expect(result.current.estado).toBe('reconectando');
    socket.simularReconnectAttempt(1);
    expect(result.current.estado).toBe('reconectando');
    socket.simularConexion();
    expect(result.current.estado).toBe('conectado');
  });

  it('un cierre iniciado por el servidor deja «sin_conexion» (no se reconecta solo)', () => {
    const { result, socket } = montarConectado();
    socket.simularEscribiendo(true);
    expect(result.current.escribiendo).toBe(true);
    socket.simularDesconexion('io server disconnect');
    expect(result.current.estado).toBe('sin_conexion');
    expect(result.current.escribiendo).toBe(false);
  });

  it('un `disconnect` provocado por el cliente se ignora', () => {
    const { result, socket } = montarConectado();
    socket.simularDesconexion('io client disconnect');
    expect(result.current.estado).toBe('conectado');
  });

  it('`reconnect_attempt` no saca del modo respaldo', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: respuestaDePrueba({ intencion: 'bienvenida' }) });
    const { result, socket } = montar();
    socket.simularReconnectFailed();
    expect(result.current.estado).toBe('respaldo');
    socket.simularReconnectAttempt(2);
    expect(result.current.estado).toBe('respaldo');
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));
  });

  it('cambiar la identidad de `logout` no reconecta, pero se usa el último', () => {
    const { rerender, socket } = montarConectado();
    const nuevo = vi.fn();
    sesion.logout = nuevo;
    rerender({ activo: true, clinicaSlug: 'patitas-felices' });
    expect(io).toHaveBeenCalledTimes(1);
    socket.simularConnectError('TOKEN_INVALIDO');
    expect(nuevo).toHaveBeenCalledWith(MSG_SESION_EXPIRADA);
  });
});

describe('bienvenida', () => {
  it('chat:bienvenida añade el mensaje inicial del bot con sus sugerencias', () => {
    const { result, socket } = montarConectado();
    socket.simularBienvenida(
      respuestaDePrueba({
        intencion: 'bienvenida',
        texto: '¡Hola! ¿En qué te ayudo?',
        sugerencias: ['¿Qué servicios ofrecen?', 'Mis mascotas'],
        acciones: [{ etiqueta: 'Reservar', ruta: '/c/patitas-felices/reservar' }],
        clinica: { slug: 'patitas-felices', nombre: 'Patitas Felices' },
      }),
    );
    expect(result.current.mensajes).toHaveLength(1);
    expect(result.current.mensajes[0]).toMatchObject({
      autor: 'bot',
      texto: '¡Hola! ¿En qué te ayudo?',
      intencion: 'bienvenida',
      acciones: [{ etiqueta: 'Reservar', ruta: '/c/patitas-felices/reservar' }],
      clinica: { slug: 'patitas-felices', nombre: 'Patitas Felices' },
    });
    expect(result.current.mensajes[0].id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(result.current.sugerencias).toEqual(['¿Qué servicios ofrecen?', 'Mis mascotas']);
  });

  it('la bienvenida que el servidor repite al reconectar no se duplica', () => {
    const { result, socket } = montarConectado();
    socket.simularBienvenida();
    socket.simularDesconexion();
    socket.simularConexion();
    socket.simularBienvenida();
    expect(result.current.mensajes).toHaveLength(1);
  });

  it('una bienvenida sin texto se descarta', () => {
    const { result, socket } = montarConectado();
    socket.simularBienvenida({ intencion: 'bienvenida' });
    socket.simularEvento('chat:bienvenida', undefined);
    expect(result.current.mensajes).toEqual([]);
    expect(result.current.sugerencias).toEqual([]);
  });

  it('un bot sin `acciones`, `sugerencias` ni `clinica` normaliza los campos', () => {
    const { result, socket } = montarConectado();
    socket.simularBienvenida({ intencion: 'bienvenida', texto: 'Hola' });
    expect(result.current.mensajes[0]).toMatchObject({ acciones: [], sugerencias: [], clinica: null });
  });
});

describe('enviar y ack', () => {
  it('añade el mensaje del usuario, emite chat:mensaje con timeout de 8 s y muestra la respuesta del ack', () => {
    const { result, socket } = montarConectado();
    expect(enviar({ result }, '  ¿Qué servicios ofrecen?  ')).toBe(true);

    expect(result.current.enviando).toBe(true);
    expect(result.current.mensajes).toHaveLength(1);
    const usuario = result.current.mensajes[0];
    expect(usuario).toMatchObject({ autor: 'usuario', texto: '¿Qué servicios ofrecen?' });
    expect(usuario.id).toMatch(/^[A-Za-z0-9_-]{1,64}$/);

    expect(socket.enviados).toHaveLength(1);
    expect(socket.envio()).toMatchObject({ evento: 'chat:mensaje', timeoutMs: 8000 });
    expect(socket.envio().payload).toEqual({ id: usuario.id, texto: '¿Qué servicios ofrecen?', clinicaSlug: 'patitas-felices' });

    socket.simularEscribiendo(true);
    expect(result.current.escribiendo).toBe(true);

    socket.simularAckOk({
      intencion: 'servicios_clinica',
      texto: 'Servicios:\n• Consulta general',
      sugerencias: ['¿Dónde están ubicados?'],
      acciones: [{ etiqueta: 'Reservar', ruta: '/c/patitas-felices/reservar' }],
    });
    socket.simularEscribiendo(false);

    expect(result.current.enviando).toBe(false);
    expect(result.current.escribiendo).toBe(false);
    expect(result.current.mensajes).toHaveLength(2);
    expect(result.current.mensajes[1]).toMatchObject({
      autor: 'bot',
      texto: 'Servicios:\n• Consulta general',
      intencion: 'servicios_clinica',
      acciones: [{ etiqueta: 'Reservar', ruta: '/c/patitas-felices/reservar' }],
    });
    expect(result.current.sugerencias).toEqual(['¿Dónde están ubicados?']);
  });

  it('sin clínica el payload no lleva clinicaSlug', () => {
    const { result, socket } = montarConectado({ activo: true });
    enviar({ result }, 'hola');
    expect(socket.envio().payload.clinicaSlug).toBeUndefined();
  });

  it('un solo mensaje en vuelo: el segundo se rechaza hasta recibir la respuesta', () => {
    const { result, socket } = montarConectado();
    expect(enviar({ result }, 'uno')).toBe(true);
    expect(enviar({ result }, 'dos')).toBe(false);
    expect(socket.enviados).toHaveLength(1);

    socket.simularAckOk({ texto: 'r1' });
    expect(enviar({ result }, 'dos')).toBe(true);
    expect(socket.enviados).toHaveLength(2);
  });

  it('valida: vacío, solo espacios, no-cadena y más de 500 caracteres no salen; 500 sí', () => {
    const { result, socket } = montarConectado();
    expect(enviar({ result }, '')).toBe(false);
    expect(enviar({ result }, '   \n ')).toBe(false);
    expect(enviar({ result }, undefined)).toBe(false);
    expect(enviar({ result }, 42)).toBe(false);
    expect(enviar({ result }, 'a'.repeat(501))).toBe(false);
    expect(socket.enviados).toHaveLength(0);
    expect(result.current.mensajes).toEqual([]);

    expect(enviar({ result }, 'a'.repeat(500))).toBe(true);
    expect(socket.enviados).toHaveLength(1);
  });

  it('no deja enviar antes de abrir el chat (activo nunca fue true)', () => {
    const r = renderHook((p) => useChat(p), { wrapper, initialProps: { activo: false } });
    expect(enviar(r, 'hola')).toBe(false);
    expect(io).not.toHaveBeenCalled();
  });

  it('un ack duplicado (misma respuesta dos veces) se ignora', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'hola');
    socket.simularAckOk({ texto: 'Respuesta única' });
    socket.simularAckOk({ texto: 'Respuesta única' });
    expect(textos({ result })).toEqual(['usuario:hola', 'bot:Respuesta única']);
  });

  it('un ack cuyo `enRespuestaA` ya fue respondido se ignora y el envío actual sigue esperando', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'uno');
    const idUno = socket.envio().payload.id;
    socket.simularAckOk({ texto: 'r1' });

    enviar({ result }, 'dos');
    socket.simularAckOk({ texto: 'REPETIDA' }, { enRespuestaA: idUno });
    expect(textos({ result })).toEqual(['usuario:uno', 'bot:r1', 'usuario:dos']);
    expect(result.current.enviando).toBe(true);

    socket.simularAckOk({ texto: 'r2' });
    expect(textos({ result })).toEqual(['usuario:uno', 'bot:r1', 'usuario:dos', 'bot:r2']);
    expect(result.current.enviando).toBe(false);
  });

  it('un ack sin sobre válido se trata como ERROR_INTERNO (reintentable)', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'hola');
    socket.simularAck(undefined);
    const ultimo = result.current.mensajes.at(-1);
    expect(ultimo).toMatchObject({ autor: 'sistema', error: { code: 'ERROR_INTERNO', reintentable: true } });
    expect(result.current.puedeReintentar).toBe(true);
  });

  it('un éxito sin `texto` también es ERROR_INTERNO', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'hola');
    socket.simularAck(sobreExito({ enRespuestaA: socket.envio().payload.id }));
    expect(result.current.mensajes.at(-1).error.code).toBe('ERROR_INTERNO');
  });
});

describe('timeout y reintento', () => {
  it('timeout: mensaje de sistema con «Reintentar»; reintentar() reenvía el mismo id sin duplicar el mensaje del usuario', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'hola');
    const id = socket.envio().payload.id;

    socket.simularTimeoutAck();
    expect(result.current.enviando).toBe(false);
    expect(result.current.puedeReintentar).toBe(true);
    expect(result.current.mensajes.at(-1)).toMatchObject({
      autor: 'sistema',
      texto: expect.stringMatching(/tardó demasiado/),
      error: { code: 'TIMEOUT', reintentable: true },
    });

    let ok;
    act(() => {
      ok = result.current.reintentar();
    });
    expect(ok).toBe(true);
    expect(socket.enviados).toHaveLength(2);
    expect(socket.envio().payload).toEqual({ id, texto: 'hola', clinicaSlug: 'patitas-felices' });
    expect(result.current.enviando).toBe(true);
    expect(result.current.puedeReintentar).toBe(false);
    expect(textos({ result })).toEqual(['usuario:hola']); // el aviso desaparece y no se repite el mensaje

    socket.simularAckOk({ texto: 'Ahora sí' });
    expect(textos({ result })).toEqual(['usuario:hola', 'bot:Ahora sí']);
  });

  it('el ack tardío del envío que ya agotó el tiempo se ignora', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'hola');
    const primero = socket.envio();
    socket.simularTimeoutAck();

    act(() => primero.ack(null, sobreExito({ ...respuestaDePrueba({ texto: 'tarde' }), enRespuestaA: primero.payload.id })));
    expect(textos({ result })).toEqual(['usuario:hola', expect.stringMatching(/^sistema:/)]);
  });

  it('reintentar() sin fallo previo o con un envío en vuelo devuelve false', () => {
    const { result, socket } = montarConectado();
    let ok;
    act(() => {
      ok = result.current.reintentar();
    });
    expect(ok).toBe(false);

    enviar({ result }, 'hola');
    socket.simularTimeoutAck();
    act(() => {
      result.current.reintentar();
    });
    act(() => {
      ok = result.current.reintentar(); // ya hay uno en vuelo
    });
    expect(ok).toBe(false);
    expect(socket.enviados).toHaveLength(2);
  });

  it('enviar un mensaje nuevo en vez de reintentar retira el aviso y descarta el reintento', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'uno');
    socket.simularTimeoutAck();
    enviar({ result }, 'dos');
    expect(textos({ result })).toEqual(['usuario:uno', 'usuario:dos']);
    socket.simularAckOk({ texto: 'r2' });

    let ok;
    act(() => {
      ok = result.current.reintentar();
    });
    expect(ok).toBe(false);
  });
});

describe('errores del sobre', () => {
  it.each([
    ['VALIDATION_ERROR', /entre 1 y 500/, false],
    ['CLINICA_NO_ENCONTRADA', /ya no está disponible/, false],
    ['ERROR_INTERNO', /problema/, true],
  ])('%s -> mensaje de sistema legible (reintentable: %s)', (code, texto, reintentable) => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'hola');
    socket.simularAckError(code, { details: code === 'VALIDATION_ERROR' ? [{ campo: 'texto', mensaje: 'x' }] : undefined });

    expect(result.current.enviando).toBe(false);
    expect(result.current.mensajes.at(-1)).toMatchObject({ autor: 'sistema', texto: expect.stringMatching(texto), error: { code, reintentable } });
    expect(result.current.puedeReintentar).toBe(reintentable);
  });

  it('DEMASIADOS_MENSAJES muestra la espera de details.reintentarEnSeg y no es reintentable', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'hola');
    socket.simularAckError('DEMASIADOS_MENSAJES', { details: { reintentarEnSeg: 25 } });

    const ultimo = result.current.mensajes.at(-1);
    expect(ultimo.autor).toBe('sistema');
    expect(ultimo.texto).toMatch(/demasiados mensajes/);
    expect(ultimo.texto).toMatch(/en 25 segundos/);
    expect(ultimo.error).toEqual({ code: 'DEMASIADOS_MENSAJES', details: { reintentarEnSeg: 25 }, reintentable: false });
    expect(result.current.puedeReintentar).toBe(false);
    expect(enviar({ result }, 'otra vez')).toBe(true); // se puede volver a escribir
  });

  it('un código de sesión dentro del ack también cierra la sesión', () => {
    const { result, socket } = montarConectado();
    enviar({ result }, 'hola');
    socket.simularAckError('USUARIO_INACTIVO');
    expect(sesion.logout).toHaveBeenCalledWith(MSG_SESION_EXPIRADA);
    expect(result.current.mensajes.at(-1).autor).toBe('usuario');
  });
});

describe('respaldo REST', () => {
  const bienvenidaRest = respuestaDePrueba({ intencion: 'bienvenida', texto: 'Hola desde REST', sugerencias: ['¿Dónde están ubicados?'] });

  it('reconnect_failed -> «respaldo»: corta el socket y pide la bienvenida por REST', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: bienvenidaRest });
    const { result, socket } = montar();
    socket.simularReconnectFailed();

    expect(result.current.estado).toBe('respaldo');
    expect(socket.disconnect).toHaveBeenCalled();
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));
    expect(result.current.mensajes[0]).toMatchObject({ autor: 'bot', texto: 'Hola desde REST', intencion: 'bienvenida' });
    expect(result.current.sugerencias).toEqual(['¿Dónde están ubicados?']);
    expect(mock.history.get[0].params).toEqual({ clinicaSlug: 'patitas-felices' });
  });

  it('tras 3 connect_error que no son de autenticación pasa a respaldo (con 2 solo «reconectando»)', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: bienvenidaRest });
    const { result, socket } = montar();
    socket.simularConnectError();
    expect(result.current.estado).toBe('reconectando');
    socket.simularConnectError('ERROR_INTERNO');
    expect(result.current.estado).toBe('reconectando');
    socket.simularConnectError();
    expect(result.current.estado).toBe('respaldo');
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));
  });

  it('una conexión exitosa reinicia el contador de errores', () => {
    const { result, socket } = montar();
    socket.simularConnectError();
    socket.simularConnectError();
    socket.simularConexion();
    socket.simularConnectError();
    socket.simularConnectError();
    expect(result.current.estado).toBe('reconectando');
  });

  it('DEMASIADAS_CONEXIONES pasa de inmediato a respaldo', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: bienvenidaRest });
    const { result, socket } = montar();
    socket.simularConnectError('DEMASIADAS_CONEXIONES');
    expect(result.current.estado).toBe('respaldo');
    expect(sesion.logout).not.toHaveBeenCalled();
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));
  });

  it('si la bienvenida ya llegó por el socket no se vuelve a pedir por REST', () => {
    const { result, socket } = montarConectado();
    socket.simularBienvenida();
    socket.simularReconnectFailed();
    expect(result.current.estado).toBe('respaldo');
    expect(mock.history.get).toHaveLength(0);
    expect(result.current.mensajes).toHaveLength(1);
  });

  it('en respaldo enviar usa POST /chatbot/mensajes y muestra la respuesta', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: bienvenidaRest });
    mock.onPost('/chatbot/mensajes').reply(200, {
      success: true,
      data: respuestaDePrueba({ intencion: 'servicios_clinica', texto: 'Estos son los servicios', sugerencias: ['Mis mascotas'] }),
    });
    const { result, socket } = montar();
    socket.simularReconnectFailed();
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));

    enviar({ result }, '¿Qué servicios ofrecen?');
    expect(result.current.enviando).toBe(true);
    expect(result.current.escribiendo).toBe(true);
    expect(socket.enviados).toHaveLength(0);

    await waitFor(() => expect(result.current.enviando).toBe(false));
    expect(result.current.escribiendo).toBe(false);
    expect(textos({ result }).slice(1)).toEqual(['usuario:¿Qué servicios ofrecen?', 'bot:Estos son los servicios']);
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ texto: '¿Qué servicios ofrecen?', clinicaSlug: 'patitas-felices' });
    expect(result.current.sugerencias).toEqual(['Mis mascotas']);
  });

  it('en respaldo un 429 DEMASIADOS_MENSAJES muestra la espera', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: bienvenidaRest });
    mock
      .onPost('/chatbot/mensajes')
      .reply(429, { success: false, message: 'x', error: { code: 'DEMASIADOS_MENSAJES', details: { reintentarEnSeg: 12 } } });
    const { result, socket } = montar();
    socket.simularReconnectFailed();
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));

    enviar({ result }, 'hola');
    await waitFor(() => expect(result.current.enviando).toBe(false));
    expect(result.current.mensajes.at(-1)).toMatchObject({
      autor: 'sistema',
      texto: expect.stringMatching(/en 12 segundos/),
      error: { code: 'DEMASIADOS_MENSAJES', reintentable: false },
    });
  });

  it('en respaldo un fallo de red es reintentable y reintentar() vuelve a llamar por REST', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: bienvenidaRest });
    mock.onPost('/chatbot/mensajes').timeoutOnce();
    mock.onPost('/chatbot/mensajes').reply(200, { success: true, data: respuestaDePrueba({ texto: 'Recuperado' }) });
    const { result, socket } = montar();
    socket.simularReconnectFailed();
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));

    enviar({ result }, 'hola');
    await waitFor(() => expect(result.current.puedeReintentar).toBe(true));
    expect(result.current.mensajes.at(-1).error).toMatchObject({ code: 'TIMEOUT', reintentable: true });

    act(() => {
      result.current.reintentar();
    });
    await waitFor(() => expect(result.current.enviando).toBe(false));
    expect(textos({ result }).slice(1)).toEqual(['usuario:hola', 'bot:Recuperado']);
    expect(mock.history.post).toHaveLength(2);
  });

  it('en respaldo un error sin respuesta del servidor se reporta con un mensaje de sistema', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: bienvenidaRest });
    mock.onPost('/chatbot/mensajes').networkError();
    const { result, socket } = montar();
    socket.simularReconnectFailed();
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));

    enviar({ result }, 'hola');
    await waitFor(() => expect(result.current.enviando).toBe(false));
    expect(result.current.mensajes.at(-1).autor).toBe('sistema');
  });

  it('si la bienvenida REST falla se avisa con un mensaje de sistema', async () => {
    mock
      .onGet('/chatbot/bienvenida')
      .reply(404, { success: false, message: 'x', error: { code: 'CLINICA_NO_ENCONTRADA' } });
    const { result, socket } = montar();
    socket.simularReconnectFailed();
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));
    expect(result.current.mensajes[0]).toMatchObject({ autor: 'sistema', error: { code: 'CLINICA_NO_ENCONTRADA', reintentable: false } });
  });

  it('tras un cierre del servidor («sin_conexion») también se envía por REST', async () => {
    mock.onPost('/chatbot/mensajes').reply(200, { success: true, data: respuestaDePrueba({ texto: 'Por REST' }) });
    const { result, socket } = montarConectado();
    socket.simularDesconexion('io server disconnect');
    enviar({ result }, 'hola');
    await waitFor(() => expect(result.current.enviando).toBe(false));
    expect(textos({ result })).toEqual(['usuario:hola', 'bot:Por REST']);
    expect(socket.enviados).toHaveLength(0);
  });

  it('reconectar() reabre el socket desde el respaldo conservando la conversación', async () => {
    mock.onGet('/chatbot/bienvenida').reply(200, { success: true, data: bienvenidaRest });
    const { result, socket } = montar();
    socket.simularReconnectFailed();
    await waitFor(() => expect(result.current.mensajes).toHaveLength(1));

    act(() => result.current.reconectar());
    expect(io).toHaveBeenCalledTimes(2);
    const nuevo = io.ultimoSocket();
    expect(nuevo).not.toBe(socket);
    expect(result.current.estado).toBe('conectando');
    nuevo.simularConexion();
    nuevo.simularBienvenida();
    expect(result.current.estado).toBe('conectado');
    expect(result.current.mensajes).toHaveLength(1); // la bienvenida no se duplica

    enviar({ result }, 'hola');
    expect(nuevo.enviados).toHaveLength(1);
  });
});

describe('cierre de sesión', () => {
  it.each(['TOKEN_INVALIDO', 'USUARIO_INACTIVO'])('connect_error %s -> logout con el aviso de sesión expirada', (code) => {
    const { result, socket } = montar();
    socket.simularConnectError(code);
    expect(sesion.logout).toHaveBeenCalledTimes(1);
    expect(sesion.logout).toHaveBeenCalledWith('Tu sesión expiró. Inicia sesión de nuevo.');
    expect(socket.disconnect).toHaveBeenCalled();
    expect(result.current.estado).toBe('sin_conexion');
  });

  it('connect_error CLINICA_SUSPENDIDA -> logout con el aviso de clínica suspendida de AuthContext', () => {
    const { socket } = montar();
    socket.simularConnectError('CLINICA_SUSPENDIDA');
    expect(sesion.logout).toHaveBeenCalledWith('Tu clínica está suspendida. Contacta al administrador de la plataforma.');
    expect(MSG_CLINICA_SUSPENDIDA).toBe('Tu clínica está suspendida. Contacta al administrador de la plataforma.');
  });

  it.each([
    ['TOKEN_INVALIDO', MSG_SESION_EXPIRADA],
    ['USUARIO_INACTIVO', MSG_SESION_EXPIRADA],
    ['CLINICA_SUSPENDIDA', MSG_CLINICA_SUSPENDIDA],
  ])('chat:error %s -> logout', (code, aviso) => {
    const { result, socket } = montarConectado();
    socket.simularChatError(code, 'mensaje del servidor');
    expect(sesion.logout).toHaveBeenCalledWith(aviso);
    expect(result.current.estado).toBe('sin_conexion');
    expect(result.current.mensajes).toEqual([]);
  });

  it('chat:error con otro código se muestra como mensaje de sistema (sin logout ni reintento)', () => {
    const { result, socket } = montarConectado();
    socket.simularChatError('ERROR_INTERNO');
    socket.simularChatError();
    expect(sesion.logout).not.toHaveBeenCalled();
    expect(result.current.mensajes).toHaveLength(2);
    expect(result.current.mensajes[0]).toMatchObject({ autor: 'sistema', error: { code: 'ERROR_INTERNO', reintentable: false } });
    expect(result.current.puedeReintentar).toBe(false);
  });

  it('no se cuentan como fallos de red los errores de autenticación', () => {
    const { result, socket } = montar();
    socket.simularConnectError('TOKEN_INVALIDO');
    expect(result.current.estado).toBe('sin_conexion');
    expect(io).toHaveBeenCalledTimes(1);
  });
});

describe('límites en memoria', () => {
  it('conserva como máximo 100 mensajes (los más recientes)', () => {
    const { result, socket } = montarConectado();
    for (let i = 0; i < 105; i += 1) {
      enviar({ result }, `pregunta ${i}`);
      socket.simularAckOk({ texto: `respuesta ${i}` });
    }
    expect(MAX_MENSAJES).toBe(100);
    expect(result.current.mensajes).toHaveLength(100);
    expect(result.current.mensajes.at(-1).texto).toBe('respuesta 104');
    expect(result.current.mensajes.some((m) => m.texto === 'pregunta 0')).toBe(false);
  });
});

describe('cambio de clínica o de sesión', () => {
  it('cambiar clinicaSlug desconecta, vacía la conversación y reconecta con la nueva clínica', () => {
    const { result, rerender, socket } = montarConectado();
    socket.simularBienvenida();
    enviar({ result }, 'hola');
    const envioViejo = socket.envio();
    expect(result.current.mensajes).toHaveLength(2);

    rerender({ activo: true, clinicaSlug: 'otra-clinica' });

    expect(socket.disconnect).toHaveBeenCalled();
    expect(socket.cantidad('connect')).toBe(0);
    expect(io).toHaveBeenCalledTimes(2);
    const nuevo = io.ultimoSocket();
    expect(nuevo.opciones.auth).toEqual({ token: 'jwt-1', clinicaSlug: 'otra-clinica' });
    expect(result.current.mensajes).toEqual([]);
    expect(result.current.enviando).toBe(false);
    expect(result.current.estado).toBe('conectando');

    // La respuesta tardía del chat anterior no se cuela en la conversación nueva.
    act(() => envioViejo.ack(null, sobreExito({ ...respuestaDePrueba({ texto: 'vieja' }), enRespuestaA: envioViejo.payload.id })));
    expect(result.current.mensajes).toEqual([]);

    nuevo.simularConexion();
    nuevo.simularBienvenida(respuestaDePrueba({ intencion: 'bienvenida', texto: 'Bienvenido a otra clínica' }));
    expect(textos({ result })).toEqual(['bot:Bienvenido a otra clínica']);
  });

  it('cambiar el token reinicia y reconecta con el token nuevo', () => {
    const { result, rerender, socket } = montarConectado();
    socket.simularBienvenida();
    sesion.token = 'jwt-2';
    rerender({ activo: true, clinicaSlug: 'patitas-felices' });

    expect(io).toHaveBeenCalledTimes(2);
    expect(io.ultimoSocket().opciones.auth.token).toBe('jwt-2');
    expect(result.current.mensajes).toEqual([]);
    expect(socket.desconectado).toBe(true);
  });

  it('al perder el token (logout) desconecta, vacía y queda «sin_conexion»', () => {
    const { result, rerender, socket } = montarConectado();
    socket.simularBienvenida();
    sesion.token = null;
    rerender({ activo: true, clinicaSlug: 'patitas-felices' });

    expect(socket.desconectado).toBe(true);
    expect(io).toHaveBeenCalledTimes(1);
    expect(result.current.estado).toBe('sin_conexion');
    expect(result.current.mensajes).toEqual([]);
  });

  it('una respuesta REST que llega después del cambio de clínica se descarta', async () => {
    let responder;
    mock.onGet('/chatbot/bienvenida').reply(() => new Promise((resolve) => (responder = () => resolve([200, { success: true, data: respuestaDePrueba({ texto: 'vieja' }) }]))));
    const { result, rerender, socket } = montar();
    socket.simularReconnectFailed();
    await waitFor(() => expect(responder).toBeDefined());

    rerender({ activo: true, clinicaSlug: 'otra-clinica' });
    await act(async () => {
      responder();
    });
    expect(result.current.mensajes).toEqual([]);
  });
});

describe('limpieza', () => {
  it('al desmontar hace disconnect() y quita todos los listeners', () => {
    const { unmount, socket } = montarConectado();
    expect(socket.cantidad('connect')).toBe(1);
    expect(socket.io.cantidad('reconnect_failed')).toBe(1);

    unmount();

    expect(socket.disconnect).toHaveBeenCalled();
    ['connect', 'connect_error', 'disconnect', 'chat:bienvenida', 'chat:escribiendo', 'chat:error'].forEach((evento) => {
      expect(socket.cantidad(evento)).toBe(0);
    });
    ['reconnect_attempt', 'reconnect_failed'].forEach((evento) => expect(socket.io.cantidad(evento)).toBe(0));
  });

  it('tras desmontar los eventos tardíos no lanzan ni tocan el estado', () => {
    const { unmount, socket } = montarConectado();
    unmount();
    expect(() => {
      socket.simularEscribiendo(true);
      socket.simularBienvenida();
      socket.simularConnectError('TOKEN_INVALIDO');
    }).not.toThrow();
    expect(sesion.logout).not.toHaveBeenCalled();
  });
});
