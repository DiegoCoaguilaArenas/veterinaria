'use strict';

/**
 * Prueba de humo del chat en tiempo real (Socket.io, namespace /chat). Postman no habla Socket.io
 * de forma automatizable, así que este script hace de "carpeta de WebSocket" de la colección.
 *
 *   npm run chat:test                      arranca el servidor de prueba (Prisma en memoria, puerto 3100),
 *                                          ejecuta las comprobaciones y lo cierra
 *   npm run chat:test -- --puerto=3200     otro puerto
 *   require('./probar-chat')               { probarChat({ urlBase }) } contra un servidor YA levantado
 *                                          (lo usa probar-con-fake.js antes de las pasadas de Newman)
 *
 * Qué comprueba (usuario del seed: cliente@vetsaas.test, clínica patitas-felices):
 *   1. login REST con fetch;
 *   2. handshake con auth { token, clinicaSlug } y evento `chat:bienvenida`;
 *   3. cinco mensajes con ack: «hola» -> saludo; «¿Qué servicios ofrecen?» -> «Consulta general»;
 *      «mis mascotas» -> «Firulais»; «mi perro vomita» -> consejo_medico; «xyzzy» -> no_entendido;
 *   4. el límite de mensajes: un cliente recién registrado recibe DEMASIADOS_MENSAJES en el mensaje 21;
 *   5. la sesión se revalida en cada mensaje: un veterinario desactivado a mitad de conversación
 *      recibe USUARIO_INACTIVO y el servidor lo desconecta;
 *   6. una conexión sin token es rechazada con TOKEN_INVALIDO.
 * El cliente del seed consume 5 mensajes de su cupo (20 por minuto); los pasos 4 y 5 usan usuarios
 * nuevos (con su propio cupo). Siempre cierra los sockets. Código de salida 1 si algo falla.
 *
 * Variables opcionales: POSTMAN_FAKE_PORT (puerto por defecto), PASSWORD_SEED (contraseña del seed),
 * CHAT_MAX_MENSAJES (límite que se espera en el paso 4; por defecto 20).
 */

const { io: crearCliente } = require('socket.io-client');

const EMAIL_CLIENTE = 'cliente@vetsaas.test';
const EMAIL_ADMIN_PATITAS = 'admin.patitas@vetsaas.test';
const LIMITE_MENSAJES = Number(process.env.CHAT_MAX_MENSAJES) || 20;
const PASSWORD_SEED = process.env.PASSWORD_SEED || 'Demo1234'; // contraseña de desarrollo de prisma/seed.js
const SLUG_CLINICA = 'patitas-felices';
const TIMEOUT_MS = 5000;

const esperar = (promesa, ms, queEsperaba) =>
  new Promise((resolver, rechazar) => {
    const temporizador = setTimeout(() => rechazar(new Error(`Tiempo agotado (${ms} ms) esperando ${queEsperaba}`)), ms);
    promesa.then(
      (valor) => {
        clearTimeout(temporizador);
        resolver(valor);
      },
      (err) => {
        clearTimeout(temporizador);
        rechazar(err);
      }
    );
  });

/** Petición REST con fetch. Devuelve { status, cuerpo }. */
async function api(urlBase, metodo, ruta, { token, body } = {}) {
  const res = await fetch(`${urlBase}/api${ruta}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return { status: res.status, cuerpo: await res.json() };
}

/** Login REST. Devuelve el JWT. */
async function iniciarSesion(urlBase, email = EMAIL_CLIENTE, password = PASSWORD_SEED) {
  const { status, cuerpo } = await api(urlBase, 'POST', '/auth/login', { body: { email, password } });
  if (status !== 200 || typeof cuerpo?.data?.token !== 'string') {
    throw new Error(`el login de ${email} respondió ${status} (${cuerpo?.error?.code ?? 'sin código'})`);
  }
  return cuerpo.data.token;
}

/** Registra un cliente nuevo (correo único por ejecución). Devuelve su JWT. */
async function registrarCliente(urlBase) {
  const email = `chat.${Date.now().toString(36)}@vetsaas.test`;
  const { status, cuerpo } = await api(urlBase, 'POST', '/auth/register', {
    body: { nombre: 'Cliente de chat', email, password: PASSWORD_SEED },
  });
  if (status !== 201 || typeof cuerpo?.data?.token !== 'string') {
    throw new Error(`el registro respondió ${status} (${cuerpo?.error?.code ?? 'sin código'})`);
  }
  return cuerpo.data.token;
}

/**
 * Abre el socket. Los receptores se registran ANTES de conectar para no perder la bienvenida, que el
 * servidor emite nada más aceptar la conexión. Resuelve al `connect`; rechaza con `err.data.code`.
 */
function conectar(urlBase, auth, sockets) {
  const socket = crearCliente(`${urlBase}/chat`, {
    auth,
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
    timeout: TIMEOUT_MS,
  });
  sockets.push(socket);
  socket.escribiendo = [];
  socket.on('chat:escribiendo', (p) => socket.escribiendo.push(p));
  socket.bienvenida = new Promise((resolver) => socket.once('chat:bienvenida', resolver));
  return new Promise((resolver, rechazar) => {
    socket.once('connect', () => resolver(socket));
    socket.once('connect_error', (err) => {
      const e = new Error(err.message);
      e.code = err.data?.code;
      rechazar(e);
    });
  });
}

/** Envía `chat:mensaje` y espera el ack tal cual ({ success, data | error }). */
function enviarCrudo(socket, id, texto) {
  return socket.timeout(TIMEOUT_MS).emitWithAck('chat:mensaje', { id, texto, clinicaSlug: SLUG_CLINICA });
}

/** Como `enviarCrudo`, pero lanza si el asistente responde con error. */
async function enviar(socket, id, texto) {
  const ack = await enviarCrudo(socket, id, texto);
  if (!ack?.success) {
    throw new Error(`el asistente respondió error ${ack?.error?.code ?? '?'}: ${ack?.message ?? ''}`);
  }
  if (ack.data.enRespuestaA !== id) throw new Error(`el ack no corresponde al mensaje (${ack.data.enRespuestaA} != ${id})`);
  return ack.data;
}

function afirmar(condicion, mensaje) {
  if (!condicion) throw new Error(mensaje);
}

/**
 * Ejecuta las comprobaciones contra un servidor ya levantado.
 * @param {{ urlBase: string }} opciones origen del servidor (p. ej. http://localhost:3100)
 * @returns {Promise<{ ok: boolean, resultados: { nombre: string, ok: boolean, detalle?: string }[] }>}
 */
async function probarChat({ urlBase }) {
  const sockets = [];
  const resultados = [];
  const estado = {};

  async function paso(nombre, fn) {
    try {
      await fn();
      resultados.push({ nombre, ok: true });
      console.log(`  ✓ ${nombre}`);
      return true;
    } catch (err) {
      const detalle = err.code ? `${err.code}: ${err.message}` : err.message;
      resultados.push({ nombre, ok: false, detalle });
      console.log(`  ✗ ${nombre}\n      ${detalle}`);
      return false;
    }
  }

  const mensaje = (nombre, texto, comprobar) =>
    paso(nombre, async () => {
      afirmar(estado.socket, 'no hay conexión abierta (falló el paso anterior)');
      const respuesta = await enviar(estado.socket, `prueba-${resultados.length + 1}`, texto);
      comprobar(respuesta);
    });

  console.log(`\n=== Chat en tiempo real (Socket.io) en ${urlBase}/chat ===`);
  try {
    if (await paso('Login REST como cliente@vetsaas.test', async () => { estado.token = await iniciarSesion(urlBase); })) {
      await paso('Conexión con token y clinicaSlug, y evento chat:bienvenida', async () => {
        estado.socket = await conectar(urlBase, { token: estado.token, clinicaSlug: SLUG_CLINICA }, sockets);
        const bienvenida = await esperar(estado.socket.bienvenida, TIMEOUT_MS, 'chat:bienvenida');
        afirmar(bienvenida.intencion === 'bienvenida', `intención ${bienvenida.intencion} (se esperaba bienvenida)`);
        afirmar(bienvenida.clinica?.slug === SLUG_CLINICA, 'la bienvenida no trae la clínica de la conversación');
        afirmar(Array.isArray(bienvenida.sugerencias) && bienvenida.sugerencias.length > 0, 'la bienvenida no trae sugerencias');
      });

      await mensaje('«hola» -> saludo (con chat:escribiendo true/false)', 'hola', (r) => {
        afirmar(r.intencion === 'saludo', `intención ${r.intencion}`);
        const activos = estado.socket.escribiendo.map((p) => p.activo);
        afirmar(JSON.stringify(activos) === '[true,false]', `chat:escribiendo recibido: ${JSON.stringify(activos)}`);
      });
      await mensaje('«¿Qué servicios ofrecen?» -> lista con «Consulta general»', '¿Qué servicios ofrecen?', (r) => {
        afirmar(r.intencion === 'servicios_clinica', `intención ${r.intencion}`);
        afirmar(r.texto.includes('Consulta general'), 'el texto no menciona «Consulta general»');
      });
      await mensaje('«mis mascotas» -> menciona a «Firulais»', 'mis mascotas', (r) => {
        afirmar(r.intencion === 'mis_mascotas', `intención ${r.intencion}`);
        afirmar(r.texto.includes('Firulais'), 'el texto no menciona «Firulais»');
      });
      await mensaje('«mi perro vomita» -> consejo_medico con descargo', 'mi perro vomita', (r) => {
        afirmar(r.intencion === 'consejo_medico', `intención ${r.intencion}`);
        afirmar(r.texto.toLowerCase().includes('diagn'), 'el texto no incluye el descargo');
      });
      await mensaje('«xyzzy» -> no_entendido', 'xyzzy', (r) => {
        afirmar(r.intencion === 'no_entendido', `intención ${r.intencion}`);
        afirmar(!r.texto.includes('xyzzy'), 'el bot repitió el texto del usuario');
      });
    }

    await paso(`Límite de mensajes: el mensaje ${LIMITE_MENSAJES + 1} de un usuario nuevo -> DEMASIADOS_MENSAJES`, async () => {
      const token = await registrarCliente(urlBase);
      const socket = await conectar(urlBase, { token }, sockets);
      for (let i = 1; i <= LIMITE_MENSAJES; i += 1) {
        const ack = await enviarCrudo(socket, `limite-${i}`, 'hola');
        afirmar(ack.success, `el mensaje ${i} debía responderse (${ack.error?.code})`);
      }
      const ack = await enviarCrudo(socket, `limite-${LIMITE_MENSAJES + 1}`, 'hola');
      afirmar(!ack.success && ack.error?.code === 'DEMASIADOS_MENSAJES', `el mensaje ${LIMITE_MENSAJES + 1} dio ${JSON.stringify(ack.error ?? 'éxito')}`);
      afirmar(ack.error.details?.reintentarEnSeg >= 1, 'falta details.reintentarEnSeg');
    });

    await paso('Sesión revalidada en cada mensaje: un veterinario desactivado -> USUARIO_INACTIVO y desconexión', async () => {
      const admin = await iniciarSesion(urlBase, EMAIL_ADMIN_PATITAS);
      const email = `vet.chat.${Date.now().toString(36)}@vetsaas.test`;
      const alta = await api(urlBase, 'POST', '/veterinarios', {
        token: admin,
        body: { nombre: 'Veterinario de chat', email, password: PASSWORD_SEED },
      });
      afirmar(alta.status === 201, `el alta del veterinario respondió ${alta.status}`);
      const socket = await conectar(urlBase, { token: await iniciarSesion(urlBase, email) }, sockets);
      await esperar(socket.bienvenida, TIMEOUT_MS, 'chat:bienvenida del veterinario');
      const errores = [];
      socket.on('chat:error', (e) => errores.push(e));
      const desconectado = new Promise((resolver) => socket.once('disconnect', resolver));

      const baja = await api(urlBase, 'PATCH', `/veterinarios/${alta.cuerpo.data.id}/estado`, { token: admin, body: { activo: false } });
      afirmar(baja.status === 200, `la baja del veterinario respondió ${baja.status}`);

      const ack = await enviarCrudo(socket, 'sesion-1', 'hola');
      afirmar(!ack.success && ack.error?.code === 'USUARIO_INACTIVO', `el ack fue ${JSON.stringify(ack.error ?? 'éxito')}`);
      await esperar(desconectado, TIMEOUT_MS, 'la desconexión del veterinario');
      afirmar(errores.length === 1 && errores[0].code === 'USUARIO_INACTIVO', `chat:error recibido: ${JSON.stringify(errores)}`);
    });

    await paso('Conexión sin token -> connect_error TOKEN_INVALIDO', async () => {
      try {
        await conectar(urlBase, {}, sockets);
      } catch (err) {
        afirmar(err.code === 'TOKEN_INVALIDO', `código ${err.code ?? err.message} (se esperaba TOKEN_INVALIDO)`);
        return;
      }
      throw new Error('el servidor aceptó una conexión sin token');
    });
  } finally {
    for (const socket of sockets) socket.disconnect();
  }

  const fallos = resultados.filter((r) => !r.ok).length;
  console.log(
    fallos === 0
      ? `>> Chat: ${resultados.length}/${resultados.length} comprobaciones correctas`
      : `>> Chat: ${fallos} de ${resultados.length} comprobaciones FALLAN`
  );
  return { ok: fallos === 0, resultados };
}

module.exports = { probarChat };

// Ejecución directa: npm run chat:test
if (require.main === module) {
  const arg = process.argv.find((a) => a.startsWith('--puerto='));
  const { iniciar, PUERTO_POR_DEFECTO } = require('./servidor-prueba');
  const puerto = Number(arg ? arg.slice('--puerto='.length) : process.env.POSTMAN_FAKE_PORT) || PUERTO_POR_DEFECTO;

  (async () => {
    const servidor = await iniciar({ puerto });
    let ok = false;
    try {
      ({ ok } = await probarChat({ urlBase: servidor.urlBase }));
    } finally {
      await servidor.cerrar();
    }
    process.exitCode = ok ? 0 : 1;
  })().catch((err) => {
    console.error('Error ejecutando la prueba de chat:', err.message);
    process.exitCode = 1;
  });
}
