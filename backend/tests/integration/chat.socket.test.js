jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Capa Socket.io del chatbot (src/modules/chatbot/chat.socket.js) contra un servidor EFÍMERO real
// (puerto 0, 127.0.0.1) con el motor y el servicio REALES y el Prisma falso. Relojes REALES: no se
// usan timers falsos (el socket y el servidor HTTP los necesitan).

const http = require('http');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const env = require('../../src/config/env');
const sesion = require('../../src/utils/sesion');
const servicioChat = require('../../src/modules/chatbot/chatbot.service');
const AppError = require('../../src/utils/AppError');
const { crearLimitador } = require('../../src/modules/chatbot/limitador');
const schemas = require('../../src/modules/chatbot/chatbot.schema');
const { crearEscenario } = require('../helpers/escenario');
const { espiarErrores } = require('../helpers/logs');
const { crearCita } = require('../helpers/factories');
const { tokenDe, tokenExpirado } = require('../helpers/auth');
const { levantar, conectar, rechazo, emitir, esperarHasta, cerrarTodo } = require('../helpers/socket');

jest.setTimeout(10000);

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
  servicioChat.reiniciarLimitador();
});
afterEach(async () => {
  await cerrarTodo();
});

// --- utilidades locales -------------------------------------------------------------------

// Los errores internos ya no van a console.error sino al logger (pino): se espía `logger.error`.
const silenciarConsola = espiarErrores;

/** Conecta `usuario` con su token válido (más los campos extra de `auth`). */
const conectarComo = (srv, usuario, auth = {}) => conectar(srv.url, { token: tokenDe(usuario), ...auth });

let contadorId = 0;
const nuevoId = () => `m${(contadorId += 1)}`;
const preguntar = (socket, texto, extra = {}) => emitir(socket, { id: nuevoId(), texto, ...extra });

/** Los datos de un ack correcto. */
const datos = (ack) => {
  expect(ack.success).toBe(true);
  return ack.data;
};

const codigoError = (ack) => {
  expect(ack.success).toBe(false);
  return ack.error.code;
};

const usuarioId = (clave) => esc.usuarios[clave].id;

// ---------------------------------------------------------------------------
describe('servidor: configuración', () => {
  it('namespace /chat, sin cliente embebido y con tope de 4 KB; nada de puertos fijos', async () => {
    const srv = await levantar();
    expect(srv.io.serveClient()).toBe(false);
    expect(srv.io.engine.opts.maxHttpBufferSize).toBe(4096);
    expect(srv.io.engine.opts.cors).toEqual({ origin: env.CORS_ORIGINS, methods: ['GET', 'POST'] });
    expect(srv.nsp.name).toBe('/chat');
    expect(srv.servidor.address().address).toBe('127.0.0.1');
    expect(srv.servidor.address().port).toBeGreaterThan(0);
    expect(srv.servidor.address().port).not.toBe(env.PORT);
  });

  it('CORS_ORIGIN="*" se traduce a origin "*"', async () => {
    const anterior = process.env.CORS_ORIGIN;
    process.env.CORS_ORIGIN = '*';
    try {
      jest.isolateModules(() => {
        const { crearServidorChat } = require('../../src/modules/chatbot/chat.socket');
        const servidor = http.createServer();
        const chat = crearServidorChat(servidor);
        expect(chat.io.engine.opts.cors).toEqual({ origin: '*', methods: ['GET', 'POST'] });
        chat.io.engine.close();
      });
    } finally {
      process.env.CORS_ORIGIN = anterior;
    }
  });

  /** GET http a /socket.io/ con una cabecera Origin. */
  const peticion = (srv, ruta, origin) =>
    new Promise((resolver, rechazar) => {
      http
        .get(`${srv.urlBase}${ruta}`, { headers: { Origin: origin } }, (res) => {
          res.resume();
          res.on('end', () => resolver({ status: res.statusCode, cabeceras: res.headers }));
        })
        .on('error', rechazar);
    });

  it('CORS: el origen configurado recibe Access-Control-Allow-Origin; otro origen, no', async () => {
    const srv = await levantar();
    const permitido = await peticion(srv, '/socket.io/?EIO=4&transport=polling', env.CORS_ORIGINS[0]);
    expect(permitido.cabeceras['access-control-allow-origin']).toBe(env.CORS_ORIGINS[0]);
    const ajeno = await peticion(srv, '/socket.io/?EIO=4&transport=polling', 'http://malo.example');
    expect(ajeno.cabeceras['access-control-allow-origin']).toBeUndefined();
  });

  it('serveClient:false: no se sirve socket.io.js', async () => {
    const srv = await levantar();
    const res = await peticion(srv, '/socket.io/socket.io.js', env.CORS_ORIGINS[0]);
    expect(res.status).not.toBe(200);
  });
});

// ---------------------------------------------------------------------------
describe('handshake: autenticación', () => {
  it('sin token (o con un token que no es texto) → TOKEN_INVALIDO', async () => {
    const srv = await levantar();
    await expect(conectar(srv.url, {})).rejects.toBe('TOKEN_INVALIDO');
    await expect(conectar(srv.url, { token: '' })).rejects.toBe('TOKEN_INVALIDO');
    await expect(conectar(srv.url, { token: 12345 })).rejects.toBe('TOKEN_INVALIDO');
    await expect(conectar(srv.url, { token: { sub: 'x' } })).rejects.toBe('TOKEN_INVALIDO');
    await expect(conectar(srv.url, { token: 'esto.no.es-un-jwt' })).rejects.toBe('TOKEN_INVALIDO');
  });

  it('el rechazo trae el código en err.data.code y el mensaje del AppError', async () => {
    const srv = await levantar();
    expect(await rechazo(srv.url, {})).toEqual({ code: 'TOKEN_INVALIDO', message: 'Token de autenticación inválido' });
  });

  it('token con firma errónea o expirado → TOKEN_INVALIDO (el expirado dice que la sesión expiró)', async () => {
    const srv = await levantar();
    const firmaErronea = tokenDe(esc.usuarios.cliente1, { secret: 'otro-secreto-de-16-caracteres-o-mas' });
    await expect(conectar(srv.url, { token: firmaErronea })).rejects.toBe('TOKEN_INVALIDO');

    const expirado = await rechazo(srv.url, { token: tokenExpirado(esc.usuarios.cliente1) });
    expect(expirado.code).toBe('TOKEN_INVALIDO');
    expect(expirado.message).toBe('Tu sesión expiró, inicia sesión nuevamente');
  });

  it('el token solo identifica: un rol y una clínica falsificados en el token se ignoran', async () => {
    const srv = await levantar();
    const token = tokenDe(esc.usuarios.cliente1, { payload: { rol: 'SUPER_ADMIN', clinicaId: esc.clinicas.A.id } });
    const socket = await conectar(srv.url, { token });
    const bienvenida = await socket.bienvenida;
    expect(bienvenida.sugerencias).toContain('Mis mascotas'); // sugerencias del CLIENTE
    expect(bienvenida.clinica).toBeNull();
    const salas = [...srv.nsp.adapter.rooms.keys()];
    expect(salas).not.toContain(`clinica:${esc.clinicas.A.id}`);
  });

  it('usuario desactivado o inexistente → USUARIO_INACTIVO', async () => {
    const srv = await levantar();
    await expect(conectarComo(srv, esc.usuarios.clienteInactivo)).rejects.toBe('USUARIO_INACTIVO');
    await expect(conectarComo(srv, esc.usuarios.vetAInactivo)).rejects.toBe('USUARIO_INACTIVO');
    const fantasma = { id: '00000000-0000-4000-8000-000000000001', rol: 'CLIENTE', clinicaId: null };
    await expect(conectarComo(srv, fantasma)).rejects.toBe('USUARIO_INACTIVO');
  });

  it('personal de una clínica suspendida → CLINICA_SUSPENDIDA; el cliente y el super admin no se ven afectados', async () => {
    const srv = await levantar();
    await expect(conectarComo(srv, esc.usuarios.adminS)).rejects.toBe('CLINICA_SUSPENDIDA');
    await conectarComo(srv, esc.usuarios.cliente1);
    await conectarComo(srv, esc.usuarios.superAdmin);
  });

  it('un handshake rechazado no ocupa un hueco de conexiones', async () => {
    const srv = await levantar({ maxSocketsPorUsuario: 1 });
    await expect(conectarComo(srv, esc.usuarios.adminS)).rejects.toBe('CLINICA_SUSPENDIDA');
    expect(srv.contarSockets(usuarioId('adminS'))).toBe(0);
    await expect(conectarComo(srv, esc.usuarios.vetAInactivo)).rejects.toBe('USUARIO_INACTIVO');
    expect(srv.contarSockets(usuarioId('vetAInactivo'))).toBe(0);
  });

  it('un fallo de la BD en el handshake → ERROR_INTERNO genérico (sin filtrar el error) y el servidor sigue vivo', async () => {
    const consola = silenciarConsola();
    const srv = await levantar();
    db.$failNext('usuario', 'findUnique', new Error('secreto interno de la BD'));
    const fallo = await rechazo(srv.url, { token: tokenDe(esc.usuarios.cliente1) });
    expect(fallo).toEqual({ code: 'ERROR_INTERNO', message: 'Error interno del servidor' });
    expect(consola).toHaveBeenCalledTimes(1);
    await conectarComo(srv, esc.usuarios.cliente1); // tras el fallo, conecta con normalidad
  });

  it('si el cliente se va mientras se valida la sesión no queda ningún hueco reservado', async () => {
    const real = sesion.resolverSesion;
    let liberar;
    const puerta = new Promise((resolver) => {
      liberar = resolver;
    });
    const espia = jest.spyOn(sesion, 'resolverSesion').mockImplementation(async (token) => {
      await puerta;
      return real(token);
    });
    const srv = await levantar({ maxSocketsPorUsuario: 1 });

    // Cliente "crudo": se desconecta antes de que el servidor termine de validar.
    const { io: crearCliente } = require('socket.io-client');
    const crudo = crearCliente(srv.url, {
      auth: { token: tokenDe(esc.usuarios.cliente1) },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    await esperarHasta(() => espia.mock.calls.length === 1);
    crudo.disconnect();
    await esperarHasta(() => srv.io.engine.clientsCount === 0);
    liberar();
    await new Promise((resolver) => setTimeout(resolver, 50)); // deja terminar el middleware

    expect(srv.contarSockets(usuarioId('cliente1'))).toBe(0);
    // el hueco (max = 1) está libre: otro cliente puede conectar
    espia.mockImplementation((token) => real(token));
    await conectarComo(srv, esc.usuarios.cliente1);
    expect(srv.contarSockets(usuarioId('cliente1'))).toBe(1);
  });
});

// ---------------------------------------------------------------------------
describe('bienvenida', () => {
  it('con clinicaSlug: Respuesta de bienvenida con la clínica y las sugerencias del cliente', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1, { clinicaSlug: 'clinica-norte' });
    const respuesta = await socket.bienvenida;
    expect(respuesta.intencion).toBe('bienvenida');
    expect(respuesta.clinica).toEqual({ slug: 'clinica-norte', nombre: 'Clínica Norte' });
    expect(respuesta.sugerencias).toContain('¿Qué servicios ofrecen?');
    expect(respuesta.sugerencias.length).toBeLessThanOrEqual(4);
    expect(typeof respuesta.texto).toBe('string');
    expect(Array.isArray(respuesta.acciones)).toBe(true);
    // es lo primero que llega, y una sola vez
    expect(socket.eventos.map(([evento]) => evento)).toEqual(['chat:bienvenida']);
  });

  it('sin clinicaSlug: bienvenida sin clínica', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    const respuesta = await socket.bienvenida;
    expect(respuesta.intencion).toBe('bienvenida');
    expect(respuesta.clinica).toBeNull();
    expect(respuesta.sugerencias).toContain('Mis mascotas');
  });

  it('el slug se normaliza (mayúsculas y espacios) igual que en el REST', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1, { clinicaSlug: '  Clinica-Norte ' });
    expect((await socket.bienvenida).clinica.slug).toBe('clinica-norte');
  });

  it.each([
    ['con formato inválido', 'NO ES UN SLUG!!'],
    ['que no es texto', 12345],
    ['que es un objeto', { slug: 'clinica-norte' }],
    ['demasiado corto', 'ab'],
    ['inexistente', 'clinica-que-no-existe'],
    ['de una clínica suspendida', 'clinica-suspendida'],
  ])('clinicaSlug %s: se conecta igual y la bienvenida es sin clínica', async (_nombre, clinicaSlug) => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1, { clinicaSlug });
    const respuesta = await socket.bienvenida;
    expect(respuesta.intencion).toBe('bienvenida');
    expect(respuesta.clinica).toBeNull();
    expect(socket.errores).toEqual([]);
    expect(socket.connected).toBe(true);
  });

  it('un slug inexistente en el handshake no deja una clínica por defecto para los mensajes', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1, { clinicaSlug: 'clinica-que-no-existe' });
    await socket.bienvenida;
    const ack = await preguntar(socket, '¿Qué servicios ofrecen?');
    expect(datos(ack).clinica).toBeNull();
    expect(datos(ack).intencion).toBe('servicios_clinica');
  });

  it('el personal recibe la bienvenida de SU clínica aunque envíe el slug de otra', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.adminA, { clinicaSlug: 'clinica-sur' });
    const respuesta = await socket.bienvenida;
    expect(respuesta.clinica).toEqual({ slug: 'clinica-norte', nombre: 'Clínica Norte' });
  });

  it('un fallo de la BD al preparar la bienvenida se registra, no hay chat:bienvenida y el chat funciona', async () => {
    const consola = silenciarConsola();
    const srv = await levantar();
    db.$failNext('clinica', 'findFirst', new Error('BD caída'));
    const socket = await conectarComo(srv, esc.usuarios.cliente1, { clinicaSlug: 'clinica-norte' });
    await esperarHasta(() => consola.mock.calls.length === 1);
    const ack = await preguntar(socket, 'hola', { clinicaSlug: 'clinica-norte' });
    expect(datos(ack).intencion).toBe('saludo');
    expect(socket.eventos.some(([evento]) => evento === 'chat:bienvenida')).toBe(false);
    expect(socket.connected).toBe(true);
  });
});

// ---------------------------------------------------------------------------
describe('chat:mensaje: respuesta por ack', () => {
  it('mensaje válido → ack correcto con la Respuesta y enRespuestaA; escribiendo true y luego false', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1, { clinicaSlug: 'clinica-norte' });
    await socket.bienvenida;

    const ack = await emitir(socket, { id: 'abc-123_X', texto: 'hola' });
    expect(ack).toEqual({
      success: true,
      message: 'Respuesta del asistente',
      data: {
        intencion: 'saludo',
        texto: expect.any(String),
        sugerencias: expect.any(Array),
        acciones: expect.any(Array),
        clinica: { slug: 'clinica-norte', nombre: 'Clínica Norte' },
        enRespuestaA: 'abc-123_X',
      },
    });
    expect(ack.data.texto).not.toContain('hola'); // el bot nunca repite la entrada
    // escribiendo llega ANTES del ack: true y luego false, y no hay un chat:respuesta aparte
    expect(socket.escribiendo).toEqual([{ activo: true }, { activo: false }]);
    expect(socket.eventos.map(([evento]) => evento)).toEqual(['chat:bienvenida', 'chat:escribiendo', 'chat:escribiendo']);
  });

  it('cada mensaje se responde en su propio ack, correlacionado por id, aunque se envíen seguidos', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    const [a, b, c] = await Promise.all([
      emitir(socket, { id: 'uno', texto: 'hola' }),
      emitir(socket, { id: 'dos', texto: 'mis mascotas' }),
      emitir(socket, { id: 'tres', texto: 'gracias' }),
    ]);
    expect([a, b, c].map((ack) => ack.data.enRespuestaA)).toEqual(['uno', 'dos', 'tres']);
    expect([a, b, c].map((ack) => ack.data.intencion)).toEqual(['saludo', 'mis_mascotas', 'agradecimiento']);
  });

  it('el texto se recorta (trim) y un texto de exactamente 500 caracteres es válido', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    expect(datos(await preguntar(socket, '   hola   ')).intencion).toBe('saludo');
    expect(datos(await preguntar(socket, 'a'.repeat(500))).intencion).toBe('no_entendido');
  });

  it('el clinicaSlug del handshake se usa por defecto y el del mensaje lo sustituye', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1, { clinicaSlug: 'clinica-sur' });
    const porDefecto = datos(await preguntar(socket, '¿Qué servicios ofrecen?'));
    expect(porDefecto.clinica.slug).toBe('clinica-sur');
    expect(porDefecto.texto).toContain('Peluquería');
    const explicito = datos(await preguntar(socket, '¿Qué servicios ofrecen?', { clinicaSlug: 'clinica-norte' }));
    expect(explicito.clinica.slug).toBe('clinica-norte');
    expect(explicito.texto).toContain('Consulta general');
    expect(explicito.texto).not.toContain('Peluquería');
  });

  it('un mensaje sin función ack se ignora: sin respuesta, sin escribiendo y sin gastar cupo', async () => {
    const atender = jest.spyOn(servicioChat, 'atender');
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    await socket.bienvenida;

    socket.emit('chat:mensaje', { id: 'sin-ack', texto: 'hola' });
    socket.emit('chat:mensaje', 'basura');
    // los mensajes de un socket se procesan en orden: cuando llega este ack, los anteriores ya se vieron
    const ack = await preguntar(socket, 'hola');
    expect(datos(ack).intencion).toBe('saludo');
    expect(atender).toHaveBeenCalledTimes(1);
    expect(socket.escribiendo).toEqual([{ activo: true }, { activo: false }]);
    expect(socket.eventos.map(([evento]) => evento)).toEqual(['chat:bienvenida', 'chat:escribiendo', 'chat:escribiendo']);
    expect(socket.connected).toBe(true);
  });

  it('no difunde nada del chat a las salas: otro socket de la misma clínica solo recibe su bienvenida', async () => {
    const srv = await levantar();
    const admin = await conectarComo(srv, esc.usuarios.adminA);
    const vet = await conectarComo(srv, esc.usuarios.vetA1);
    const otroCliente = await conectarComo(srv, esc.usuarios.cliente1);
    await Promise.all([admin.bienvenida, vet.bienvenida, otroCliente.bienvenida]);
    datos(await preguntar(admin, 'hola'));
    await new Promise((resolver) => setTimeout(resolver, 50));
    for (const espectador of [vet, otroCliente]) {
      expect(espectador.eventos.map(([evento]) => evento)).toEqual(['chat:bienvenida']);
    }
  });

  it('con ackTimeoutMs, una respuesta que tarda demasiado → ERROR_INTERNO (y el siguiente mensaje funciona)', async () => {
    const consola = silenciarConsola();
    let lento = true;
    const servicio = {
      bienvenida: servicioChat.bienvenida,
      atender: (args) => (lento ? new Promise(() => {}) : servicioChat.atender(args)),
    };
    const srv = await levantar({ servicio, ackTimeoutMs: 50 });
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    const ack = await preguntar(socket, 'hola');
    expect(codigoError(ack)).toBe('ERROR_INTERNO');
    expect(ack.message).toBe('Error interno del servidor');
    expect(socket.escribiendo).toEqual([{ activo: true }, { activo: false }]);
    expect(consola).toHaveBeenCalledTimes(1);
    lento = false;
    expect(datos(await preguntar(socket, 'hola')).intencion).toBe('saludo');
  });

  it('con ackTimeoutMs, una respuesta a tiempo no se ve afectada', async () => {
    const srv = await levantar({ ackTimeoutMs: 1500 });
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    expect(datos(await preguntar(socket, 'hola')).intencion).toBe('saludo');
  });

  it('usa el servicio inyectado (no el singleton) para la bienvenida y los mensajes', async () => {
    const respuesta = { intencion: 'saludo', texto: 'desde el servicio inyectado', sugerencias: [], acciones: [], clinica: null };
    const servicio = {
      bienvenida: jest.fn().mockResolvedValue({ ...respuesta, intencion: 'bienvenida' }),
      atender: jest.fn().mockResolvedValue(respuesta),
    };
    const atenderReal = jest.spyOn(servicioChat, 'atender');
    const srv = await levantar({ servicio });
    const socket = await conectarComo(srv, esc.usuarios.cliente1, { clinicaSlug: 'clinica-norte' });
    expect((await socket.bienvenida).intencion).toBe('bienvenida');
    const ack = await preguntar(socket, 'lo que sea');
    expect(datos(ack)).toEqual({ ...respuesta, enRespuestaA: expect.any(String) });
    expect(servicio.atender).toHaveBeenCalledWith({
      usuario: { id: usuarioId('cliente1'), rol: 'CLIENTE', clinicaId: null },
      texto: 'lo que sea',
      clinicaSlug: 'clinica-norte',
    });
    expect(atenderReal).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
describe('chat:mensaje: validación', () => {
  let socket;
  beforeEach(async () => {
    const srv = await levantar();
    socket = await conectarComo(srv, esc.usuarios.cliente1);
    await socket.bienvenida;
  });

  const validacion = (ack) => {
    expect(codigoError(ack)).toBe('VALIDATION_ERROR');
    expect(ack.message).toBe('Los datos enviados no son válidos');
    return ack.error.details;
  };

  it('501 caracteres → VALIDATION_ERROR con el detalle por campo en español', async () => {
    const ack = await emitir(socket, { id: 'x1', texto: 'a'.repeat(501) });
    expect(validacion(ack)).toEqual([{ campo: 'texto', mensaje: 'Debe tener como máximo 500 caracteres' }]);
    expect(ack).not.toHaveProperty('data');
  });

  it('un campo extra (.strict) → VALIDATION_ERROR indicando el campo', async () => {
    const ack = await emitir(socket, { id: 'x2', texto: 'hola', rol: 'SUPER_ADMIN' });
    expect(validacion(ack)).toEqual([{ campo: 'rol', mensaje: 'Campos no permitidos: rol' }]);
  });

  it.each([
    ['vacío', ''],
    ['con espacios', 'con espacios'],
    ['con caracteres raros', 'a/b'],
    ['de 65 caracteres', 'a'.repeat(65)],
    ['numérico', 42],
    ['nulo', null],
  ])('id %s → VALIDATION_ERROR sobre el campo id', async (_nombre, id) => {
    const ack = await emitir(socket, { id, texto: 'hola' });
    expect([...new Set(validacion(ack).map((d) => d.campo))]).toEqual(['id']);
  });

  it('un id de exactamente 64 caracteres es válido', async () => {
    const ack = await emitir(socket, { id: 'a'.repeat(64), texto: 'hola' });
    expect(datos(ack).enRespuestaA).toBe('a'.repeat(64));
  });

  it('faltan id y texto → un detalle por campo, «Este campo es obligatorio»', async () => {
    const ack = await emitir(socket, {});
    const detalles = validacion(ack);
    expect(detalles).toEqual(
      expect.arrayContaining([
        { campo: 'texto', mensaje: 'Este campo es obligatorio' },
        { campo: 'id', mensaje: 'Este campo es obligatorio' },
      ])
    );
  });

  it('texto vacío o solo espacios → VALIDATION_ERROR', async () => {
    expect(validacion(await emitir(socket, { id: 'x3', texto: '' }))).toEqual([{ campo: 'texto', mensaje: 'No puede estar vacío' }]);
    expect(validacion(await emitir(socket, { id: 'x4', texto: '    ' }))[0].campo).toBe('texto');
  });

  it('texto que no es una cadena → VALIDATION_ERROR (tipo de dato inválido)', async () => {
    const ack = await emitir(socket, { id: 'x5', texto: { $ne: 1 } });
    expect(validacion(ack)).toEqual([{ campo: 'texto', mensaje: 'Tipo de dato inválido (se esperaba texto)' }]);
  });

  it('clinicaSlug con formato inválido → VALIDATION_ERROR sobre clinicaSlug', async () => {
    const ack = await emitir(socket, { id: 'x6', texto: 'hola', clinicaSlug: 'NO ES SLUG!!' });
    expect(validacion(ack)).toEqual([{ campo: 'clinicaSlug', mensaje: 'Formato inválido' }]);
  });

  it.each([
    ['una cadena', 'hola'],
    ['un número', 7],
    ['null', null],
    ['un arreglo', []],
  ])('un payload que es %s → VALIDATION_ERROR sobre la raíz (o sus campos), sin lanzar', async (_nombre, payload) => {
    const ack = await emitir(socket, payload);
    expect(codigoError(ack)).toBe('VALIDATION_ERROR');
    expect(Array.isArray(ack.error.details)).toBe(true);
    expect(socket.connected).toBe(true);
  });

  it('un mensaje inválido no emite escribiendo ni gasta cupo', async () => {
    const atender = jest.spyOn(servicioChat, 'atender');
    for (let i = 0; i < env.CHAT_MAX_MENSAJES + 5; i += 1) {
      expect(codigoError(await emitir(socket, { id: 'mal', texto: '' }))).toBe('VALIDATION_ERROR');
    }
    expect(socket.escribiendo).toEqual([]);
    expect(atender).not.toHaveBeenCalled();
    expect(datos(await preguntar(socket, 'hola')).intencion).toBe('saludo'); // el cupo está intacto
  });

  it('si la validación lanzara una excepción inesperada el handler responde ERROR_INTERNO y no se cae', async () => {
    const consola = silenciarConsola();
    jest.spyOn(schemas.mensajeSocketSchema, 'safeParse').mockImplementationOnce(() => {
      throw new Error('boom');
    });
    const ack = await preguntar(socket, 'hola');
    expect(codigoError(ack)).toBe('ERROR_INTERNO');
    expect(ack.message).toBe('Error interno del servidor');
    expect(consola).toHaveBeenCalledTimes(1);
    expect(datos(await preguntar(socket, 'hola')).intencion).toBe('saludo');
  });
});

// ---------------------------------------------------------------------------
describe('chat:mensaje: errores de negocio', () => {
  it('clinicaSlug inexistente → CLINICA_NO_ENCONTRADA (con escribiendo true/false)', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    const ack = await preguntar(socket, 'hola', { clinicaSlug: 'clinica-que-no-existe' });
    expect(ack).toEqual({
      success: false,
      message: 'La clínica no existe o no está disponible',
      error: { code: 'CLINICA_NO_ENCONTRADA' },
    });
    expect(socket.escribiendo).toEqual([{ activo: true }, { activo: false }]);
    expect(socket.connected).toBe(true);
  });

  it('una clínica suspendida como contexto → CLINICA_NO_ENCONTRADA (nunca es contexto)', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    expect(codigoError(await preguntar(socket, 'hola', { clinicaSlug: 'clinica-suspendida' }))).toBe('CLINICA_NO_ENCONTRADA');
  });

  it('un fallo interno (BD) → ERROR_INTERNO genérico, escribiendo false y el proceso sigue en pie', async () => {
    const consola = silenciarConsola();
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    await socket.bienvenida;

    db.$failNext('clinica', 'findFirst', new Error('secreto interno de la BD'));
    const ack = await preguntar(socket, 'hola', { clinicaSlug: 'clinica-norte' });
    expect(ack).toEqual({ success: false, message: 'Error interno del servidor', error: { code: 'ERROR_INTERNO' } });
    expect(JSON.stringify(ack)).not.toContain('secreto');
    expect(socket.escribiendo).toEqual([{ activo: true }, { activo: false }]);
    expect(consola).toHaveBeenCalledTimes(1);
    expect(socket.connected).toBe(true);

    // sigue funcionando (mismo socket y otro nuevo)
    expect(datos(await preguntar(socket, 'hola', { clinicaSlug: 'clinica-norte' })).intencion).toBe('saludo');
    const otro = await conectarComo(srv, esc.usuarios.cliente2);
    expect(datos(await preguntar(otro, 'hola')).intencion).toBe('saludo');
  });

  it('un fallo de una fuente de datos (mascotas) también es ERROR_INTERNO', async () => {
    silenciarConsola();
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    db.$failNext('mascota', 'findMany', new Error('BD caída'));
    expect(codigoError(await preguntar(socket, 'mis mascotas'))).toBe('ERROR_INTERNO');
    expect(datos(await preguntar(socket, 'mis mascotas')).texto).toContain('Firulais');
  });
});

// ---------------------------------------------------------------------------
describe('límite de mensajes (compartido con REST)', () => {
  it(`el mensaje ${env.CHAT_MAX_MENSAJES + 1} del minuto → DEMASIADOS_MENSAJES con reintentarEnSeg`, async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    for (let i = 0; i < env.CHAT_MAX_MENSAJES; i += 1) datos(await preguntar(socket, 'hola'));

    const ack = await preguntar(socket, 'hola');
    expect(ack.success).toBe(false);
    expect(ack.error.code).toBe('DEMASIADOS_MENSAJES');
    expect(ack.message).toBe('Has enviado demasiados mensajes; espera un momento antes de seguir');
    expect(Number.isInteger(ack.error.details.reintentarEnSeg)).toBe(true);
    expect(ack.error.details.reintentarEnSeg).toBeGreaterThanOrEqual(1);
    expect(ack.error.details.reintentarEnSeg).toBeLessThanOrEqual(env.CHAT_VENTANA_MS / 1000);
    expect(Object.keys(ack.error.details)).toEqual(['reintentarEnSeg']);
    expect(socket.escribiendo.slice(-2)).toEqual([{ activo: true }, { activo: false }]);
    expect(socket.connected).toBe(true); // el límite no desconecta
  });

  it('el cupo es por usuario: lo comparten los sockets del mismo usuario y no afecta a otros', async () => {
    const srv = await levantar();
    const a = await conectarComo(srv, esc.usuarios.cliente1);
    const b = await conectarComo(srv, esc.usuarios.cliente1);
    const otro = await conectarComo(srv, esc.usuarios.cliente2);
    for (let i = 0; i < env.CHAT_MAX_MENSAJES; i += 1) datos(await preguntar(i % 2 ? a : b, 'hola'));
    expect(codigoError(await preguntar(a, 'hola'))).toBe('DEMASIADOS_MENSAJES');
    expect(codigoError(await preguntar(b, 'hola'))).toBe('DEMASIADOS_MENSAJES');
    expect(datos(await preguntar(otro, 'hola')).intencion).toBe('saludo');
  });

  it('con un servicio inyectado de límite bajo (max 3) el cuarto mensaje se rechaza con su reintentarEnSeg', async () => {
    const limitador = crearLimitador({ max: 3, ventanaMs: 60000 });
    const servicio = {
      bienvenida: servicioChat.bienvenida,
      atender: async (args) => {
        const { ok, reintentarEnMs } = limitador.consumir(args.usuario.id);
        if (!ok) {
          throw new AppError(429, 'DEMASIADOS_MENSAJES', 'Has enviado demasiados mensajes; espera un momento antes de seguir', {
            reintentarEnSeg: Math.ceil(reintentarEnMs / 1000),
          });
        }
        return servicioChat.atender(args);
      },
    };
    const srv = await levantar({ servicio });
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    for (let i = 0; i < 3; i += 1) datos(await preguntar(socket, 'hola'));
    const ack = await preguntar(socket, 'hola');
    expect(codigoError(ack)).toBe('DEMASIADOS_MENSAJES');
    expect(ack.error.details.reintentarEnSeg).toBeGreaterThanOrEqual(1);
    expect(ack.error.details.reintentarEnSeg).toBeLessThanOrEqual(60);
  });

  it('los mensajes hechos por otro canal (REST) gastan el mismo cupo', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    for (let i = 0; i < env.CHAT_MAX_MENSAJES - 1; i += 1) servicioChat.exigirCupo(usuarioId('cliente1')); // "REST"
    datos(await preguntar(socket, 'hola'));
    expect(codigoError(await preguntar(socket, 'hola'))).toBe('DEMASIADOS_MENSAJES');
  });
});

// ---------------------------------------------------------------------------
describe('límite de sockets por usuario', () => {
  it('maxSocketsPorUsuario:2 → el tercero recibe DEMASIADAS_CONEXIONES; al desconectar uno vuelve a conectar', async () => {
    const srv = await levantar({ maxSocketsPorUsuario: 2 });
    const id = usuarioId('cliente1');
    const a = await conectarComo(srv, esc.usuarios.cliente1);
    await conectarComo(srv, esc.usuarios.cliente1);
    expect(srv.contarSockets(id)).toBe(2);

    const rechazado = await rechazo(srv.url, { token: tokenDe(esc.usuarios.cliente1) });
    expect(rechazado).toEqual({
      code: 'DEMASIADAS_CONEXIONES',
      message: 'Tienes demasiadas conversaciones abiertas; cierra alguna pestaña',
    });
    expect(srv.contarSockets(id)).toBe(2); // el rechazado no suma

    a.disconnect();
    await esperarHasta(() => srv.contarSockets(id) === 1);
    await conectarComo(srv, esc.usuarios.cliente1);
    expect(srv.contarSockets(id)).toBe(2);
  });

  it('el límite es por usuario: otro usuario conecta aunque el primero esté al tope', async () => {
    const srv = await levantar({ maxSocketsPorUsuario: 1 });
    await conectarComo(srv, esc.usuarios.cliente1);
    await expect(conectarComo(srv, esc.usuarios.cliente1)).rejects.toBe('DEMASIADAS_CONEXIONES');
    await conectarComo(srv, esc.usuarios.cliente2);
    expect(srv.contarSockets(usuarioId('cliente2'))).toBe(1);
  });

  it('por defecto el tope es CHAT_MAX_SOCKETS_POR_USUARIO (5)', async () => {
    const srv = await levantar();
    for (let i = 0; i < env.CHAT_MAX_SOCKETS_POR_USUARIO; i += 1) await conectarComo(srv, esc.usuarios.cliente1);
    await expect(conectarComo(srv, esc.usuarios.cliente1)).rejects.toBe('DEMASIADAS_CONEXIONES');
  });

  it('conexiones SIMULTÁNEAS del mismo usuario tampoco superan el tope', async () => {
    const srv = await levantar({ maxSocketsPorUsuario: 2 });
    const intentos = await Promise.allSettled(Array.from({ length: 6 }, () => conectarComo(srv, esc.usuarios.cliente1)));
    const aceptados = intentos.filter((i) => i.status === 'fulfilled');
    const rechazados = intentos.filter((i) => i.status === 'rejected');
    expect(aceptados).toHaveLength(2);
    expect(rechazados.map((r) => r.reason)).toEqual(Array(4).fill('DEMASIADAS_CONEXIONES'));
    expect(srv.contarSockets(usuarioId('cliente1'))).toBe(2);
  });

  it('contarSockets: 0 para un usuario sin conexiones o desconocido; baja a 0 al desconectar el último', async () => {
    const srv = await levantar();
    expect(srv.contarSockets(usuarioId('cliente1'))).toBe(0);
    expect(srv.contarSockets('no-existe')).toBe(0);
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    expect(srv.contarSockets(usuarioId('cliente1'))).toBe(1);
    socket.disconnect();
    await esperarHasta(() => srv.contarSockets(usuarioId('cliente1')) === 0);
  });
});

// ---------------------------------------------------------------------------
describe('sesión revalidada en cada mensaje', () => {
  it('usuario desactivado a mitad → ack USUARIO_INACTIVO, chat:error y desconexión (sin responder)', async () => {
    const atender = jest.spyOn(servicioChat, 'atender');
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    await socket.bienvenida;
    datos(await preguntar(socket, 'hola')); // todavía funciona

    await db.usuario.updateMany({ where: { id: usuarioId('cliente1') }, data: { activo: false } });
    const ack = await preguntar(socket, 'hola');
    expect(ack).toEqual({
      success: false,
      message: 'Tu usuario no existe o está desactivado',
      error: { code: 'USUARIO_INACTIVO' },
    });
    expect(await socket.desconectado).toBe('io server disconnect');
    expect(socket.errores).toEqual([{ code: 'USUARIO_INACTIVO', message: 'Tu usuario no existe o está desactivado' }]);
    expect(atender).toHaveBeenCalledTimes(1); // solo el primero
    expect(socket.escribiendo).toHaveLength(2); // el segundo ni siquiera empezó a "escribir"
    await esperarHasta(() => srv.contarSockets(usuarioId('cliente1')) === 0);
  });

  it('clínica suspendida a mitad (personal) → CLINICA_SUSPENDIDA y desconexión', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.vetA1);
    await socket.bienvenida;
    await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { estado: 'SUSPENDIDA' } });
    const ack = await preguntar(socket, 'hola');
    expect(codigoError(ack)).toBe('CLINICA_SUSPENDIDA');
    expect(socket.errores.map((e) => e.code)).toEqual(['CLINICA_SUSPENDIDA']);
    expect(await socket.desconectado).toBe('io server disconnect');
  });

  it('un cliente desactivado a mitad (otro usuario) → USUARIO_INACTIVO y desconexión', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente2);
    await db.usuario.updateMany({ where: { id: usuarioId('cliente2') }, data: { activo: false } });
    expect(codigoError(await preguntar(socket, 'hola'))).toBe('USUARIO_INACTIVO');
    expect(await socket.desconectado).toBe('io server disconnect');
  });

  it('el rol se recarga: un cliente promovido a veterinario conversa con las reglas de su nuevo rol', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    expect(datos(await preguntar(socket, 'mis mascotas')).intencion).toBe('mis_mascotas');
    await db.usuario.updateMany({ where: { id: usuarioId('cliente1') }, data: { rol: 'VETERINARIO', clinicaId: esc.clinicas.B.id } });
    const ack = await preguntar(socket, 'mis mascotas');
    expect(datos(ack).intencion).toBe('no_entendido'); // mis_mascotas es solo de CLIENTE
    expect(datos(await preguntar(socket, '¿Qué servicios tenemos?')).clinica.slug).toBe('clinica-sur');
  });

  it('un fallo de la BD al revalidar → ERROR_INTERNO, sin desconectar; el siguiente mensaje funciona', async () => {
    const consola = silenciarConsola();
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    db.$failNext('usuario', 'findUnique', new Error('BD caída'));
    const ack = await preguntar(socket, 'hola');
    expect(ack).toEqual({ success: false, message: 'Error interno del servidor', error: { code: 'ERROR_INTERNO' } });
    expect(consola).toHaveBeenCalledTimes(1);
    expect(socket.errores).toEqual([]);
    expect(socket.connected).toBe(true);
    expect(datos(await preguntar(socket, 'hola')).intencion).toBe('saludo');
  });

  it('un token que expira durante la conversación corta el chat en el siguiente mensaje', async () => {
    const srv = await levantar();
    const token = tokenDe(esc.usuarios.cliente1, { expiresIn: 2 }); // margen: el handshake y el primer mensaje caben en el primer segundo
    const socket = await conectar(srv.url, { token });
    datos(await preguntar(socket, 'hola'));
    await new Promise((resolver) => setTimeout(resolver, 2100)); // pasan los 2 s de vida del token
    const ack = await preguntar(socket, 'hola');
    expect(codigoError(ack)).toBe('TOKEN_INVALIDO');
    expect(socket.errores.map((e) => e.code)).toEqual(['TOKEN_INVALIDO']);
    expect(await socket.desconectado).toBe('io server disconnect');
  });
});

// ---------------------------------------------------------------------------
describe('aislamiento de datos personales por socket', () => {
  it('«mis mascotas»: cada cliente ve solo las suyas', async () => {
    const srv = await levantar();
    const uno = await conectarComo(srv, esc.usuarios.cliente1);
    const dos = await conectarComo(srv, esc.usuarios.cliente2);

    const delUno = datos(await preguntar(uno, 'mis mascotas'));
    expect(delUno.intencion).toBe('mis_mascotas');
    expect(delUno.texto).toContain('Firulais');
    expect(delUno.texto).not.toContain('Michi');
    expect(delUno.texto).not.toContain('RaraAvis');

    const delDos = datos(await preguntar(dos, 'mis mascotas'));
    expect(delDos.texto).toContain('Michi');
    expect(delDos.texto).not.toContain('Firulais');
  });

  it('servicios: el cliente ve los de la clínica pedida (activos) y nunca los de otra', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    const norte = datos(await preguntar(socket, '¿Qué servicios ofrecen?', { clinicaSlug: 'clinica-norte' }));
    expect(norte.texto).toContain('Consulta general');
    expect(norte.texto).toContain('Cirugía');
    expect(norte.texto).not.toContain('Vacunación'); // inactivo
    expect(norte.texto).not.toContain('Peluquería'); // de otra clínica

    const sur = datos(await preguntar(socket, '¿Qué servicios ofrecen?', { clinicaSlug: 'clinica-sur' }));
    expect(sur.texto).toContain('Peluquería');
    expect(sur.texto).not.toContain('Consulta general');
  });

  it('próxima cita: el cliente solo ve la suya, nunca la de otro dueño', async () => {
    const enDias = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
    const cita = (over) =>
      crearCita(db, { clinicaId: esc.clinicas.A.id, veterinarioId: esc.usuarios.vetA1.id, estado: 'CONFIRMADA', ...over });
    cita({ servicioId: esc.servicios.consultaA.id, mascotaId: esc.mascotas.firulais.id, fechaHora: enDias(3) });
    cita({ servicioId: esc.servicios.cirugiaA.id, mascotaId: esc.mascotas.michi.id, fechaHora: enDias(2) });

    const srv = await levantar();
    const uno = await conectarComo(srv, esc.usuarios.cliente1);
    const propia = datos(await preguntar(uno, '¿Cuál es mi próxima cita?'));
    expect(propia.intencion).toBe('proxima_cita');
    expect(propia.texto).toContain('Firulais');
    expect(propia.texto).not.toContain('Michi');
    expect(propia.texto).not.toContain('Cirugía');

    const dos = await conectarComo(srv, esc.usuarios.cliente2);
    const ajena = datos(await preguntar(dos, '¿Cuál es mi próxima cita?'));
    expect(ajena.texto).toContain('Michi');
    expect(ajena.texto).not.toContain('Firulais');
  });

  it('el personal con clinicaSlug ajeno recibe SU clínica (y sus datos), no la pedida', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.adminA);
    const ack = await preguntar(socket, '¿Qué servicios tenemos?', { clinicaSlug: 'clinica-sur' });
    expect(datos(ack).clinica).toEqual({ slug: 'clinica-norte', nombre: 'Clínica Norte' });
    expect(datos(ack).texto).toContain('Consulta general');
    expect(datos(ack).texto).not.toContain('Peluquería');

    const vetB = await conectarComo(srv, esc.usuarios.vetB1, { clinicaSlug: 'clinica-norte' });
    const deB = datos(await preguntar(vetB, '¿Qué servicios tenemos?', { clinicaSlug: 'clinica-norte' }));
    expect(deB.clinica.slug).toBe('clinica-sur');
    expect(deB.texto).toContain('Peluquería');
    expect(deB.texto).not.toContain('Consulta general');
  });

  it('la respuesta nunca repite la entrada del usuario (ni hostil)', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    for (const hostil of ['<script>alert(1)</script>', '${process.env}', '{{7*7}}', '🐶🐶🐶 xyzzy']) {
      const { texto } = datos(await preguntar(socket, hostil));
      expect(texto).not.toContain(hostil);
    }
  });
});

// ---------------------------------------------------------------------------
describe('salas', () => {
  it('todos entran a usuario:{id}; solo el personal entra además a clinica:{clinicaId}', async () => {
    const srv = await levantar();
    const rooms = () => srv.nsp.adapter.rooms;
    const cliente = await conectarComo(srv, esc.usuarios.cliente1);
    const admin = await conectarComo(srv, esc.usuarios.adminA);
    const vet = await conectarComo(srv, esc.usuarios.vetA1);
    const vetB = await conectarComo(srv, esc.usuarios.vetB1);
    const superAdmin = await conectarComo(srv, esc.usuarios.superAdmin);

    for (const clave of ['cliente1', 'adminA', 'vetA1', 'vetB1', 'superAdmin']) {
      expect(rooms().has(`usuario:${usuarioId(clave)}`)).toBe(true);
      expect(rooms().get(`usuario:${usuarioId(clave)}`).size).toBe(1);
    }
    expect(rooms().get(`clinica:${esc.clinicas.A.id}`)).toEqual(new Set([admin.id, vet.id]));
    expect(rooms().get(`clinica:${esc.clinicas.B.id}`)).toEqual(new Set([vetB.id]));
    // ni el cliente ni el super admin están en ninguna sala de clínica
    const enSalasDeClinica = [...rooms()].filter(([sala]) => sala.startsWith('clinica:')).flatMap(([, ids]) => [...ids]);
    expect(enSalasDeClinica).not.toContain(cliente.id);
    expect(enSalasDeClinica).not.toContain(superAdmin.id);
  });

  it('al desconectar el socket sale de sus salas', async () => {
    const srv = await levantar();
    const admin = await conectarComo(srv, esc.usuarios.adminA);
    expect(srv.nsp.adapter.rooms.has(`clinica:${esc.clinicas.A.id}`)).toBe(true);
    admin.disconnect();
    await esperarHasta(() => !srv.nsp.adapter.rooms.has(`clinica:${esc.clinicas.A.id}`));
    expect(srv.nsp.adapter.rooms.has(`usuario:${usuarioId('adminA')}`)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
describe('límites de tamaño', () => {
  it('un mensaje de más de 4 KB hace que Socket.io corte la conexión (maxHttpBufferSize)', async () => {
    const srv = await levantar();
    const socket = await conectarComo(srv, esc.usuarios.cliente1);
    await socket.bienvenida;
    const envio = socket.timeout(2000).emitWithAck('chat:mensaje', { id: 'grande', texto: 'a'.repeat(6000) }).catch((e) => e);
    await socket.desconectado;
    expect(socket.connected).toBe(false);
    expect(await envio).toBeInstanceOf(Error);
    await esperarHasta(() => srv.contarSockets(usuarioId('cliente1')) === 0);
  });
});

// ---------------------------------------------------------------------------
describe('cerrar()', () => {
  it('desconecta a todos los clientes, cierra el servidor y es idempotente', async () => {
    const srv = await levantar();
    const a = await conectarComo(srv, esc.usuarios.cliente1);
    const b = await conectarComo(srv, esc.usuarios.adminA);

    await srv.cerrar();
    expect(await a.desconectado).toBe('io server disconnect');
    expect(await b.desconectado).toBe('io server disconnect');
    expect(srv.servidor.listening).toBe(false);
    await esperarHasta(() => srv.contarSockets(usuarioId('cliente1')) === 0 && srv.contarSockets(usuarioId('adminA')) === 0);

    await expect(srv.cerrar()).resolves.toBeUndefined(); // segunda llamada
    await expect(srv.cerrar()).resolves.toBeUndefined();
    await expect(conectar(srv.url, { token: tokenDe(esc.usuarios.cliente1) })).rejects.toEqual(expect.any(String)); // ya no acepta
  });

  it('resuelve aunque el servidor HTTP ya estuviera cerrado, y sin clientes conectados', async () => {
    const srv = await levantar();
    await new Promise((resolver) => srv.servidor.close(resolver));
    await expect(srv.cerrar()).resolves.toBeUndefined();
    await expect(srv.cerrar()).resolves.toBeUndefined();
  });

  it('el servidor sigue sirviendo el REST (misma app) mientras el chat está activo', async () => {
    const srv = await levantar();
    const res = await new Promise((resolver, rechazar) => {
      http
        .get(`${srv.urlBase}/api/health`, (r) => {
          let cuerpo = '';
          r.on('data', (c) => {
            cuerpo += c;
          });
          r.on('end', () => resolver({ status: r.statusCode, cuerpo: JSON.parse(cuerpo) }));
        })
        .on('error', rechazar);
    });
    expect(res.status).toBe(200);
    expect(res.cuerpo.success).toBe(true);
  });
});
