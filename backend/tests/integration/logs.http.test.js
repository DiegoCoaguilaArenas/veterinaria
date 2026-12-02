jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Registro de peticiones (pino-http) y de errores sobre la app completa, con el logger ENCENDIDO (LOG_LEVEL=debug en una copia
// aislada de la app) y la salida de process.stdout capturada. Se verifica el contenido de las líneas JSON y, sobre todo, que
// NUNCA aparezcan contraseñas, JWT, Authorization ni cuerpos de login/registro.

const request = require('supertest');
const { crearAppAislada } = require('../helpers/appAislada');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const { PASSWORD } = require('../helpers/factories');
const { bearer, tokenDe } = require('../helpers/auth');

let app;
let db;
let esc;
let salida;

beforeEach(() => {
  ({ app, db } = crearAppAislada({ LOG_LEVEL: 'debug', NODE_ENV: 'production' }));
  esc = crearEscenario(db);
  salida = [];
  jest.spyOn(process.stdout, 'write').mockImplementation((texto) => {
    salida.push(String(texto));
    return true;
  });
});

/** Registros JSON capturados (solo las líneas que son JSON de pino). */
const registros = () =>
  salida
    .join('')
    .split('\n')
    .filter((l) => l.startsWith('{'))
    .map((l) => JSON.parse(l));
const textoCompleto = () => salida.join('');
/** Registro de "petición completada" de un método y ruta. */
const deRuta = (metodo, ruta) => registros().find((r) => r.req && r.req.method === metodo && r.req.url.split('?')[0] === ruta && r.res);

describe('registro de cada petición', () => {
  it('GET correcto: nivel info con método, ruta, IP, estado, duración e id', async () => {
    const res = await request(app).get('/api/public/etiquetas');
    expect(res.status).toBe(200);

    const r = deRuta('GET', '/api/public/etiquetas');
    expect(r).toBeDefined();
    expect(r.level).toBe(30);
    expect(r.msg).toMatch(/^GET \/api\/public\/etiquetas 200 \d+ms$/);
    expect(r.res).toEqual({ statusCode: 200 });
    expect(typeof r.responseTime).toBe('number');
    expect(r.req.id).toBe(res.headers['x-request-id']);
    expect(typeof r.req.ip).toBe('string');
    expect(r.servicio).toBe('vetsaas-api');
  });

  it('un 4xx esperado (404 de ruta, 401 sin token) se registra a nivel warn', async () => {
    await request(app).get('/api/no-existe');
    await request(app).get('/api/auth/me');

    expect(deRuta('GET', '/api/no-existe')).toMatchObject({ level: 40, res: { statusCode: 404 } });
    expect(deRuta('GET', '/api/auth/me')).toMatchObject({ level: 40, res: { statusCode: 401 } });
  });

  it('un 5xx se registra a nivel error, con el stack del error real en una línea aparte con el mismo id de petición', async () => {
    db.$failNext('servicio', 'findMany', new Error('conexión rota'));
    const res = await request(app).get('/api/servicios').set('Authorization', bearer(esc.usuarios.adminA));
    expect(res.status).toBe(500);

    const id = res.headers['x-request-id'];
    const delError = registros().filter((r) => r.req && r.req.id === id && r.level === 50);
    // línea del errorHandler (con stack) + línea de petición completada (sin stack inventado)
    const conStack = delError.find((r) => r.err);
    expect(conStack).toBeDefined();
    expect(conStack.msg).toBe('Error no controlado');
    expect(conStack.err.message).toBe('conexión rota');
    expect(conStack.err.stack).toContain('Error: conexión rota');
    const completada = delError.find((r) => r.res);
    expect(completada).toMatchObject({ level: 50, res: { statusCode: 500 } });
    expect(completada.err).toBeUndefined();
    expect(completada.msg).toMatch(/^GET \/api\/servicios 500 \(error\)$/);
  });

  it('el id entrante válido se propaga al registro y a la respuesta', async () => {
    const res = await request(app).get('/api/public/etiquetas').set('X-Request-Id', 'mi-traza-1');
    expect(res.headers['x-request-id']).toBe('mi-traza-1');
    expect(deRuta('GET', '/api/public/etiquetas').req.id).toBe('mi-traza-1');
  });

  it('el healthcheck (/api/health, cada 30 s en Docker) no se registra', async () => {
    await request(app).get('/api/health');
    expect(registros().filter((r) => r.req && r.req.url === '/api/health')).toEqual([]);
  });

  it('la query sensible se censura en la ruta registrada y las demás se conservan', async () => {
    await request(app).get('/api/public/clinicas/buscar?q=vacuna&token=secreto-abc&access_token=zzz');

    const r = registros().find((x) => x.res && x.req.url.startsWith('/api/public/clinicas/buscar'));
    expect(r.req.url).toBe('/api/public/clinicas/buscar?q=vacuna&token=[REDACTADO]&access_token=[REDACTADO]');
    expect(textoCompleto()).not.toContain('secreto-abc');
  });
});

describe('datos sensibles: nunca se registran', () => {
  it('login: no aparecen la contraseña, el correo del cuerpo como dato aparte, el token ni la respuesta', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: EMAILS.cliente1, password: PASSWORD });
    expect(res.status).toBe(200);

    const texto = textoCompleto();
    expect(texto).not.toContain(PASSWORD);
    expect(texto).not.toContain(res.body.data.token);
    expect(texto).not.toContain('"password"');
    expect(texto).not.toContain('"body"');
    expect(deRuta('POST', '/api/auth/login')).toMatchObject({ level: 30, res: { statusCode: 200 } });
  });

  it('login fallido y registro: tampoco (ni la contraseña mala ni la nueva)', async () => {
    await request(app).post('/api/auth/login').send({ email: EMAILS.cliente1, password: 'ClaveEquivocada77' });
    await request(app).post('/api/auth/register').send({ nombre: 'Nueva Persona', email: 'nueva@vet.test', password: 'ClaveRegistro88' });

    const texto = textoCompleto();
    expect(texto).not.toContain('ClaveEquivocada77');
    expect(texto).not.toContain('ClaveRegistro88');
    expect(deRuta('POST', '/api/auth/login')).toMatchObject({ level: 40, res: { statusCode: 401 } });
    expect(deRuta('POST', '/api/auth/register')).toMatchObject({ level: 30, res: { statusCode: 201 } });
  });

  it('cambio de contraseña: no se registran passwordActual, passwordNueva ni la cabecera Authorization', async () => {
    const autorizacion = bearer(esc.usuarios.cliente1);
    const token = autorizacion.replace('Bearer ', '');
    const res = await request(app)
      .patch('/api/auth/password')
      .set('Authorization', autorizacion)
      .set('Cookie', 'sesion=cookie-secreta-123')
      .send({ passwordActual: PASSWORD, passwordNueva: 'ClaveNuevaXyz99' });
    expect(res.status).toBe(200);

    const texto = textoCompleto();
    for (const secreto of [PASSWORD, 'ClaveNuevaXyz99', token, 'cookie-secreta-123', 'Bearer']) {
      expect({ secreto, aparece: texto.includes(secreto) }).toEqual({ secreto, aparece: false });
    }
    expect(texto.toLowerCase()).not.toContain('authorization');
  });

  it('un error 5xx cuyo mensaje trae un JWT o una contraseña no los escribe (el stack se censura)', async () => {
    const jwt = tokenDe(esc.usuarios.adminA);
    db.$failNext('servicio', 'findMany', new Error(`fallo con Bearer ${jwt} y password=Demo1234`));
    const res = await request(app).get('/api/servicios').set('Authorization', bearer(esc.usuarios.adminA));
    expect(res.status).toBe(500);

    const texto = textoCompleto();
    expect(texto).not.toContain(jwt);
    expect(texto).toContain('[REDACTADO]');
    // El cuerpo de la respuesta HTTP tampoco filtra el detalle (comportamiento existente)
    expect(res.text).not.toContain('Demo1234');
  });

  it('una petición con cuerpo JSON inválido se registra como 400 sin el cuerpo', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":"a@b.c","password":"SecretoMalFormado');
    expect(res.status).toBe(400);
    expect(textoCompleto()).not.toContain('SecretoMalFormado');
  });
});

describe('nivel y formato', () => {
  it('con LOG_LEVEL=error solo salen los errores (no las peticiones correctas ni los 4xx)', async () => {
    ({ app, db } = crearAppAislada({ LOG_LEVEL: 'error', NODE_ENV: 'production' }));
    esc = crearEscenario(db);
    salida = [];

    await request(app).get('/api/public/etiquetas'); // info
    await request(app).get('/api/no-existe'); // warn
    expect(registros()).toEqual([]);

    db.$failNext('servicio', 'findMany', new Error('boom'));
    await request(app).get('/api/servicios').set('Authorization', bearer(esc.usuarios.adminA));
    expect(registros().length).toBeGreaterThanOrEqual(1);
    expect(registros().every((r) => r.level >= 50)).toBe(true);
  });

  it('con LOG_LEVEL=silent no sale nada', async () => {
    ({ app, db } = crearAppAislada({ LOG_LEVEL: 'silent' }));
    esc = crearEscenario(db);
    salida = [];
    await request(app).get('/api/public/etiquetas');
    expect(salida).toEqual([]);
  });

  it('en NODE_ENV=development las líneas son legibles (no JSON) y siguen sin datos sensibles', async () => {
    ({ app, db } = crearAppAislada({ LOG_LEVEL: 'info', NODE_ENV: 'development' }));
    esc = crearEscenario(db);
    salida = [];

    await request(app).post('/api/auth/login').send({ email: EMAILS.cliente1, password: 'ClaveEquivocada77' });

    const texto = textoCompleto();
    expect(texto).toMatch(/^\d\d:\d\d:\d\d WARN {2}POST \/api\/auth\/login 401 \d+ms /m);
    expect(texto).not.toMatch(/^\{/m);
    expect(texto).not.toContain('ClaveEquivocada77');
  });
});
