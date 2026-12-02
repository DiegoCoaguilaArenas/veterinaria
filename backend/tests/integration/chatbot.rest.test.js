jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// REST del chatbot (GET /api/chatbot/bienvenida y POST /api/chatbot/mensajes) sobre la app completa
// (Express + middlewares + rutas + servicio + motor REAL) con el Prisma falso en memoria.
// Se comprueban: autenticación (todos los roles pasan, sin authorize), validación, aislamiento de
// clínica y de dueño, el límite de mensajes (429) y los errores internos.
// Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z. OJO: el limitador captura `Date.now` al cargar
// chatbot.service (aquí, arriba, antes de congelar), así que su ventana usa el reloj REAL.

const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const env = require('../../src/config/env');
const { reiniciarLimitador } = require('../../src/modules/chatbot/chatbot.service');
const { IDS_INTENCION, NECESITA_CLINICA, SUGERENCIAS_INICIALES } = require('../../src/modules/chatbot/intenciones');
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { espiarErrores } = require('../helpers/logs');
const { bearer, tokenDe, tokenExpirado } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearCita } = require('../helpers/factories');
const { congelarReloj, restaurarReloj, enDias } = require('../helpers/reloj');

const MAX = env.CHAT_MAX_MENSAJES; // 20 (fijado en tests/setup/env.js)

let esc;
beforeEach(async () => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
  reiniciarLimitador();
  // Teléfonos distintos para comprobar de qué clínica sale cada dato.
  await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { telefono: '+51 111 000 111' } });
  await db.clinica.updateMany({ where: { id: esc.clinicas.B.id }, data: { telefono: '+51 222 000 222' } });
});
afterEach(() => {
  restaurarReloj();
  jest.restoreAllMocks();
});

// --- utilidades locales -------------------------------------------------------------------

const BIENVENIDA = '/api/chatbot/bienvenida';
const MENSAJES = '/api/chatbot/mensajes';

/**
 * Petición. `quien`: undefined (sin cabecera), un string (cabecera cruda) o un usuario del escenario
 * (se firma su token en el momento).
 */
function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo](ruta);
  if (typeof quien === 'string') req = req.set('Authorization', quien);
  else if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const bienvenida = (quien, query = '') => pedir('get', `${BIENVENIDA}${query}`, quien);
const mensaje = (quien, body) => pedir('post', MENSAJES, quien, body);

/** Envía un texto y devuelve `data` (200). */
async function preguntar(quien, texto, clinicaSlug) {
  const body = clinicaSlug === undefined ? { texto } : { texto, clinicaSlug };
  return esperarExito(await mensaje(quien, body));
}

/** La respuesta tiene exactamente la forma de RespuestaChatbot y respeta sus límites. */
function esRespuestaChatbot(data) {
  expect(Object.keys(data).sort()).toEqual(['acciones', 'clinica', 'intencion', 'sugerencias', 'texto']);
  expect(IDS_INTENCION).toContain(data.intencion);
  expect(typeof data.texto).toBe('string');
  expect(data.texto.length).toBeGreaterThan(0);
  expect(Array.isArray(data.sugerencias)).toBe(true);
  expect(data.sugerencias.length).toBeLessThanOrEqual(4);
  expect(data.acciones.length).toBeLessThanOrEqual(3);
  for (const accion of data.acciones) {
    expect(Object.keys(accion).sort()).toEqual(['etiqueta', 'ruta']);
    expect(accion.ruta).toMatch(/^\//);
  }
  if (data.clinica !== null) expect(Object.keys(data.clinica).sort()).toEqual(['nombre', 'slug']);
}

/** Cita de cliente1 (Firulais) con vetA1 en la clínica A (Consulta general), pasado mañana. */
const cita = (over = {}) =>
  crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: enDias(2),
    estado: 'CONFIRMADA',
    ...over,
  });

/** Cita de cliente2 (Michi, Cirugía, vetA2): NUNCA debe verse desde cliente1 ni desde vetA1. */
const citaAjena = (over = {}) =>
  cita({ servicioId: esc.servicios.cirugiaA.id, veterinarioId: esc.usuarios.vetA2.id, mascotaId: esc.mascotas.michi.id, ...over });

// Los errores internos ya no van a console.error sino al logger (pino): se espía `logger.error`.
const silenciarConsola = espiarErrores;

const ROLES_CON_USUARIO = [
  ['CLIENTE', 'cliente1'],
  ['ADMIN_CLINICA', 'adminA'],
  ['VETERINARIO', 'vetA1'],
  ['SUPER_ADMIN', 'superAdmin'],
];

// =================================================================================================
describe('autenticación (compartida por las dos rutas)', () => {
  const RUTAS = [
    ['GET /bienvenida', (quien) => bienvenida(quien)],
    ['POST /mensajes', (quien) => mensaje(quien, { texto: 'hola' })],
  ];

  describe.each(RUTAS)('%s', (_nombre, llamar) => {
    it('sin token -> 401 TOKEN_INVALIDO', async () => {
      esperarError(await llamar(undefined), 401, 'TOKEN_INVALIDO');
    });

    it.each([
      ['esquema distinto de Bearer', 'Token abc'],
      ['token malformado', 'Bearer no.es.un.jwt'],
      ['solo "Bearer"', 'Bearer'],
    ])('%s -> 401 TOKEN_INVALIDO', async (_n, cabecera) => {
      esperarError(await llamar(cabecera), 401, 'TOKEN_INVALIDO');
    });

    it('token expirado -> 401 TOKEN_INVALIDO', async () => {
      esperarError(await llamar(`Bearer ${tokenExpirado(esc.usuarios.cliente1)}`), 401, 'TOKEN_INVALIDO');
    });

    it('token con firma errónea -> 401 TOKEN_INVALIDO', async () => {
      const falso = tokenDe(esc.usuarios.cliente1, { secret: 'otro-secreto-que-no-es-el-real-123' });
      esperarError(await llamar(`Bearer ${falso}`), 401, 'TOKEN_INVALIDO');
    });

    it('usuario desactivado -> 401 USUARIO_INACTIVO', async () => {
      esperarError(await llamar(esc.usuarios.clienteInactivo), 401, 'USUARIO_INACTIVO');
    });

    it('personal de una clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
      esperarError(await llamar(esc.usuarios.adminS), 403, 'CLINICA_SUSPENDIDA');
    });

    it('un usuario rechazado en la autenticación nunca llega al límite de mensajes (siempre 401, nunca 429)', async () => {
      for (let i = 0; i < MAX + 3; i += 1) esperarError(await llamar(esc.usuarios.clienteInactivo), 401, 'USUARIO_INACTIVO');
    });
  });

  it('un rol no restringe: el asistente es para todos los roles (ningún 403 ROL_NO_PERMITIDO)', async () => {
    for (const [, clave] of ROLES_CON_USUARIO) {
      expect((await bienvenida(esc.usuarios[clave])).status).toBe(200);
      expect((await mensaje(esc.usuarios[clave], { texto: 'hola' })).status).toBe(200);
    }
  });
});

// =================================================================================================
describe('GET /api/chatbot/bienvenida', () => {
  it.each(ROLES_CON_USUARIO)('%s: 200 "Bienvenida del asistente" con las sugerencias iniciales de su rol', async (rol, clave) => {
    const esPersonal = rol === 'ADMIN_CLINICA' || rol === 'VETERINARIO';
    const res = await bienvenida(esc.usuarios[clave]);
    const data = esperarExito(res, 200);
    expect(res.body.message).toBe('Bienvenida del asistente');
    expect(res.body.meta).toBeUndefined();
    esRespuestaChatbot(data);
    expect(data.intencion).toBe('bienvenida');
    // El personal siempre conversa en su clínica; CLIENTE y SUPER_ADMIN sin slug no tienen clínica.
    expect(data.clinica).toEqual(esPersonal ? { slug: 'clinica-norte', nombre: 'Clínica Norte' } : null);
    expect(data.acciones).toEqual([]);
    expect(data.sugerencias).toEqual(SUGERENCIAS_INICIALES(rol, esPersonal));
    expect(data.sugerencias.length).toBeGreaterThan(0);
    noFiltraPassword(res);
  });

  it('CLIENTE con clinicaSlug: bienvenida de esa clínica y sus sugerencias (con clínica)', async () => {
    const data = esperarExito(await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=clinica-sur'));
    esRespuestaChatbot(data);
    expect(data.clinica).toEqual({ slug: 'clinica-sur', nombre: 'Clínica Sur' });
    expect(data.texto).toContain('Clínica Sur');
    expect(data.texto).not.toContain('Clínica Norte');
    expect(data.sugerencias).toEqual(SUGERENCIAS_INICIALES('CLIENTE', true));
  });

  it('SUPER_ADMIN con clinicaSlug: la clínica indicada', async () => {
    const data = esperarExito(await bienvenida(esc.usuarios.superAdmin, '?clinicaSlug=clinica-norte'));
    expect(data.clinica).toEqual({ slug: 'clinica-norte', nombre: 'Clínica Norte' });
  });

  it('el slug se recorta y se pasa a minúsculas antes de validarlo', async () => {
    const data = esperarExito(await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=%20Clinica-SUR%20'));
    expect(data.clinica.slug).toBe('clinica-sur');
  });

  it.each(['adminA', 'vetA1'])('el personal (%s) con el slug de OTRA clínica recibe la bienvenida de la suya', async (clave) => {
    const data = esperarExito(await bienvenida(esc.usuarios[clave], '?clinicaSlug=clinica-sur'));
    expect(data.clinica).toEqual({ slug: 'clinica-norte', nombre: 'Clínica Norte' });
    expect(data.texto).toContain('Clínica Norte');
    expect(data.texto).not.toContain('Clínica Sur');
  });

  it('el personal sin slug también recibe su clínica', async () => {
    const data = esperarExito(await bienvenida(esc.usuarios.adminB));
    expect(data.clinica).toEqual({ slug: 'clinica-sur', nombre: 'Clínica Sur' });
  });

  describe('404 y 400', () => {
    it.each([
      ['inexistente', 'no-existe'],
      ['suspendida', 'clinica-suspendida'],
    ])('clínica %s -> 404 CLINICA_NO_ENCONTRADA', async (_n, slug) => {
      const res = await bienvenida(esc.usuarios.cliente1, `?clinicaSlug=${slug}`);
      esperarError(res, 404, 'CLINICA_NO_ENCONTRADA');
      expect(res.body.message).toBe('La clínica no existe o no está disponible');
    });

    it.each([
      ['mayúsculas y guion bajo', '?clinicaSlug=Mi_Clinica'],
      ['demasiado corto (2 caracteres)', '?clinicaSlug=ab'],
      ['demasiado largo (81 caracteres)', `?clinicaSlug=${'a'.repeat(81)}`],
      ['guion al principio', '?clinicaSlug=-clinica'],
      ['dos guiones seguidos', '?clinicaSlug=cli--nica'],
      ['con espacio dentro', '?clinicaSlug=cli%20nica'],
    ])('slug inválido (%s) -> 400 VALIDATION_ERROR sobre clinicaSlug', async (_n, query) => {
      const error = esperarError(await bienvenida(esc.usuarios.cliente1, query), 400, 'VALIDATION_ERROR');
      expect(error.details.map((d) => d.campo)).toEqual(['clinicaSlug']);
    });

    it('un parámetro de query desconocido -> 400 (la query es estricta)', async () => {
      const error = esperarError(await bienvenida(esc.usuarios.cliente1, '?clinica=clinica-sur'), 400, 'VALIDATION_ERROR');
      expect(error.details[0].mensaje).toContain('Campos no permitidos: clinica');
    });

    it('clinicaSlug repetido (llega como arreglo) -> 400', async () => {
      esperarError(await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=a-b&clinicaSlug=c-d'), 400, 'VALIDATION_ERROR');
    });

    it('la validación va antes que la clínica: el personal con un slug inválido también recibe 400', async () => {
      esperarError(await bienvenida(esc.usuarios.adminA, '?clinicaSlug=Mal_Slug'), 400, 'VALIDATION_ERROR');
    });
  });

  it('NO consume cupo: 3 veces el límite de bienvenidas y aun así caben los mensajes completos', async () => {
    for (let i = 0; i < MAX * 3; i += 1) expect((await bienvenida(esc.usuarios.cliente1)).status).toBe(200);
    for (let i = 0; i < MAX; i += 1) expect((await mensaje(esc.usuarios.cliente1, { texto: 'hola' })).status).toBe(200);
    esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'hola' }), 429, 'DEMASIADOS_MENSAJES');
    // ... y con el cupo agotado la bienvenida sigue respondiendo.
    expect((await bienvenida(esc.usuarios.cliente1)).status).toBe(200);
  });

  it('otros métodos no existen: POST /bienvenida -> 404 RUTA_NO_ENCONTRADA', async () => {
    esperarError(await pedir('post', BIENVENIDA, esc.usuarios.cliente1, {}), 404, 'RUTA_NO_ENCONTRADA');
  });
});

// =================================================================================================
describe('POST /api/chatbot/mensajes', () => {
  it.each(ROLES_CON_USUARIO)('%s: 200 (no 201) "Respuesta del asistente" con la forma de RespuestaChatbot', async (_rol, clave) => {
    const res = await mensaje(esc.usuarios[clave], { texto: 'hola' });
    const data = esperarExito(res, 200);
    expect(res.body.message).toBe('Respuesta del asistente');
    expect(res.body.meta).toBeUndefined();
    esRespuestaChatbot(data);
    expect(data.intencion).toBe('saludo');
    noFiltraPassword(res);
  });

  it('el texto se recorta (espacios alrededor) y la intención no depende de mayúsculas ni tildes', async () => {
    expect((await preguntar(esc.usuarios.cliente1, '   HOLA   ')).intencion).toBe('saludo');
    expect((await preguntar(esc.usuarios.cliente1, '¿CUÁNTO cuesta?', 'clinica-norte')).intencion).toBe('servicios_clinica');
  });

  it('un texto de exactamente 500 caracteres es válido', async () => {
    const data = await preguntar(esc.usuarios.cliente1, `hola ${'a'.repeat(495)}`);
    esRespuestaChatbot(data);
  });

  describe('respuestas con datos reales y aislamiento', () => {
    it('servicios: CLIENTE con el slug de A ve SOLO los activos de A, con duración y precio', async () => {
      const data = await preguntar(esc.usuarios.cliente1, '¿Qué servicios ofrecen?', 'clinica-norte');
      esRespuestaChatbot(data);
      expect(data.intencion).toBe('servicios_clinica');
      expect(data.clinica).toEqual({ slug: 'clinica-norte', nombre: 'Clínica Norte' });
      expect(data.texto).toContain('Consulta general — 30 min — S/ 60.00');
      expect(data.texto).toContain('Cirugía — 90 min — S/ 350.00');
      for (const ajeno of ['Vacunación', 'Peluquería', 'Clínica Sur']) expect(data.texto).not.toContain(ajeno);
      expect(data.acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/clinica-norte/reservar' }]);
    });

    it('servicios: con el slug de B el mismo cliente ve SOLO los de B', async () => {
      const data = await preguntar(esc.usuarios.cliente1, '¿Qué servicios ofrecen?', 'clinica-sur');
      expect(data.texto).toContain('Peluquería — 30 min — S/ 40.00');
      for (const ajeno of ['Consulta general', 'Cirugía', 'Clínica Norte']) expect(data.texto).not.toContain(ajeno);
      expect(data.acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/clinica-sur/reservar' }]);
    });

    it('servicios sin clínica: pide abrir la página de una (sin consultar servicios)', async () => {
      const espia = jest.spyOn(db.servicio, 'findMany');
      const data = await preguntar(esc.usuarios.cliente1, '¿Qué servicios ofrecen?');
      expect(data.texto).toBe(NECESITA_CLINICA);
      expect(data.clinica).toBeNull();
      expect(data.acciones).toEqual([{ etiqueta: 'Buscar clínicas', ruta: '/' }]);
      expect(espia).not.toHaveBeenCalled();
    });

    it.each([
      ['adminA', 'clinica-norte', 'Consulta general', 'Peluquería', '+51 111 000 111'],
      ['vetA1', 'clinica-norte', 'Consulta general', 'Peluquería', '+51 111 000 111'],
      ['adminB', 'clinica-sur', 'Peluquería', 'Consulta general', '+51 222 000 222'],
      ['vetB1', 'clinica-sur', 'Peluquería', 'Cirugía', '+51 222 000 222'],
    ])('el personal (%s) que envía el slug de OTRA clínica recibe SIEMPRE la suya (%s)', async (clave, slugPropio, propio, ajeno, telefono) => {
      const otroSlug = slugPropio === 'clinica-norte' ? 'clinica-sur' : 'clinica-norte';
      const servicios = await preguntar(esc.usuarios[clave], '¿Qué servicios tenemos?', otroSlug);
      expect(servicios.clinica.slug).toBe(slugPropio);
      expect(servicios.texto).toContain(propio);
      expect(servicios.texto).not.toContain(ajeno);

      const ubicacion = await preguntar(esc.usuarios[clave], 'dirección y teléfono', otroSlug);
      expect(ubicacion.intencion).toBe('ubicacion_clinica');
      expect(ubicacion.texto).toContain(telefono);
    });

    it('equipo: solo los veterinarios activos de la clínica consultada', async () => {
      const data = await preguntar(esc.usuarios.cliente1, '¿Quién atiende?', 'clinica-norte');
      expect(data.intencion).toBe('veterinarios_clinica');
      expect(data.texto).toContain('Vet A1');
      expect(data.texto).toContain('Vet A2');
      for (const ajeno of ['Vet A Inactivo', 'Vet B1']) expect(data.texto).not.toContain(ajeno);
    });

    it('mis mascotas: CLIENTE ve solo las suyas (nunca las de otro dueño ni las del personal)', async () => {
      const uno = await preguntar(esc.usuarios.cliente1, 'mis mascotas');
      expect(uno.intencion).toBe('mis_mascotas');
      expect(uno.texto).toContain('Firulais — Perro');
      for (const ajeno of ['Michi', 'RaraAvis']) expect(uno.texto).not.toContain(ajeno);
      expect(uno.acciones).toEqual([{ etiqueta: 'Ver mis mascotas', ruta: '/cuenta/mascotas' }]);

      const dos = await preguntar(esc.usuarios.cliente2, 'mis mascotas');
      expect(dos.texto).toContain('Michi — Gato');
      expect(dos.texto).not.toContain('Firulais');
    });

    it('mis mascotas con un rol que no es CLIENTE: no entendido (no filtra mascotas)', async () => {
      const data = await preguntar(esc.usuarios.adminA, 'mis mascotas');
      expect(data.intencion).toBe('no_entendido');
      expect(data.texto).not.toContain('RaraAvis');
    });

    it('próxima cita (CLIENTE): la suya, nunca la de otro cliente', async () => {
      cita({ fechaHora: enDias(3) });
      citaAjena({ fechaHora: enDias(1) }); // más próxima, pero de cliente2
      const data = await preguntar(esc.usuarios.cliente1, '¿Cuál es mi próxima cita?');
      expect(data.intencion).toBe('proxima_cita');
      expect(data.texto).toContain('Consulta general');
      expect(data.texto).toContain('Firulais');
      expect(data.texto).toContain('Vet A1');
      for (const ajeno of ['Cirugía', 'Michi', 'Vet A2']) expect(data.texto).not.toContain(ajeno);
      expect(data.acciones).toEqual([{ etiqueta: 'Ver mis citas', ruta: '/cuenta/citas' }]);
    });

    it('próxima cita sin citas: lo dice y propone reservar', async () => {
      const data = await preguntar(esc.usuarios.cliente2, 'mi próxima cita');
      expect(data.texto).toContain('No tienes citas próximas');
    });

    it('próxima cita (VETERINARIO): solo las suyas; (ADMIN_CLINICA): las de su clínica', async () => {
      cita({ fechaHora: enDias(1) });
      citaAjena({ fechaHora: enDias(2) });
      const vet = await preguntar(esc.usuarios.vetA1, '¿Cuál es mi próxima cita?');
      expect(vet.texto).toContain('Firulais');
      expect(vet.texto).not.toContain('Michi');
      expect(vet.acciones).toEqual([{ etiqueta: 'Ver las citas', ruta: '/panel/citas' }]);

      const admin = await preguntar(esc.usuarios.adminA, '¿Cuál es mi próxima cita?');
      expect(admin.texto).toContain('Firulais');
      expect(admin.texto).toContain('Michi');

      const otraClinica = await preguntar(esc.usuarios.adminB, '¿Cuál es mi próxima cita?');
      expect(otraClinica.texto).not.toContain('Firulais');
      expect(otraClinica.texto).not.toContain('Michi');
    });

    it('la respuesta nunca incluye ids, correos ni enlaces de reunión', async () => {
      cita({ modalidad: 'VIRTUAL', linkReunion: 'https://meet.jit.si/secreto-123' });
      const res = await mensaje(esc.usuarios.cliente1, { texto: 'mi próxima cita' });
      const texto = JSON.stringify(res.body);
      for (const dato of ['secreto-123', 'meet.jit.si', esc.usuarios.cliente1.id, esc.usuarios.cliente1.email, esc.mascotas.firulais.id]) {
        expect(texto).not.toContain(dato);
      }
    });

    it('consulta médica: descargo fijo, sin repetir el síntoma y con acción de reservar', async () => {
      const data = await preguntar(esc.usuarios.cliente1, 'Mi perro vomita desde ayer', 'clinica-norte');
      expect(data.intencion).toBe('consejo_medico');
      expect(data.texto).toContain('No puedo dar diagnósticos ni indicar medicamentos');
      expect(data.texto).not.toContain('vomita');
      expect(data.acciones).toEqual([{ etiqueta: 'Reservar una cita', ruta: '/c/clinica-norte/reservar' }]);
    });

    it('una emergencia da el teléfono de la clínica consultada', async () => {
      const data = await preguntar(esc.usuarios.cliente1, 'es una emergencia, convulsiona', 'clinica-sur');
      expect(data.intencion).toBe('consejo_medico');
      expect(data.texto).toContain('+51 222 000 222');
      expect(data.texto).not.toContain('+51 111 000 111');
    });

    it.each(['xyzzy', '???', '<script>alert(1)</script>', '${process.env.JWT_SECRET}', '{{7*7}}'])(
      'texto hostil %j: responde sin repetirlo ni lanzar',
      async (texto) => {
        const data = await preguntar(esc.usuarios.cliente1, texto);
        esRespuestaChatbot(data);
        expect(data.intencion).toBe('no_entendido');
        expect(data.texto).not.toContain(texto);
        expect(JSON.stringify(data)).not.toContain('jest-secreto');
      }
    );
  });

  describe('404', () => {
    it.each([
      ['inexistente', 'cliente1', 'no-existe'],
      ['suspendida', 'cliente1', 'clinica-suspendida'],
      ['suspendida (SUPER_ADMIN)', 'superAdmin', 'clinica-suspendida'],
    ])('clínica %s -> 404 CLINICA_NO_ENCONTRADA', async (_n, clave, clinicaSlug) => {
      const res = await mensaje(esc.usuarios[clave], { texto: 'hola', clinicaSlug });
      esperarError(res, 404, 'CLINICA_NO_ENCONTRADA');
      expect(res.body.message).toBe('La clínica no existe o no está disponible');
    });

    it('GET /mensajes no existe (404 RUTA_NO_ENCONTRADA)', async () => {
      esperarError(await pedir('get', MENSAJES, esc.usuarios.cliente1), 404, 'RUTA_NO_ENCONTRADA');
    });
  });

  describe('400 y 413', () => {
    const campos = (error) => error.details.map((d) => d.campo);

    it.each([
      ['texto vacío', { texto: '' }],
      ['texto de solo espacios', { texto: '    ' }],
    ])('%s -> 400 VALIDATION_ERROR sobre texto', async (_n, body) => {
      const error = esperarError(await mensaje(esc.usuarios.cliente1, body), 400, 'VALIDATION_ERROR');
      expect(campos(error)).toEqual(['texto']);
      expect(error.details[0].mensaje).toBe('No puede estar vacío');
    });

    it('501 caracteres -> 400 con "Debe tener como máximo 500 caracteres"', async () => {
      const error = esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'a'.repeat(501) }), 400, 'VALIDATION_ERROR');
      expect(error.details).toEqual([{ campo: 'texto', mensaje: 'Debe tener como máximo 500 caracteres' }]);
    });

    it('501 caracteres tras recortar los espacios sí cuenta; 500 más espacios es válido', async () => {
      expect((await mensaje(esc.usuarios.cliente1, { texto: `  ${'a'.repeat(500)}  ` })).status).toBe(200);
    });

    it('sin texto -> 400 "Este campo es obligatorio"', async () => {
      const error = esperarError(await mensaje(esc.usuarios.cliente1, {}), 400, 'VALIDATION_ERROR');
      expect(error.details).toEqual([{ campo: 'texto', mensaje: 'Este campo es obligatorio' }]);
    });

    it('texto que no es una cadena -> 400', async () => {
      esperarError(await mensaje(esc.usuarios.cliente1, { texto: 123 }), 400, 'VALIDATION_ERROR');
      esperarError(await mensaje(esc.usuarios.cliente1, { texto: ['hola'] }), 400, 'VALIDATION_ERROR');
    });

    it('campo extra -> 400 "Campos no permitidos" (cuerpo estricto)', async () => {
      const error = esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'hola', usuarioId: esc.usuarios.cliente2.id }), 400, 'VALIDATION_ERROR');
      expect(error.details[0].mensaje).toContain('Campos no permitidos: usuarioId');
    });

    it.each([
      ['mayúsculas y guion bajo', 'Mi_Clinica'],
      ['demasiado corto', 'ab'],
      ['vacío', ''],
    ])('clinicaSlug inválido (%s) -> 400 sobre clinicaSlug', async (_n, clinicaSlug) => {
      const error = esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'hola', clinicaSlug }), 400, 'VALIDATION_ERROR');
      expect([...new Set(campos(error))]).toEqual(['clinicaSlug']);
    });

    it('varios errores a la vez se devuelven juntos', async () => {
      const error = esperarError(await mensaje(esc.usuarios.cliente1, { texto: '', clinicaSlug: 'MAL_slug', extra: 1 }), 400, 'VALIDATION_ERROR');
      expect(error.details.length).toBeGreaterThanOrEqual(2);
    });

    it('cuerpo que no es un objeto (arreglo) o ausente -> 400 VALIDATION_ERROR', async () => {
      esperarError(await mensaje(esc.usuarios.cliente1, ['hola']), 400, 'VALIDATION_ERROR');
      esperarError(await pedir('post', MENSAJES, esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
    });

    it('JSON roto -> 400 JSON_INVALIDO', async () => {
      const res = await api()
        .post(MENSAJES)
        .set('Authorization', bearer(esc.usuarios.cliente1))
        .set('Content-Type', 'application/json')
        .send('{"texto": ');
      esperarError(res, 400, 'JSON_INVALIDO');
      expect(res.text).not.toContain('Unexpected');
    });

    it('cuerpo de 101 kb -> 413 PAYLOAD_DEMASIADO_GRANDE', async () => {
      const res = await mensaje(esc.usuarios.cliente1, { texto: 'a'.repeat(101 * 1024) });
      esperarError(res, 413, 'PAYLOAD_DEMASIADO_GRANDE');
    });

    it('los mensajes rechazados por validación NO consumen cupo', async () => {
      for (let i = 0; i < MAX + 5; i += 1) esperarError(await mensaje(esc.usuarios.cliente1, { texto: '' }), 400, 'VALIDATION_ERROR');
      for (let i = 0; i < MAX; i += 1) expect((await mensaje(esc.usuarios.cliente1, { texto: 'hola' })).status).toBe(200);
      esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'hola' }), 429, 'DEMASIADOS_MENSAJES');
    });
  });

  describe('429 DEMASIADOS_MENSAJES', () => {
    it(`el mensaje ${MAX + 1} del minuto responde 429 con details.reintentarEnSeg`, async () => {
      for (let i = 0; i < MAX; i += 1) expect((await mensaje(esc.usuarios.cliente1, { texto: 'hola' })).status).toBe(200);

      const res = await mensaje(esc.usuarios.cliente1, { texto: 'hola' });
      const error = esperarError(res, 429, 'DEMASIADOS_MENSAJES');
      expect(res.body.message).toBe('Has enviado demasiados mensajes; espera un momento antes de seguir');
      expect(Object.keys(error.details)).toEqual(['reintentarEnSeg']);
      expect(Number.isInteger(error.details.reintentarEnSeg)).toBe(true);
      expect(error.details.reintentarEnSeg).toBeGreaterThanOrEqual(1);
      expect(error.details.reintentarEnSeg).toBeLessThanOrEqual(env.CHAT_VENTANA_MS / 1000);
      expect(res.body.data).toBeUndefined();
    });

    it('sigue rechazando mientras dure la ventana', async () => {
      for (let i = 0; i < MAX; i += 1) await mensaje(esc.usuarios.vetA1, { texto: 'hola' });
      for (let i = 0; i < 3; i += 1) esperarError(await mensaje(esc.usuarios.vetA1, { texto: 'hola' }), 429, 'DEMASIADOS_MENSAJES');
    });

    it('el cupo es por usuario: agotar el de uno no afecta a otro', async () => {
      for (let i = 0; i < MAX + 1; i += 1) await mensaje(esc.usuarios.cliente1, { texto: 'hola' });
      esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'hola' }), 429, 'DEMASIADOS_MENSAJES');
      expect((await mensaje(esc.usuarios.cliente2, { texto: 'hola' })).status).toBe(200);
      expect((await mensaje(esc.usuarios.adminA, { texto: 'hola' })).status).toBe(200);
    });

    it('un mensaje rechazado por 404 (clínica) también consume cupo: el cupo se descuenta primero', async () => {
      for (let i = 0; i < MAX; i += 1) {
        esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'hola', clinicaSlug: 'no-existe' }), 404, 'CLINICA_NO_ENCONTRADA');
      }
      esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'hola', clinicaSlug: 'no-existe' }), 429, 'DEMASIADOS_MENSAJES');
    });

    it('reiniciarLimitador devuelve el cupo (aislamiento entre tests)', async () => {
      for (let i = 0; i < MAX + 1; i += 1) await mensaje(esc.usuarios.cliente1, { texto: 'hola' });
      reiniciarLimitador();
      expect((await mensaje(esc.usuarios.cliente1, { texto: 'hola' })).status).toBe(200);
    });
  });

  describe('errores internos', () => {
    it('un fallo de la BD en una fuente -> 500 ERROR_INTERNO sin filtrar detalles, y la siguiente petición funciona', async () => {
      const consola = silenciarConsola();
      db.$failNext('servicio', 'findMany', new Error('conexión rota: password=secreta'));

      const res = await mensaje(esc.usuarios.cliente1, { texto: '¿Qué servicios ofrecen?', clinicaSlug: 'clinica-norte' });
      const error = esperarError(res, 500, 'ERROR_INTERNO');
      expect(error.details).toBeUndefined();
      expect(res.text).not.toContain('secreta');
      expect(res.text).not.toContain('conexión rota');
      expect(consola).toHaveBeenCalled();

      const otra = await preguntar(esc.usuarios.cliente1, '¿Qué servicios ofrecen?', 'clinica-norte');
      expect(otra.intencion).toBe('servicios_clinica');
    });

    it('un fallo al buscar la clínica en la bienvenida -> 500 ERROR_INTERNO', async () => {
      silenciarConsola();
      db.$failNext('clinica', 'findFirst', new Error('boom'));
      esperarError(await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=clinica-norte'), 500, 'ERROR_INTERNO');
      expect((await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=clinica-norte')).status).toBe(200);
    });

    it('un fallo al buscar la clínica en un mensaje -> 500 ERROR_INTERNO (el mensaje ya consumió cupo)', async () => {
      silenciarConsola();
      db.$failNext('clinica', 'findFirst', new Error('boom'));
      esperarError(await mensaje(esc.usuarios.cliente1, { texto: 'hola', clinicaSlug: 'clinica-norte' }), 500, 'ERROR_INTERNO');
    });
  });
});
