'use strict';

// Middleware del límite de intentos fallidos (middlewares/limiteIntentos.js), sobre una app mínima de Express con el
// errorHandler real y un reloj manual. La integración con /auth/* y con la IP real está en tests/integration/auth.limite.test.js.

const express = require('express');
const request = require('supertest');
const { crearLimiteIntentos, correoNormalizado } = require('../../src/middlewares/limiteIntentos');
const errorHandler = require('../../src/middlewares/errorHandler');

const VENTANA = 60_000;

function crearReloj(inicio = 1_000_000) {
  let t = inicio;
  const ahora = () => t;
  ahora.avanzar = (ms) => {
    t += ms;
  };
  return ahora;
}

/**
 * App con POST /x protegido por el límite. El cuerpo decide el resultado: { ok: true } -> 200, si no 401.
 * La clave es IP + correo, como en el login.
 */
function crearApp({ max = 3, ahora = crearReloj(), claveDe } = {}) {
  const limite = crearLimiteIntentos({
    max,
    ventanaMs: VENTANA,
    ahora,
    claveDe: claveDe || ((req) => `${req.ip}|${correoNormalizado(req.body)}`),
  });
  const app = express();
  app.use(express.json());
  app.post('/x', limite, (req, res) => res.status(req.body.ok ? 200 : 401).json({ pasoPorElControlador: true }));
  app.use(errorHandler);
  return { app, limite, ahora };
}

const intento = (app, cuerpo) => request(app).post('/x').send(cuerpo);
const fallo = (app, email = 'a@b.c') => intento(app, { email, ok: false });
const acierto = (app, email = 'a@b.c') => intento(app, { email, ok: true });

describe('correoNormalizado', () => {
  it.each([
    [{ email: '  Ana@Correo.COM ' }, 'ana@correo.com'],
    [{ email: 'x'.repeat(400) }, 'x'.repeat(254)],
    [{ email: 123 }, ''],
    [{ email: null }, ''],
    [{}, ''],
    [undefined, ''],
    [null, ''],
    ['texto', ''],
  ])('%j -> %j', (cuerpo, esperado) => {
    expect(correoNormalizado(cuerpo)).toBe(esperado);
  });
});

describe('crearLimiteIntentos: solo cuentan los intentos fallidos', () => {
  it('con max intentos fallidos el siguiente recibe 429 sin llegar al controlador', async () => {
    const { app } = crearApp({ max: 3 });
    for (let i = 0; i < 3; i += 1) expect((await fallo(app)).status).toBe(401);

    const res = await fallo(app);
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('DEMASIADOS_INTENTOS');
    expect(res.body.pasoPorElControlador).toBeUndefined();
  });

  it('los intentos CORRECTOS no cuentan: se pueden hacer muchos más que el máximo', async () => {
    const { app } = crearApp({ max: 2 });
    for (let i = 0; i < 10; i += 1) expect((await acierto(app)).status).toBe(200);
    // y el cupo sigue intacto para los fallos
    expect((await fallo(app)).status).toBe(401);
    expect((await fallo(app)).status).toBe(401);
    expect((await fallo(app)).status).toBe(429);
  });

  it('un acierto en medio no reinicia los fallos anteriores (solo devuelve su propio intento)', async () => {
    const { app } = crearApp({ max: 3 });
    await fallo(app);
    await fallo(app);
    expect((await acierto(app)).status).toBe(200);
    expect((await fallo(app)).status).toBe(401); // tercer fallo
    expect((await fallo(app)).status).toBe(429);
  });

  it('también cuentan los rechazos de validación (4xx de cualquier tipo)', async () => {
    const limite = crearLimiteIntentos({ max: 1, ventanaMs: VENTANA, claveDe: (req) => req.ip });
    const app = express();
    app.post('/x', limite, (_req, res) => res.status(400).json({}));
    app.use(errorHandler);

    expect((await request(app).post('/x')).status).toBe(400);
    expect((await request(app).post('/x')).status).toBe(429);
  });

  it('los 5xx también cuentan como intento fallido (no se devuelven)', async () => {
    const limite = crearLimiteIntentos({ max: 1, ventanaMs: VENTANA, claveDe: (req) => req.ip });
    const app = express();
    app.post('/x', limite, (_req, res) => res.status(500).json({}));
    app.use(errorHandler);

    await request(app).post('/x');
    expect((await request(app).post('/x')).status).toBe(429);
  });

  it('peticiones en PARALELO: el cupo se reserva al entrar, no al terminar (no se esquiva mientras bcrypt tarda)', async () => {
    const limite = crearLimiteIntentos({ max: 2, ventanaMs: VENTANA, claveDe: (req) => req.ip });
    let ejecutados = 0;
    const app = express();
    app.post('/x', limite, async (_req, res) => {
      ejecutados += 1;
      await new Promise((r) => setTimeout(r, 30)); // simula bcrypt
      res.status(401).json({});
    });
    app.use(errorHandler);

    const respuestas = await Promise.all(Array.from({ length: 6 }, () => request(app).post('/x')));
    const estados = respuestas.map((r) => r.status).sort();
    expect(estados).toEqual([401, 401, 429, 429, 429, 429]);
    expect(ejecutados).toBe(2);
  });
});

describe('crearLimiteIntentos: claves', () => {
  it('cada correo tiene su propio contador (bloquear a uno no bloquea a otro desde la misma IP)', async () => {
    const { app } = crearApp({ max: 2 });
    await fallo(app, 'victima@x.com');
    await fallo(app, 'victima@x.com');
    expect((await fallo(app, 'victima@x.com')).status).toBe(429);

    expect((await fallo(app, 'otra@x.com')).status).toBe(401);
    expect((await acierto(app, 'otra@x.com')).status).toBe(200);
  });

  it('la clave usa el correo normalizado: mayúsculas y espacios no esquivan el límite', async () => {
    const { app } = crearApp({ max: 2 });
    await fallo(app, 'ana@x.com');
    await fallo(app, '  ANA@x.com ');
    expect((await fallo(app, 'Ana@X.com')).status).toBe(429);
  });

  it('la misma clave con otra IP no comparte contador (la clave incluye la IP)', async () => {
    let ip = '1.1.1.1';
    const { app } = crearApp({ max: 1, claveDe: (req) => `${ip}|${correoNormalizado(req.body)}` });
    await fallo(app);
    expect((await fallo(app)).status).toBe(429);
    ip = '2.2.2.2';
    expect((await fallo(app)).status).toBe(401);
  });
});

describe('crearLimiteIntentos: respuesta 429', () => {
  it('trae el sobre de error del proyecto, el mensaje genérico y details.reintentarEnSeg', async () => {
    const { app } = crearApp({ max: 1 });
    await fallo(app);
    const res = await fallo(app);

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      success: false,
      message: 'Demasiados intentos fallidos; espera unos minutos antes de volver a intentarlo',
      error: { code: 'DEMASIADOS_INTENTOS', details: { reintentarEnSeg: 60 } },
    });
  });

  it('incluye la cabecera Retry-After con los segundos que faltan (redondeados hacia arriba, mínimo 1)', async () => {
    const ahora = crearReloj();
    const { app } = crearApp({ max: 1, ahora });
    await fallo(app);

    ahora.avanzar(VENTANA - 1500); // faltan 1,5 s
    let res = await fallo(app);
    expect(res.headers['retry-after']).toBe('2');
    expect(res.body.error.details.reintentarEnSeg).toBe(2);

    ahora.avanzar(1400); // faltan 100 ms -> 1 s (nunca 0)
    res = await fallo(app);
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBe('1');
  });

  it('la respuesta es idéntica exista o no el correo y sea o no correcta la contraseña (no revela nada)', async () => {
    const { app } = crearApp({ max: 1 });
    await fallo(app, 'existe@x.com');
    await fallo(app, 'noexiste@x.com');

    const a = await acierto(app, 'existe@x.com'); // contraseña "correcta" con el cupo agotado
    const b = await fallo(app, 'noexiste@x.com');
    expect(a.status).toBe(429);
    expect(b.status).toBe(429);
    expect(a.body).toEqual(b.body);
    expect(a.headers['retry-after']).toBe(b.headers['retry-after']);
  });

  it('los intentos rechazados con 429 no alargan la ventana', async () => {
    const ahora = crearReloj();
    const { app } = crearApp({ max: 1, ahora });
    await fallo(app);

    ahora.avanzar(VENTANA - 10_000);
    await fallo(app); // 429
    await fallo(app); // 429
    ahora.avanzar(10_001);
    expect((await fallo(app)).status).toBe(401); // la ventana original venció: vuelve a haber cupo
  });
});

describe('crearLimiteIntentos: ventana', () => {
  it('al vencer la ventana vuelve a haber cupo completo', async () => {
    const ahora = crearReloj();
    const { app } = crearApp({ max: 2, ahora });
    await fallo(app);
    await fallo(app);
    expect((await fallo(app)).status).toBe(429);

    ahora.avanzar(VENTANA + 1);
    expect((await fallo(app)).status).toBe(401);
    expect((await fallo(app)).status).toBe(401);
    expect((await fallo(app)).status).toBe(429);
  });

  it('antes de que venza sigue bloqueado', async () => {
    const ahora = crearReloj();
    const { app } = crearApp({ max: 1, ahora });
    await fallo(app);
    ahora.avanzar(VENTANA - 1);
    expect((await fallo(app)).status).toBe(429);
  });

  it('reiniciar() borra todos los contadores', async () => {
    const { app, limite } = crearApp({ max: 1 });
    await fallo(app);
    expect((await fallo(app)).status).toBe(429);
    limite.reiniciar();
    expect((await fallo(app)).status).toBe(401);
  });

  it('si el cliente corta antes de la respuesta, el intento sigue contado', async () => {
    const limite = crearLimiteIntentos({ max: 1, ventanaMs: VENTANA, claveDe: () => 'k' });
    const res = { once: jest.fn(), set: jest.fn() };
    const siguiente = jest.fn();

    limite({}, res, siguiente);
    expect(siguiente).toHaveBeenCalledWith(); // pasó al controlador
    // No se dispara 'finish': el segundo intento encuentra el cupo agotado
    limite({}, res, siguiente);
    expect(siguiente.mock.calls[1][0]).toMatchObject({ status: 429, code: 'DEMASIADOS_INTENTOS' });
  });
});
