jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Límite de intentos FALLIDOS de /auth/login, /auth/register y PATCH /auth/password sobre la app completa, con valores
// bajos (LOGIN_MAX_INTENTOS=3) en copias aisladas de la app (cada test usa la suya: contadores limpios) y la IP del cliente
// según TRUST_PROXY (la app real corre detrás de nginx / Render).

const { crearAppAislada } = require('../helpers/appAislada');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const { PASSWORD } = require('../helpers/factories');
const { bearer } = require('../helpers/auth');
const { esperarError, esperarExito } = require('../helpers/http');
const { crearValidador } = require('../helpers/contrato');
const { crearEspecificacion } = require('../../src/docs/openapi');
const request = require('supertest');

const MAX = 3;
const VENTANA_MS = 900_000;
const { validarRespuesta } = crearValidador(crearEspecificacion({ serverUrl: '/api' }));

let app;
let db;
let esc;
let limites;

/** Copia nueva de la app (contadores en cero) con el entorno indicado y el escenario sembrado. */
function arrancar(variables = {}) {
  ({ app, db, limites } = crearAppAislada({
    LOGIN_MAX_INTENTOS: MAX,
    LOGIN_VENTANA_MS: VENTANA_MS,
    TRUST_PROXY: undefined,
    ...variables,
  }));
  esc = crearEscenario(db);
}

beforeEach(() => arrancar());

const post = (ruta, cuerpo, cabeceras = {}) => {
  let pedido = request(app).post(ruta);
  for (const [k, v] of Object.entries(cabeceras)) pedido = pedido.set(k, v);
  return pedido.send(cuerpo);
};
const login = (email, password, cabeceras) => post('/api/auth/login', { email, password }, cabeceras);
const loginMal = (email = EMAILS.cliente1, cabeceras) => login(email, 'incorrecta1', cabeceras);
const loginBien = (email = EMAILS.cliente1, cabeceras) => login(email, PASSWORD, cabeceras);

async function agotar(email = EMAILS.cliente1, cabeceras) {
  for (let i = 0; i < MAX; i += 1) esperarError(await loginMal(email, cabeceras), 401, 'CREDENCIALES_INVALIDAS');
}

describe('POST /auth/login: límite de intentos fallidos', () => {
  it('permite LOGIN_MAX_INTENTOS fallos y responde 429 DEMASIADOS_INTENTOS al siguiente', async () => {
    await agotar();

    const res = await loginMal();
    const error = esperarError(res, 429, 'DEMASIADOS_INTENTOS');
    expect(error.details).toEqual({ reintentarEnSeg: VENTANA_MS / 1000 });
    expect(res.body.message).toMatch(/demasiados intentos/i);
  });

  it('el 429 trae Retry-After (en segundos) y cumple el contrato del spec', async () => {
    await agotar();
    const res = await loginMal();

    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe(String(VENTANA_MS / 1000));
    validarRespuesta('POST', '/auth/login', res);
  });

  it('con el cupo agotado, ni siquiera la contraseña correcta entra (y la respuesta no cambia)', async () => {
    await agotar();
    const mal = await loginMal();
    const bien = await loginBien();

    expect(bien.status).toBe(429);
    expect(bien.body).toEqual(mal.body);
    expect(bien.text).not.toContain('token');
  });

  it('no revela si el correo existe: un correo inexistente y uno real dan el mismo 429', async () => {
    await agotar(EMAILS.cliente1);
    await agotar('nadie@vet.test');

    const real = await loginMal(EMAILS.cliente1);
    const falso = await loginMal('nadie@vet.test');
    expect(real.status).toBe(429);
    expect(falso.status).toBe(429);
    expect(falso.body).toEqual(real.body);
    expect(falso.headers['retry-after']).toBe(real.headers['retry-after']);
  });

  it('los logins CORRECTOS no cuentan: se puede iniciar sesión muchas más veces que el máximo', async () => {
    for (let i = 0; i < MAX * 3; i += 1) esperarExito(await loginBien());
    // y el cupo de fallos sigue completo
    await agotar();
    expect((await loginMal()).status).toBe(429);
  });

  it('un cuerpo mal formado (400) también cuenta como intento fallido', async () => {
    for (let i = 0; i < MAX; i += 1) esperarError(await post('/api/auth/login', { email: EMAILS.cliente1 }), 400, 'VALIDATION_ERROR');
    esperarError(await loginMal(), 429, 'DEMASIADOS_INTENTOS');
  });

  it('un usuario desactivado (403 con la contraseña correcta) cuenta como fallo', async () => {
    for (let i = 0; i < MAX; i += 1) esperarError(await loginBien(EMAILS.clienteInactivo), 403, 'USUARIO_INACTIVO');
    esperarError(await loginBien(EMAILS.clienteInactivo), 429, 'DEMASIADOS_INTENTOS');
  });

  it('la clave incluye el correo: bloquear uno no impide que otro cuenta inicie sesión desde la misma IP', async () => {
    await agotar(EMAILS.cliente1);
    esperarError(await loginMal(EMAILS.cliente1), 429, 'DEMASIADOS_INTENTOS');

    esperarExito(await loginBien(EMAILS.cliente2));
    esperarError(await loginMal(EMAILS.cliente2), 401, 'CREDENCIALES_INVALIDAS');
  });

  it('el correo se normaliza: mayúsculas y espacios no esquivan el límite', async () => {
    await loginMal('CLIENTE1@vet.test');
    await loginMal('  cliente1@VET.test ');
    await loginMal('Cliente1@vet.test');
    esperarError(await loginMal(EMAILS.cliente1), 429, 'DEMASIADOS_INTENTOS');
  });

  it('se puede reintentar al vencer la ventana', async () => {
    jest.useFakeTimers({ now: new Date('2026-06-01T10:00:00Z'), doNotFake: ['nextTick', 'setImmediate', 'setTimeout', 'setInterval'] });
    try {
      arrancar(); // el reloj falso debe estar activo cuando se crea el limitador (Date.now se resuelve al llamar)
      await agotar();
      esperarError(await loginMal(), 429, 'DEMASIADOS_INTENTOS');

      jest.setSystemTime(new Date('2026-06-01T10:15:01Z'));
      esperarExito(await loginBien());
      esperarError(await loginMal(), 401, 'CREDENCIALES_INVALIDAS');
    } finally {
      jest.useRealTimers();
    }
  });

  it('reiniciarLimites() deja todos los contadores en cero', async () => {
    await agotar();
    limites.reiniciarLimites();
    esperarError(await loginMal(), 401, 'CREDENCIALES_INVALIDAS');
  });

  it('el resto de la API no se ve afectada por el bloqueo del login', async () => {
    await agotar();
    esperarError(await loginMal(), 429, 'DEMASIADOS_INTENTOS');

    const salud = await request(app).get('/api/health');
    expect(salud.status).toBe(200);
    const yo = await request(app).get('/api/auth/me').set('Authorization', bearer(esc.usuarios.cliente1));
    esperarExito(yo);
  });
});

describe('IP del cliente según TRUST_PROXY', () => {
  it('sin proxy de confianza (por defecto) se ignora X-Forwarded-For: falsearlo NO esquiva el límite', async () => {
    for (let i = 0; i < MAX; i += 1) {
      esperarError(await loginMal(EMAILS.cliente1, { 'X-Forwarded-For': `10.0.0.${i}` }), 401, 'CREDENCIALES_INVALIDAS');
    }
    esperarError(await loginMal(EMAILS.cliente1, { 'X-Forwarded-For': '10.9.9.9' }), 429, 'DEMASIADOS_INTENTOS');
  });

  describe('TRUST_PROXY=1 (detrás de nginx o de Render)', () => {
    beforeEach(() => arrancar({ TRUST_PROXY: '1' }));

    it('cada IP real tiene su contador: bloquear a un cliente no bloquea a los demás', async () => {
      await agotar(EMAILS.cliente1, { 'X-Forwarded-For': '203.0.113.10' });
      esperarError(await loginMal(EMAILS.cliente1, { 'X-Forwarded-For': '203.0.113.10' }), 429, 'DEMASIADOS_INTENTOS');

      // otra IP, mismo correo: tiene su cupo
      esperarError(await loginMal(EMAILS.cliente1, { 'X-Forwarded-For': '203.0.113.11' }), 401, 'CREDENCIALES_INVALIDAS');
      esperarExito(await loginBien(EMAILS.cliente1, { 'X-Forwarded-For': '203.0.113.11' }));
    });

    it('solo se confía en el último salto: un atacante no esquiva el límite escribiendo IPs a la izquierda', async () => {
      for (let i = 0; i < MAX; i += 1) {
        esperarError(await loginMal(EMAILS.cliente1, { 'X-Forwarded-For': `198.51.100.${i}, 203.0.113.10` }), 401, 'CREDENCIALES_INVALIDAS');
      }
      esperarError(await loginMal(EMAILS.cliente1, { 'X-Forwarded-For': '1.2.3.4, 203.0.113.10' }), 429, 'DEMASIADOS_INTENTOS');
    });

    it('sin X-Forwarded-For usa la IP del socket', async () => {
      await agotar();
      esperarError(await loginMal(), 429, 'DEMASIADOS_INTENTOS');
    });
  });
});

describe('POST /auth/register: límite más laxo (3 veces el del login)', () => {
  const registrar = (cuerpo, cabeceras) => post('/api/auth/register', cuerpo, cabeceras);
  const duplicado = { nombre: 'Cliente Uno', email: EMAILS.cliente1, password: 'Clave12345' };

  it('admite 3 × LOGIN_MAX_INTENTOS fallos (correo repetido) y luego responde 429', async () => {
    for (let i = 0; i < MAX * 3; i += 1) esperarError(await registrar(duplicado), 409, 'EMAIL_DUPLICADO');

    const res = await registrar(duplicado);
    esperarError(res, 429, 'DEMASIADOS_INTENTOS');
    expect(res.headers['retry-after']).toBe(String(VENTANA_MS / 1000));
    validarRespuesta('POST', '/auth/register', res);
  });

  it('los registros correctos no cuentan', async () => {
    for (let i = 0; i < MAX * 4; i += 1) {
      esperarExito(await registrar({ nombre: 'Nuevo Cliente', email: `nuevo${i}@vet.test`, password: 'Clave12345' }), 201);
    }
  });

  it('el contador es por correo: otro correo repetido tiene su propio cupo', async () => {
    for (let i = 0; i < MAX * 3; i += 1) await registrar(duplicado);
    esperarError(await registrar(duplicado), 429, 'DEMASIADOS_INTENTOS');
    esperarError(await registrar({ ...duplicado, email: EMAILS.cliente2 }), 409, 'EMAIL_DUPLICADO');
  });

  it('el registro y el login tienen contadores independientes', async () => {
    await agotar();
    esperarError(await loginMal(), 429, 'DEMASIADOS_INTENTOS');
    esperarError(await registrar(duplicado), 409, 'EMAIL_DUPLICADO');
  });
});

describe('PATCH /auth/password: límite por IP y usuario', () => {
  const cambiar = (usuario, cuerpo, cabeceras = {}) => {
    let pedido = request(app).patch('/api/auth/password').set('Authorization', bearer(usuario));
    for (const [k, v] of Object.entries(cabeceras)) pedido = pedido.set(k, v);
    return pedido.send(cuerpo);
  };
  const mal = { passwordActual: 'incorrecta1', passwordNueva: 'NuevaClave2026' };

  it('tras LOGIN_MAX_INTENTOS contraseñas actuales incorrectas responde 429, también con la actual correcta', async () => {
    for (let i = 0; i < MAX; i += 1) esperarError(await cambiar(esc.usuarios.cliente1, mal), 400, 'VALIDATION_ERROR');

    const bloqueada = await cambiar(esc.usuarios.cliente1, mal);
    esperarError(bloqueada, 429, 'DEMASIADOS_INTENTOS');
    expect(bloqueada.headers['retry-after']).toBe(String(VENTANA_MS / 1000));
    validarRespuesta('PATCH', '/auth/password', bloqueada);

    esperarError(await cambiar(esc.usuarios.cliente1, { passwordActual: PASSWORD, passwordNueva: 'NuevaClave2026' }), 429, 'DEMASIADOS_INTENTOS');
  });

  it('un cambio correcto no cuenta', async () => {
    let actual = PASSWORD;
    for (let i = 0; i < MAX * 2; i += 1) {
      const nueva = `Clave${i}Nueva99`;
      esperarExito(await cambiar(esc.usuarios.cliente1, { passwordActual: actual, passwordNueva: nueva }));
      actual = nueva;
    }
  });

  it('la clave incluye al usuario: otro usuario desde la misma IP no se ve afectado', async () => {
    for (let i = 0; i < MAX; i += 1) await cambiar(esc.usuarios.cliente1, mal);
    esperarError(await cambiar(esc.usuarios.cliente1, mal), 429, 'DEMASIADOS_INTENTOS');
    esperarError(await cambiar(esc.usuarios.cliente2, mal), 400, 'VALIDATION_ERROR');
  });

  it('sin token (401) no consume cupo ni llega al límite: el límite va después de authenticate', async () => {
    for (let i = 0; i < MAX * 2; i += 1) {
      const res = await request(app).patch('/api/auth/password').send(mal);
      esperarError(res, 401, 'TOKEN_INVALIDO');
    }
  });
});
