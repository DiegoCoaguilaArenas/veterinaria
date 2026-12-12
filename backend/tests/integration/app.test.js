jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Humo de la aplicación completa (Express + middlewares + rutas) sobre el Prisma falso: valida el
// cableado de helpers + fake + app y los comportamientos transversales (health, 404, JSON roto,
// tamaño del body, CORS, errores 500/503, cabeceras).

const request = require('supertest');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError } = require('../helpers/http');
const { espiarErrores } = require('../helpers/logs');
const { bearer, tokenExpirado } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { errorInicializacion } = require('../helpers/fakePrisma');
const { AHORA, congelarReloj, moverReloj, restaurarReloj } = require('../helpers/reloj');

const ORIGEN_PERMITIDO = 'http://localhost:5173'; // CORS_ORIGIN de tests/setup/env.js

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

describe('GET / (bienvenida)', () => {
  it('200 con el mensaje, la ruta de salud y la de la documentación (activa en pruebas)', async () => {
    const res = await api().get('/');
    const data = esperarExito(res);

    expect(res.body.message).toBe('API de Clinipet funcionando');
    expect(data).toEqual({ servicio: 'Clinipet API', salud: '/api/health', documentacion: '/api/docs' });
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  it('es público y no consulta la base de datos', async () => {
    const res = await api().get('/');
    expect(res.status).toBe(200);
    expect(db.$calls.queryRaw).toEqual([]);
    expect(db.$calls.transaction).toBe(0);
  });
});

describe('GET /api/health', () => {
  it('200 con status "ok", uptime y timestamp ISO (reloj congelado)', async () => {
    const res = await api().get('/api/health');
    const data = esperarExito(res);

    expect(data.status).toBe('ok');
    expect(typeof data.uptime).toBe('number');
    expect(data.timestamp).toBe(AHORA.toISOString());
    expect(res.body.message).toBe('Servicio operativo');
  });

  it('es público (no exige token) y no consulta la base de datos', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(db.$calls.queryRaw).toEqual([]);
    expect(db.$calls.transaction).toBe(0);
  });

  it('responde en JSON', async () => {
    const res = await api().get('/api/health');
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });
});

describe('rutas inexistentes', () => {
  it('GET /api/nope -> 404 RUTA_NO_ENCONTRADA con el método y la URL en el mensaje', async () => {
    const res = await api().get('/api/nope');
    esperarError(res, 404, 'RUTA_NO_ENCONTRADA');
    expect(res.body.message).toContain('GET');
    expect(res.body.message).toContain('/api/nope');
  });

  it.each([
    ['POST', '/api/no-existe'],
    ['DELETE', '/api/otro/recurso/anidado'],
    ['POST', '/'], // solo el GET de la raíz (bienvenida) existe
    ['GET', '/otra-cosa'],
    ['PUT', '/otra-cosa'],
    ['GET', '/api/public/clinicas/x/y/z'],
  ])('%s %s -> 404 RUTA_NO_ENCONTRADA', async (metodo, ruta) => {
    const res = await api()[metodo.toLowerCase()](ruta);
    esperarError(res, 404, 'RUTA_NO_ENCONTRADA');
  });

  it('un subpath inexistente de un módulo protegido pide token primero (401) y, con token, da 404', async () => {
    esperarError(await api().get('/api/servicios/no/existe/aqui'), 401, 'TOKEN_INVALIDO');
    const res = await api().get('/api/servicios/no/existe/aqui').set('Authorization', bearer(esc.usuarios.adminA));
    esperarError(res, 404, 'RUTA_NO_ENCONTRADA');
  });
});

describe('cuerpo de la petición', () => {
  const adminA = () => bearer(esc.usuarios.adminA);

  it('JSON roto (con token válido) -> 400 JSON_INVALIDO', async () => {
    const res = await api()
      .post('/api/servicios')
      .set('Authorization', adminA())
      .set('Content-Type', 'application/json')
      .send('{"nombre": ');

    esperarError(res, 400, 'JSON_INVALIDO');
    expect(res.text).not.toContain('Unexpected'); // no se filtra el mensaje interno del parser
  });

  it('JSON roto sin token también -> 400 JSON_INVALIDO (el parser corre antes de la autenticación)', async () => {
    const res = await api().post('/api/auth/login').set('Content-Type', 'application/json').send('{not json}');
    esperarError(res, 400, 'JSON_INVALIDO');
  });

  it('body que es un arreglo en vez de objeto -> 400 VALIDATION_ERROR', async () => {
    const res = await api().post('/api/servicios').set('Authorization', adminA()).send([1, 2]);
    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(error.details.length).toBeGreaterThan(0);
    expect(db.$tabla('servicio')).toHaveLength(4); // nada se creó
  });

  it('body de 101 kb -> 413 PAYLOAD_DEMASIADO_GRANDE (el límite es 100 kb)', async () => {
    const res = await api()
      .post('/api/servicios')
      .set('Authorization', adminA())
      .send({ nombre: 'Grande', nombreIcono: 'Dog', descripcion: 'x'.repeat(101 * 1024) });

    expect(res.status).toBe(413);
    esperarError(res, 413, 'PAYLOAD_DEMASIADO_GRANDE');
  });

  it('un body de tamaño razonable (unos kb) sí se procesa', async () => {
    const res = await api()
      .post('/api/servicios')
      .set('Authorization', adminA())
      .send({ nombre: 'Mediano', nombreIcono: 'Dog', descripcion: 'x'.repeat(400) });
    esperarExito(res, 201);
  });
});

describe('CORS (CORS_ORIGIN = http://localhost:5173)', () => {
  it('preflight OPTIONS con un origen permitido -> 204 con access-control-allow-origin', async () => {
    const res = await api()
      .options('/api/servicios')
      .set('Origin', ORIGEN_PERMITIDO)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(ORIGEN_PERMITIDO);
    expect(res.headers['access-control-allow-methods']).toMatch(/POST/);
  });

  it('preflight con un origen NO permitido -> sin access-control-allow-origin', async () => {
    const res = await api()
      .options('/api/servicios')
      .set('Origin', 'http://sitio-malicioso.example')
      .set('Access-Control-Request-Method', 'GET');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('una petición normal con origen permitido recibe la cabecera; con otro origen, no', async () => {
    const permitido = await api().get('/api/health').set('Origin', ORIGEN_PERMITIDO);
    const ajeno = await api().get('/api/health').set('Origin', 'http://sitio-malicioso.example');

    expect(permitido.headers['access-control-allow-origin']).toBe(ORIGEN_PERMITIDO);
    expect(ajeno.headers['access-control-allow-origin']).toBeUndefined();
    expect(ajeno.status).toBe(200); // CORS lo aplica el navegador; el servidor no bloquea
  });

  it('el preflight no pasa por la autenticación (no exige token)', async () => {
    const res = await api().options('/api/citas').set('Origin', ORIGEN_PERMITIDO).set('Access-Control-Request-Method', 'GET');
    expect(res.status).toBe(204);
  });
});

describe('CORS con otras configuraciones de CORS_ORIGIN', () => {
  // La app lee CORS_ORIGIN al cargarse: se instancia una copia aislada con el valor deseado.
  function appCon(corsOrigin) {
    const respaldo = process.env.CORS_ORIGIN;
    process.env.CORS_ORIGIN = corsOrigin;
    try {
      let app;
      jest.isolateModules(() => {
        app = require('../../src/app');
      });
      return request(app);
    } finally {
      process.env.CORS_ORIGIN = respaldo;
    }
  }

  it('"*" permite cualquier origen', async () => {
    const res = await appCon('*').get('/api/health').set('Origin', 'http://cualquiera.example');
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('varios orígenes separados por coma: los de la lista pasan y los demás no', async () => {
    const app = appCon('http://a.example, http://b.example');
    const a = await app.get('/api/health').set('Origin', 'http://a.example');
    const b = await app.get('/api/health').set('Origin', 'http://b.example');
    const c = await app.get('/api/health').set('Origin', 'http://c.example');

    expect(a.headers['access-control-allow-origin']).toBe('http://a.example');
    expect(b.headers['access-control-allow-origin']).toBe('http://b.example');
    expect(c.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('errores no controlados', () => {
  let consola;
  beforeEach(() => {
    consola = espiarErrores(); // los errores internos se registran con logger.error (pino), no con console.error
  });

  it('un fallo inesperado de la BD -> 500 ERROR_INTERNO sin stack ni detalles internos', async () => {
    db.$failNext('servicio', 'findMany', new Error('conexión rota: password=secreta'));

    const res = await api().get('/api/servicios').set('Authorization', bearer(esc.usuarios.adminA));

    const error = esperarError(res, 500, 'ERROR_INTERNO');
    expect(error.details).toBeUndefined();
    expect(res.text).not.toContain('conexión rota');
    expect(res.text).not.toContain('secreta');
    expect(res.text).not.toMatch(/at .*\.js/); // ninguna traza de pila
    expect(consola).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.objectContaining({ message: expect.stringContaining('conexión rota') }) }),
      'Error no controlado'
    );
  });

  it('el siguiente request vuelve a funcionar (el fallo era de una sola vez)', async () => {
    db.$failNext('servicio', 'findMany', new Error('boom'));
    const auth = bearer(esc.usuarios.adminA);

    esperarError(await api().get('/api/servicios').set('Authorization', auth), 500, 'ERROR_INTERNO');
    const datos = esperarExito(await api().get('/api/servicios').set('Authorization', auth));
    expect(datos).toHaveLength(3);
  });

  it('BD inalcanzable (PrismaClientInitializationError) -> 503 BASE_DE_DATOS_NO_DISPONIBLE', async () => {
    db.$failNext('servicio', 'findMany', errorInicializacion('no se puede conectar a 127.0.0.1:1'));

    const res = await api().get('/api/servicios').set('Authorization', bearer(esc.usuarios.adminA));

    esperarError(res, 503, 'BASE_DE_DATOS_NO_DISPONIBLE');
    expect(res.text).not.toContain('127.0.0.1');
  });

  it('un fallo de la BD en la autenticación también se traduce a 500 (no deja la petición colgada)', async () => {
    db.$failNext('usuario', 'findUnique', new Error('boom'));
    const res = await api().get('/api/auth/me').set('Authorization', bearer(esc.usuarios.adminA));
    esperarError(res, 500, 'ERROR_INTERNO');
  });
});

describe('cabeceras', () => {
  it('no expone x-powered-by', async () => {
    const res = await api().get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('tampoco en respuestas de error', async () => {
    const res = await api().get('/api/nope');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

// helpers/auth.js contra la autenticación real de la app (GET /api/auth/me como sonda).
describe('helpers de auth (tokenDe / bearer / tokenExpirado)', () => {
  const me = (authorization) => api().get('/api/auth/me').set('Authorization', authorization);

  it('bearer(usuario) abre la sesión; el payload lleva { sub, rol, clinicaId }', async () => {
    const jwt = require('jsonwebtoken');
    const token = require('../helpers/auth').tokenDe(esc.usuarios.vetA1);

    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    expect(payload).toMatchObject({ sub: esc.usuarios.vetA1.id, rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id });
    expect(payload.exp - payload.iat).toBe(3600);
    esperarExito(await me(`Bearer ${token}`));
  });

  it('el rol y la clínica del token se ignoran: mandan los de la BD', async () => {
    const res = await me(bearer(esc.usuarios.cliente1, { payload: { rol: 'SUPER_ADMIN', clinicaId: esc.clinicas.B.id } }));
    expect(esperarExito(res)).toMatchObject({ rol: 'CLIENTE', clinicaId: null });
  });

  it.each([
    ['tokenExpirado', () => `Bearer ${tokenExpirado(esc.usuarios.adminA)}`],
    ['firmado con otro secreto', () => bearer(esc.usuarios.adminA, { secret: 'otro-secreto-de-16+-caracteres' })],
    ['sub que no es un UUID', () => bearer(esc.usuarios.adminA, { payload: { sub: 'no-es-uuid' } })],
    ['expiresIn de 1 s ya vencido (-1)', () => bearer(esc.usuarios.adminA, { expiresIn: -1 })],
  ])('token inválido (%s) -> 401 TOKEN_INVALIDO', async (_nombre, crear) => {
    esperarError(await me(crear()), 401, 'TOKEN_INVALIDO');
  });

  it('expiresIn: null firma un token sin caducidad', async () => {
    const jwt = require('jsonwebtoken');
    const token = require('../helpers/auth').tokenDe(esc.usuarios.adminA, { expiresIn: null });
    expect(jwt.decode(token).exp).toBeUndefined();
    esperarExito(await me(`Bearer ${token}`));
  });

  it('el reloj congelado afecta a iat/exp: firmar ANTES de moverlo deja un token vencido', async () => {
    const antes = bearer(esc.usuarios.adminA); // exp = AHORA + 1 h
    moverReloj(new Date(AHORA.getTime() + 2 * 3600 * 1000));

    esperarError(await me(antes), 401, 'TOKEN_INVALIDO');
    esperarExito(await me(bearer(esc.usuarios.adminA))); // firmado tras mover el reloj: vigente
  });
});

// Comprueba que helpers + fake + app + escenario encajan de punta a punta (sin reglas de negocio).
describe('cableado: helpers + fake de Prisma + app', () => {
  it('GET /api/auth/me devuelve el usuario del escenario con rol y clínica leídos de la BD falsa', async () => {
    const res = await api().get('/api/auth/me').set('Authorization', bearer(esc.usuarios.adminA));

    const data = esperarExito(res);
    expect(data).toMatchObject({
      id: esc.usuarios.adminA.id,
      email: 'admin.a@vet.test',
      rol: 'ADMIN_CLINICA',
      clinicaId: esc.clinicas.A.id,
      clinica: { slug: 'clinica-norte', estado: 'ACTIVA' },
    });
    expect('password' in data).toBe(false);
  });

  it('GET /api/servicios lista solo los de la clínica del admin, ordenados, con precio numérico', async () => {
    const res = await api().get('/api/servicios').set('Authorization', bearer(esc.usuarios.adminA));

    const data = esperarExito(res);
    expect(data.map((s) => s.nombre)).toEqual(['Cirugía', 'Consulta general', 'Vacunación']);
    expect(data.every((s) => s.clinicaId === esc.clinicas.A.id)).toBe(true);
    expect(data.map((s) => s.precio)).toEqual([350, 60, 45.5]); // Number, no el "60" del Decimal falso
  });

  it('sin token -> 401 TOKEN_INVALIDO; con token de otro rol -> 403 ROL_NO_PERMITIDO', async () => {
    esperarError(await api().get('/api/servicios'), 401, 'TOKEN_INVALIDO');
    esperarError(await api().get('/api/servicios').set('Authorization', bearer(esc.usuarios.cliente1)), 403, 'ROL_NO_PERMITIDO');
  });

  it('DELETE sin citas -> 204 sin cuerpo (esperarExito lo admite) y la fila desaparece de la BD falsa', async () => {
    const res = await api()
      .delete(`/api/servicios/${esc.servicios.vacunaAInactiva.id}`)
      .set('Authorization', bearer(esc.usuarios.adminA));

    expect(esperarExito(res, 204)).toBeUndefined();
    expect(db.$tabla('servicio').map((s) => s.nombre).sort()).toEqual(['Cirugía', 'Consulta general', 'Peluquería']);
  });

  it('db.$reset() entre pruebas deja la BD limpia y el escenario se puede recrear', async () => {
    db.$reset();
    expect(db.$tabla('usuario')).toEqual([]);

    esc = crearEscenario(db);
    expect(db.$tabla('usuario')).toHaveLength(11);
    expect(db.$tabla('clinica')).toHaveLength(3);
  });
});
