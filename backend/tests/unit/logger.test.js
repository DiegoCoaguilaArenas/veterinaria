'use strict';

// Logger (pino): redacción de datos sensibles, formato JSON / legible y niveles. Cada caso crea su propio logger con un
// destino en memoria (el logger de la aplicación está en `silent` durante las pruebas).

const {
  crearLogger,
  censurar,
  sanitizarUrl,
  limpiarLinea,
  formatearLineaDev,
  CENSURA,
} = require('../../src/config/logger');

const JWT = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';

/** Logger con destino en memoria: devuelve { logger, lineas, registros }. */
function conDestino(opciones = {}) {
  const lineas = [];
  const logger = crearLogger({ nivel: 'trace', entorno: 'production', destino: { write: (l) => lineas.push(l) }, ...opciones });
  return { logger, lineas, registros: () => lineas.map((l) => JSON.parse(l)) };
}

describe('censurar', () => {
  it.each([
    'password', 'passwordActual', 'passwordNueva', 'token', 'accessToken', 'authorization', 'Authorization',
    'cookie', 'set-cookie', 'jwt', 'JWT_SECRET', 'apiKey', 'api_key', 'DATABASE_URL', 'credenciales',
  ])('sustituye el valor de la clave sensible %s', (clave) => {
    expect(censurar({ [clave]: 'valor-secreto', otro: 'visible' })).toEqual({ [clave]: CENSURA, otro: 'visible' });
  });

  it('censura a cualquier profundidad, dentro de arreglos y sin importar el tipo del valor', () => {
    const entrada = { a: { b: [{ password: 'x' }, { c: { token: { dentro: 1 } } }] }, n: 5, nulo: null, ok: true };
    expect(censurar(entrada)).toEqual({ a: { b: [{ password: CENSURA }, { c: { token: CENSURA } }] }, n: 5, nulo: null, ok: true });
  });

  it('no modifica el objeto original', () => {
    const entrada = { password: 'x', anidado: { token: 'y' } };
    censurar(entrada);
    expect(entrada).toEqual({ password: 'x', anidado: { token: 'y' } });
  });

  it.each([
    ['una cabecera Bearer', `Authorization: Bearer ${JWT}`, `Authorization: Bearer ${CENSURA}`],
    ['un JWT suelto', `token recibido ${JWT} fin`, `token recibido ${CENSURA} fin`],
    ['credenciales dentro de una URL', 'postgresql://usuario:clave-secreta@db:5432/vet', `postgresql://${CENSURA}@db:5432/vet`],
    ['texto normal', 'Servicio no encontrado', 'Servicio no encontrado'],
  ])('limpia %s dentro de un texto', (_nombre, entrada, esperado) => {
    expect(censurar(entrada)).toBe(esperado);
  });

  it('corta los ciclos y las estructuras demasiado profundas, y conserva fechas y buffers', () => {
    const ciclo = { nombre: 'a' };
    ciclo.yo = ciclo;
    expect(censurar(ciclo)).toEqual({ nombre: 'a', yo: '[…]' });

    let profundo = { fin: true };
    for (let i = 0; i < 12; i += 1) profundo = { hijo: profundo };
    expect(JSON.stringify(censurar(profundo))).toContain('[…]');

    const fecha = new Date('2026-01-01T00:00:00Z');
    const buffer = Buffer.from('abc');
    expect(censurar({ fecha, buffer })).toEqual({ fecha, buffer });
  });

  it('deja intactos números, booleanos, null y undefined', () => {
    expect(censurar(5)).toBe(5);
    expect(censurar(false)).toBe(false);
    expect(censurar(null)).toBeNull();
    expect(censurar(undefined)).toBeUndefined();
  });
});

describe('sanitizarUrl', () => {
  it('sin query devuelve la ruta tal cual', () => {
    expect(sanitizarUrl('/api/servicios')).toBe('/api/servicios');
  });

  it('conserva los parámetros normales y censura los valores de los sensibles', () => {
    expect(sanitizarUrl('/api/x?lat=-12.1&token=abc123&password=hola&radioKm=5')).toBe(
      `/api/x?lat=-12.1&token=${CENSURA}&password=${CENSURA}&radioKm=5`
    );
  });

  it('detecta el nombre sensible aunque venga codificado y no se rompe con un nombre mal codificado', () => {
    expect(sanitizarUrl('/p?access%5Ftoken=zzz&%E0%A4%A=1&solo')).toBe(`/p?access%5Ftoken=${CENSURA}&%E0%A4%A=1&solo`);
  });

  it('limpia un JWT que aparezca en el valor de un parámetro normal', () => {
    expect(sanitizarUrl(`/p?q=${JWT}`)).toBe(`/p?q=${CENSURA}`);
  });

  it('un valor que no es texto se devuelve sin tocar', () => {
    expect(sanitizarUrl(undefined)).toBeUndefined();
  });
});

describe('limpiarLinea', () => {
  it('censura una línea JSON ya serializada', () => {
    const linea = JSON.stringify({ msg: 'x', password: 'p', err: { message: `Bearer ${JWT}` } });
    expect(JSON.parse(limpiarLinea(linea))).toEqual({ msg: 'x', password: CENSURA, err: { message: `Bearer ${CENSURA}` } });
  });

  it('si la línea no es JSON, limpia solo los textos sensibles', () => {
    expect(limpiarLinea(`algo Bearer ${JWT}\n`)).toBe(`algo Bearer ${CENSURA}`);
  });
});

describe('crearLogger: salida JSON', () => {
  it('escribe una línea JSON por evento con nivel, mensaje, hora y servicio', () => {
    const { logger, lineas, registros } = conDestino();
    logger.info({ extra: 1 }, 'hola');

    expect(lineas).toHaveLength(1);
    expect(lineas[0].endsWith('\n')).toBe(true);
    expect(registros()[0]).toMatchObject({ level: 30, msg: 'hola', extra: 1, servicio: 'vetsaas-api' });
    expect(typeof registros()[0].time).toBe('number');
  });

  it.each([
    ['password', { password: 'Demo1234' }],
    ['passwordActual / passwordNueva', { passwordActual: 'Demo1234', passwordNueva: 'Otra1234' }],
    ['token', { token: JWT }],
    ['cuerpo de login anidado', { body: { email: 'a@b.c', password: 'Demo1234' } }],
    ['cabecera authorization', { headers: { authorization: `Bearer ${JWT}`, 'user-agent': 'x' } }],
    ['cabecera cookie', { headers: { cookie: 'sid=Demo1234' } }],
    ['set-cookie en la respuesta (el serializador de res ya descarta las cabeceras)', { res: { statusCode: 200, headers: { 'set-cookie': ['sid=Demo1234'] } } }],
  ])('nunca escribe %s', (_nombre, datos) => {
    const { logger, lineas } = conDestino();
    logger.info(datos, 'evento');
    const salida = lineas.join('');
    expect(salida).not.toContain('Demo1234');
    expect(salida).not.toContain('Otra1234');
    expect(salida).not.toContain(JWT);
    expect(salida).toContain(datos.res ? '"statusCode":200' : CENSURA);
  });

  it('no escribe un JWT ni un Bearer que aparezca dentro del mensaje o de un error (ni en su stack)', () => {
    const { logger, lineas, registros } = conDestino();
    const error = new Error(`falló con Bearer ${JWT}`);
    logger.error({ err: error }, `mensaje con ${JWT}`);

    expect(lineas.join('')).not.toContain(JWT);
    const [registro] = registros();
    expect(registro.err.type).toBe('Error');
    expect(registro.err.message).toContain(`Bearer ${CENSURA}`);
    expect(registro.err.stack).toContain('logger.test.js'); // el stack se conserva (sin el secreto)
    expect(registro.msg).toBe(`mensaje con ${CENSURA}`);
  });

  it('serializa la petición sin cabeceras ni cuerpo: solo id, método, ruta sin secretos e IP', () => {
    const { logger, registros } = conDestino();
    const req = {
      id: 'abc',
      method: 'POST',
      originalUrl: '/api/auth/login?token=zzz&x=1',
      url: '/auth/login',
      ip: '10.0.0.7',
      headers: { authorization: `Bearer ${JWT}`, cookie: 'sid=1' },
      body: { password: 'Demo1234' },
    };
    logger.info({ req }, 'peticion');

    expect(registros()[0].req).toEqual({ id: 'abc', method: 'POST', url: `/api/auth/login?token=${CENSURA}&x=1`, ip: '10.0.0.7' });
  });

  it('la petición envuelta por pino-http (con .raw) y sin originalUrl usa url', () => {
    const { logger, registros } = conDestino();
    logger.info({ req: { raw: { id: 7, method: 'GET', url: '/api/health', ip: '::1' } } }, 'x');
    expect(registros()[0].req).toEqual({ id: 7, method: 'GET', url: '/api/health', ip: '::1' });
  });

  it('serializa la respuesta solo con su estado', () => {
    const { logger, registros } = conDestino();
    logger.info({ res: { statusCode: 404, headers: { 'set-cookie': 'a=1' } } }, 'x');
    expect(registros()[0].res).toEqual({ statusCode: 404 });
  });

  it('respeta el nivel: por debajo no escribe nada y "silent" lo apaga todo', () => {
    const aviso = conDestino({ nivel: 'warn' });
    aviso.logger.info('no sale');
    aviso.logger.warn('sale');
    expect(aviso.registros().map((r) => r.msg)).toEqual(['sale']);

    const mudo = conDestino({ nivel: 'silent' });
    mudo.logger.fatal('nada');
    expect(mudo.lineas).toEqual([]);
  });
});

describe('crearLogger: formato legible (development)', () => {
  it('escribe "HH:MM:SS NIVEL mensaje {detalles}" sin JSON crudo ni el nombre del servicio', () => {
    const { logger, lineas } = conDestino({ entorno: 'development' });
    logger.info({ ruta: '/x' }, 'hola mundo');

    expect(lineas).toHaveLength(1);
    expect(lineas[0]).toMatch(/^\d\d:\d\d:\d\d INFO {2}hola mundo \{"ruta":"\/x"\}\n$/);
    expect(lineas[0]).not.toContain('vetsaas-api');
  });

  it('muestra el stack del error en las líneas siguientes y sigue censurando', () => {
    const { logger, lineas } = conDestino({ entorno: 'development' });
    logger.error({ err: new Error(`boom Bearer ${JWT}`), password: 'Demo1234' }, 'fallo');

    const salida = lineas.join('');
    expect(salida).toMatch(/ERROR fallo/);
    expect(salida).toContain('Error: boom');
    expect(salida).toContain('logger.test.js');
    expect(salida).not.toContain(JWT);
    expect(salida).not.toContain('Demo1234');
  });
});

describe('formatearLineaDev', () => {
  it('un mensaje sin detalles ni error es solo hora, nivel y texto', () => {
    const linea = JSON.stringify({ level: 40, time: Date.now(), msg: 'aviso', servicio: 'x' });
    expect(formatearLineaDev(linea)).toMatch(/^\d\d:\d\d:\d\d WARN {2}aviso$/);
  });

  it.each([
    [10, 'TRACE'],
    [20, 'DEBUG'],
    [30, 'INFO '],
    [40, 'WARN '],
    [50, 'ERROR'],
    [60, 'FATAL'],
    [99, '99'],
  ])('nivel %i -> %s', (nivel, nombre) => {
    expect(formatearLineaDev(JSON.stringify({ level: nivel, time: 0, msg: 'm' }))).toContain(` ${nombre} m`);
  });

  it('sin mensaje no deja espacios sobrantes', () => {
    expect(formatearLineaDev(JSON.stringify({ level: 30, time: 0 }))).toMatch(/INFO$/);
  });

  it('un error sin stack muestra su mensaje, y sin mensaje ni stack lo vuelca como JSON', () => {
    expect(formatearLineaDev(JSON.stringify({ level: 50, time: 0, msg: 'm', err: { message: 'solo mensaje' } }))).toContain('\nsolo mensaje');
    expect(formatearLineaDev(JSON.stringify({ level: 50, time: 0, msg: 'm', err: { codigo: 1 } }))).toContain('\n{"codigo":1}');
  });

  it('una línea que no es JSON se devuelve tal cual (sin salto final)', () => {
    expect(formatearLineaDev('texto suelto\n')).toBe('texto suelto');
  });
});

describe('logger de la aplicación', () => {
  it('usa el nivel de las pruebas (silent)', () => {
    const { logger } = require('../../src/config/logger');
    expect(logger.level).toBe('silent');
  });

  it('por defecto escribe en process.stdout (se resuelve en cada escritura)', () => {
    const escribir = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const logger = crearLogger({ nivel: 'info', entorno: 'production' });
    logger.info('hola');
    expect(escribir).toHaveBeenCalledTimes(1);
    expect(JSON.parse(escribir.mock.calls[0][0])).toMatchObject({ msg: 'hola' });
  });
});
