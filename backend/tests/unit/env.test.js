'use strict';

// Configuración de entorno (src/config/env.js): validación con Zod, valores por defecto y salida
// con process.exit(1) cuando la configuración es inválida.
//
// Cada caso carga el módulo en un registro aislado (jest.isolateModules) con un process.env a
// medida y con dotenv simulado, para que un .env local no contamine las pruebas.

const VARIABLES_BASE = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/vet',
  JWT_SECRET: 'un-secreto-de-al-menos-16-caracteres',
  JWT_EXPIRES_IN: '2h',
  CORS_ORIGIN: 'http://localhost:5173',
  PORT: '4000',
  TELEMED_BASE_URL: 'https://meet.example.org',
};

/** Carga env.js con exactamente estas variables (las que valen undefined se omiten). */
function cargarEnv(variables) {
  const respaldo = { ...process.env };
  for (const k of Object.keys(process.env)) delete process.env[k];
  for (const [k, v] of Object.entries(variables)) if (v !== undefined) process.env[k] = v;

  try {
    let env;
    jest.isolateModules(() => {
      jest.doMock('dotenv', () => ({ config: jest.fn() }));
      env = require('../../src/config/env');
    });
    return env;
  } finally {
    jest.dontMock('dotenv');
    for (const k of Object.keys(process.env)) delete process.env[k];
    Object.assign(process.env, respaldo);
  }
}

describe('configuración válida', () => {
  it('convierte los tipos (PORT a número) y conserva el resto', () => {
    const env = cargarEnv(VARIABLES_BASE);

    expect(env).toMatchObject({
      NODE_ENV: 'test',
      DATABASE_URL: VARIABLES_BASE.DATABASE_URL,
      JWT_SECRET: VARIABLES_BASE.JWT_SECRET,
      JWT_EXPIRES_IN: '2h',
      PORT: 4000,
      TELEMED_BASE_URL: 'https://meet.example.org',
    });
    expect(typeof env.PORT).toBe('number');
  });

  it('el objeto exportado está congelado', () => {
    const env = cargarEnv(VARIABLES_BASE);
    expect(Object.isFrozen(env)).toBe(true);
  });

  it('CORS_ORIGIN admite varios orígenes separados por coma (con espacios y vacíos)', () => {
    const env = cargarEnv({ ...VARIABLES_BASE, CORS_ORIGIN: ' http://a.com , http://b.com,,  ' });
    expect(env.CORS_ORIGINS).toEqual(['http://a.com', 'http://b.com']);
  });

  it('un único origen produce un arreglo de uno', () => {
    expect(cargarEnv(VARIABLES_BASE).CORS_ORIGINS).toEqual(['http://localhost:5173']);
  });

  it('aplica los valores por defecto de las variables opcionales', () => {
    const env = cargarEnv({ DATABASE_URL: VARIABLES_BASE.DATABASE_URL, JWT_SECRET: VARIABLES_BASE.JWT_SECRET });

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      JWT_EXPIRES_IN: '8h',
      CORS_ORIGIN: 'http://localhost:5173',
      PORT: 3000,
      TELEMED_BASE_URL: 'https://meet.jit.si',
    });
    expect(env.CORS_ORIGINS).toEqual(['http://localhost:5173']);
  });

  it.each(['development', 'production', 'test'])('NODE_ENV=%s es válido', (nodeEnv) => {
    expect(cargarEnv({ ...VARIABLES_BASE, NODE_ENV: nodeEnv }).NODE_ENV).toBe(nodeEnv);
  });

  it('el entorno de pruebas (tests/setup/env.js) usa una BD falsa en el puerto 1 y un secreto propio', () => {
    expect(process.env.NODE_ENV).toBe('test');
    expect(process.env.DATABASE_URL).toContain('127.0.0.1:1');
    expect(process.env.JWT_SECRET).toBe('jest-secreto-de-pruebas-0123456789');
    expect(process.env.CORS_ORIGIN).toBe('http://localhost:5173');
  });
});

describe('documentación OpenAPI (DOCS_ENABLED, DOCS_SERVER_URL)', () => {
  it.each(['test', 'development'])('DOCS_ENABLED por defecto es true con NODE_ENV=%s', (nodeEnv) => {
    const env = cargarEnv({ ...VARIABLES_BASE, NODE_ENV: nodeEnv });
    expect(env.DOCS_ENABLED).toBe(true);
  });

  it('DOCS_ENABLED por defecto es true cuando tampoco se define NODE_ENV (development)', () => {
    const env = cargarEnv({ DATABASE_URL: VARIABLES_BASE.DATABASE_URL, JWT_SECRET: VARIABLES_BASE.JWT_SECRET });
    expect(env.NODE_ENV).toBe('development');
    expect(env.DOCS_ENABLED).toBe(true);
  });

  it('DOCS_ENABLED por defecto es false con NODE_ENV=production', () => {
    expect(cargarEnv({ ...VARIABLES_BASE, NODE_ENV: 'production' }).DOCS_ENABLED).toBe(false);
  });

  it.each(['test', 'development', 'production'])('DOCS_ENABLED="false" explícito desactiva la documentación (NODE_ENV=%s)', (nodeEnv) => {
    expect(cargarEnv({ ...VARIABLES_BASE, NODE_ENV: nodeEnv, DOCS_ENABLED: 'false' }).DOCS_ENABLED).toBe(false);
  });

  it.each(['test', 'development', 'production'])('DOCS_ENABLED="true" explícito la activa (NODE_ENV=%s)', (nodeEnv) => {
    expect(cargarEnv({ ...VARIABLES_BASE, NODE_ENV: nodeEnv, DOCS_ENABLED: 'true' }).DOCS_ENABLED).toBe(true);
  });

  it('DOCS_ENABLED se exporta como booleano (no como texto)', () => {
    expect(typeof cargarEnv({ ...VARIABLES_BASE, DOCS_ENABLED: 'false' }).DOCS_ENABLED).toBe('boolean');
    expect(typeof cargarEnv(VARIABLES_BASE).DOCS_ENABLED).toBe('boolean');
  });

  it('DOCS_SERVER_URL por defecto es "/api"', () => {
    expect(cargarEnv(VARIABLES_BASE).DOCS_SERVER_URL).toBe('/api');
  });

  it.each(['/x', '/api/v1', 'http://x.test/api', 'https://api.ejemplo.com'])('DOCS_SERVER_URL=%s es válida y se conserva', (url) => {
    expect(cargarEnv({ ...VARIABLES_BASE, DOCS_SERVER_URL: url }).DOCS_SERVER_URL).toBe(url);
  });

  it('el entorno de pruebas (tests/setup/env.js) activa la documentación con servidor /api', () => {
    expect(process.env.DOCS_ENABLED).toBe('true');
    expect(process.env.DOCS_SERVER_URL).toBe('/api');
  });
});

describe('chatbot (CHAT_MAX_MENSAJES, CHAT_VENTANA_MS, CHAT_MAX_SOCKETS_POR_USUARIO, CHAT_ZONA_HORARIA)', () => {
  it('aplica los valores por defecto cuando no se definen', () => {
    const env = cargarEnv(VARIABLES_BASE);
    expect(env).toMatchObject({
      CHAT_MAX_MENSAJES: 20,
      CHAT_VENTANA_MS: 60000,
      CHAT_MAX_SOCKETS_POR_USUARIO: 5,
      CHAT_ZONA_HORARIA: 'America/Lima',
    });
  });

  it('convierte los textos a número y conserva la zona horaria', () => {
    const env = cargarEnv({
      ...VARIABLES_BASE,
      CHAT_MAX_MENSAJES: '30',
      CHAT_VENTANA_MS: '120000',
      CHAT_MAX_SOCKETS_POR_USUARIO: '8',
      CHAT_ZONA_HORARIA: 'America/Bogota',
    });
    expect(env).toMatchObject({
      CHAT_MAX_MENSAJES: 30,
      CHAT_VENTANA_MS: 120000,
      CHAT_MAX_SOCKETS_POR_USUARIO: 8,
      CHAT_ZONA_HORARIA: 'America/Bogota',
    });
    expect(typeof env.CHAT_MAX_MENSAJES).toBe('number');
  });

  it.each([
    ['CHAT_MAX_MENSAJES', '1'],
    ['CHAT_MAX_MENSAJES', '1000'],
    ['CHAT_VENTANA_MS', '1000'],
    ['CHAT_MAX_SOCKETS_POR_USUARIO', '1'],
    ['CHAT_MAX_SOCKETS_POR_USUARIO', '50'],
    ['CHAT_ZONA_HORARIA', 'UTC'],
  ])('%s=%s está dentro de los límites', (variable, valor) => {
    const env = cargarEnv({ ...VARIABLES_BASE, [variable]: valor });
    expect(String(env[variable])).toBe(valor);
  });

  it('el entorno de pruebas (tests/setup/env.js) fija los valores por defecto del chatbot', () => {
    expect(process.env.CHAT_MAX_MENSAJES).toBe('20');
    expect(process.env.CHAT_VENTANA_MS).toBe('60000');
    expect(process.env.CHAT_MAX_SOCKETS_POR_USUARIO).toBe('5');
    expect(process.env.CHAT_ZONA_HORARIA).toBe('America/Lima');
  });
});

describe('configuración inválida: informa y termina con process.exit(1)', () => {
  let salir;
  let consola;
  beforeEach(() => {
    salir = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit simulado');
    });
    consola = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  it.each([
    ['falta DATABASE_URL', { DATABASE_URL: undefined }, 'DATABASE_URL'],
    ['DATABASE_URL vacía', { DATABASE_URL: '' }, 'DATABASE_URL'],
    ['falta JWT_SECRET', { JWT_SECRET: undefined }, 'JWT_SECRET'],
    ['JWT_SECRET demasiado corto (15 caracteres)', { JWT_SECRET: 'a'.repeat(15) }, 'JWT_SECRET'],
    ['PORT fuera de rango', { PORT: '70000' }, 'PORT'],
    ['PORT no numérico', { PORT: 'abc' }, 'PORT'],
    ['PORT decimal', { PORT: '30.5' }, 'PORT'],
    ['TELEMED_BASE_URL que no es una URL', { TELEMED_BASE_URL: 'no-es-url' }, 'TELEMED_BASE_URL'],
    ['NODE_ENV desconocido', { NODE_ENV: 'staging' }, 'NODE_ENV'],
    ['CORS_ORIGIN vacío', { CORS_ORIGIN: '' }, 'CORS_ORIGIN'],
    ['DOCS_ENABLED inválido ("si")', { DOCS_ENABLED: 'si' }, 'DOCS_ENABLED'],
    ['DOCS_ENABLED con mayúsculas ("TRUE")', { DOCS_ENABLED: 'TRUE' }, 'DOCS_ENABLED'],
    ['DOCS_ENABLED vacío', { DOCS_ENABLED: '' }, 'DOCS_ENABLED'],
    ['DOCS_SERVER_URL vacía', { DOCS_SERVER_URL: '' }, 'DOCS_SERVER_URL'],
    ['DOCS_SERVER_URL relativa sin barra inicial ("api")', { DOCS_SERVER_URL: 'api' }, 'DOCS_SERVER_URL'],
    ['DOCS_SERVER_URL con protocolo no http(s)', { DOCS_SERVER_URL: 'ftp://x.test/api' }, 'DOCS_SERVER_URL'],
    ['CHAT_MAX_MENSAJES en 0', { CHAT_MAX_MENSAJES: '0' }, 'CHAT_MAX_MENSAJES'],
    ['CHAT_MAX_MENSAJES por encima de 1000', { CHAT_MAX_MENSAJES: '1001' }, 'CHAT_MAX_MENSAJES'],
    ['CHAT_MAX_MENSAJES decimal', { CHAT_MAX_MENSAJES: '2.5' }, 'CHAT_MAX_MENSAJES'],
    ['CHAT_MAX_MENSAJES no numérico', { CHAT_MAX_MENSAJES: 'muchos' }, 'CHAT_MAX_MENSAJES'],
    ['CHAT_VENTANA_MS por debajo de 1000', { CHAT_VENTANA_MS: '999' }, 'CHAT_VENTANA_MS'],
    ['CHAT_VENTANA_MS decimal', { CHAT_VENTANA_MS: '1500.5' }, 'CHAT_VENTANA_MS'],
    ['CHAT_VENTANA_MS no numérico', { CHAT_VENTANA_MS: 'un-minuto' }, 'CHAT_VENTANA_MS'],
    ['CHAT_MAX_SOCKETS_POR_USUARIO en 0', { CHAT_MAX_SOCKETS_POR_USUARIO: '0' }, 'CHAT_MAX_SOCKETS_POR_USUARIO'],
    ['CHAT_MAX_SOCKETS_POR_USUARIO por encima de 50', { CHAT_MAX_SOCKETS_POR_USUARIO: '51' }, 'CHAT_MAX_SOCKETS_POR_USUARIO'],
    ['CHAT_ZONA_HORARIA vacía', { CHAT_ZONA_HORARIA: '' }, 'CHAT_ZONA_HORARIA'],
    ['CHAT_ZONA_HORARIA que no es una zona IANA', { CHAT_ZONA_HORARIA: 'Mars/Olympus' }, 'CHAT_ZONA_HORARIA'],
  ])('%s', (_nombre, cambios, variable) => {
    expect(() => cargarEnv({ ...VARIABLES_BASE, ...cambios })).toThrow('process.exit simulado');

    expect(salir).toHaveBeenCalledWith(1);
    const mensajes = consola.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(mensajes).toContain('Configuración de entorno inválida');
    expect(mensajes).toContain(variable);
    expect(mensajes).toContain('.env.example');
  });

  it('informa de TODOS los problemas a la vez, no solo del primero', () => {
    expect(() => cargarEnv({ ...VARIABLES_BASE, DATABASE_URL: undefined, JWT_SECRET: 'corto', PORT: '0' })).toThrow();
    const mensajes = consola.mock.calls.map((c) => c.join(' ')).join('\n');
    expect(mensajes).toContain('DATABASE_URL');
    expect(mensajes).toContain('JWT_SECRET');
    expect(mensajes).toContain('PORT');
  });
});

describe('almacenamiento de archivos (STORAGE_DRIVER, UPLOADS_DIR)', () => {
  const path = require('path');
  const base = { DATABASE_URL: VARIABLES_BASE.DATABASE_URL, JWT_SECRET: VARIABLES_BASE.JWT_SECRET };

  it('por defecto el driver es "local" y la carpeta es backend/uploads (absoluta)', () => {
    const env = cargarEnv(base);

    expect(env.STORAGE_DRIVER).toBe('local');
    expect(path.isAbsolute(env.UPLOADS_DIR)).toBe(true);
    expect(env.UPLOADS_DIR).toBe(path.resolve(__dirname, '../../uploads'));
  });

  it.each(['local', 'bd', 'memoria'])('STORAGE_DRIVER=%s es válido', (driver) => {
    expect(cargarEnv({ ...base, STORAGE_DRIVER: driver }).STORAGE_DRIVER).toBe(driver);
  });

  it('UPLOADS_DIR relativa se resuelve a una ruta absoluta', () => {
    const env = cargarEnv({ ...base, UPLOADS_DIR: 'subidas' });

    expect(path.isAbsolute(env.UPLOADS_DIR)).toBe(true);
    expect(env.UPLOADS_DIR).toBe(path.resolve('subidas'));
  });

  it('UPLOADS_DIR absoluta se conserva', () => {
    const absoluta = path.resolve(path.sep, 'var', 'vetsaas-uploads');

    expect(cargarEnv({ ...base, UPLOADS_DIR: absoluta }).UPLOADS_DIR).toBe(absoluta);
  });

  it.each([['s3'], ['LOCAL'], ['disco'], ['']])('STORAGE_DRIVER=%p inválido: avisa y sale con código 1', (driver) => {
    const salida = jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    const consola = jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => cargarEnv({ ...base, STORAGE_DRIVER: driver })).toThrow('process.exit');

    expect(salida).toHaveBeenCalledWith(1);
    expect(consola.mock.calls.flat().join(' ')).toContain('STORAGE_DRIVER');
  });

  it('UPLOADS_DIR vacía es inválida', () => {
    jest.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => cargarEnv({ ...base, UPLOADS_DIR: '' })).toThrow('process.exit');
  });

  it('las pruebas usan el driver "memoria" (tests/setup/env.js): nunca tocan disco ni BD', () => {
    expect(process.env.STORAGE_DRIVER).toBe('memoria');
  });
});

describe('límite de intentos (LOGIN_MAX_INTENTOS, LOGIN_VENTANA_MS), proxy (TRUST_PROXY) y registros (LOG_LEVEL)', () => {
  it('valores por defecto: 5 intentos por 15 minutos, sin proxy de confianza y nivel info', () => {
    const env = cargarEnv({ DATABASE_URL: VARIABLES_BASE.DATABASE_URL, JWT_SECRET: VARIABLES_BASE.JWT_SECRET });
    expect(env).toMatchObject({ LOGIN_MAX_INTENTOS: 5, LOGIN_VENTANA_MS: 900000, TRUST_PROXY: false, LOG_LEVEL: 'info' });
  });

  it('convierte los textos a número', () => {
    const env = cargarEnv({ ...VARIABLES_BASE, LOGIN_MAX_INTENTOS: '10', LOGIN_VENTANA_MS: '60000' });
    expect(env.LOGIN_MAX_INTENTOS).toBe(10);
    expect(env.LOGIN_VENTANA_MS).toBe(60000);
  });

  it.each([
    ['LOGIN_MAX_INTENTOS', '1'],
    ['LOGIN_MAX_INTENTOS', '100000'],
    ['LOGIN_VENTANA_MS', '1000'],
  ])('%s=%s está dentro de los límites', (variable, valor) => {
    expect(String(cargarEnv({ ...VARIABLES_BASE, [variable]: valor })[variable])).toBe(valor);
  });

  it.each([
    ['false', false],
    ['true', true],
    ['0', 0],
    ['1', 1],
    ['2', 2],
    ['32', 32],
    [' 1 ', 1],
    ['loopback', ['loopback']],
    ['loopback, uniquelocal', ['loopback', 'uniquelocal']],
    ['10.0.0.0/8', ['10.0.0.0/8']],
    ['172.18.0.2', ['172.18.0.2']],
    ['::1', ['::1']],
    ['fd00::/8, 192.168.0.0/16, linklocal', ['fd00::/8', '192.168.0.0/16', 'linklocal']],
  ])('TRUST_PROXY=%j se interpreta como %j', (valor, esperado) => {
    expect(cargarEnv({ ...VARIABLES_BASE, TRUST_PROXY: valor }).TRUST_PROXY).toEqual(esperado);
  });

  it('el valor interpretado de TRUST_PROXY lo acepta Express (app.set no lanza)', () => {
    const express = require('express');
    for (const valor of ['false', 'true', '1', 'loopback, 10.0.0.0/8', '::1']) {
      const app = express();
      expect(() => app.set('trust proxy', cargarEnv({ ...VARIABLES_BASE, TRUST_PROXY: valor }).TRUST_PROXY)).not.toThrow();
      expect(typeof app.get('trust proxy fn')).toBe('function');
    }
  });

  it.each(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])('LOG_LEVEL=%s es válido', (nivel) => {
    expect(cargarEnv({ ...VARIABLES_BASE, LOG_LEVEL: nivel }).LOG_LEVEL).toBe(nivel);
  });

  it('el entorno de pruebas (tests/setup/env.js) silencia los registros y sube el límite de intentos', () => {
    expect(process.env.LOG_LEVEL).toBe('silent');
    expect(Number(process.env.LOGIN_MAX_INTENTOS)).toBeGreaterThanOrEqual(1000);
    expect(process.env.TRUST_PROXY).toBe('false');
  });

  describe('valores inválidos: informa y termina con process.exit(1)', () => {
    let consola;
    beforeEach(() => {
      jest.spyOn(process, 'exit').mockImplementation(() => {
        throw new Error('process.exit simulado');
      });
      consola = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    it.each([
      ['LOGIN_MAX_INTENTOS en 0', { LOGIN_MAX_INTENTOS: '0' }, 'LOGIN_MAX_INTENTOS'],
      ['LOGIN_MAX_INTENTOS por encima de 100000', { LOGIN_MAX_INTENTOS: '100001' }, 'LOGIN_MAX_INTENTOS'],
      ['LOGIN_MAX_INTENTOS decimal', { LOGIN_MAX_INTENTOS: '2.5' }, 'LOGIN_MAX_INTENTOS'],
      ['LOGIN_MAX_INTENTOS no numérico', { LOGIN_MAX_INTENTOS: 'cinco' }, 'LOGIN_MAX_INTENTOS'],
      ['LOGIN_VENTANA_MS por debajo de 1000', { LOGIN_VENTANA_MS: '999' }, 'LOGIN_VENTANA_MS'],
      ['LOGIN_VENTANA_MS decimal', { LOGIN_VENTANA_MS: '1500.5' }, 'LOGIN_VENTANA_MS'],
      ['LOGIN_VENTANA_MS no numérico', { LOGIN_VENTANA_MS: 'quince-minutos' }, 'LOGIN_VENTANA_MS'],
      ['TRUST_PROXY vacío', { TRUST_PROXY: '' }, 'TRUST_PROXY'],
      ['TRUST_PROXY con saltos de más (33)', { TRUST_PROXY: '33' }, 'TRUST_PROXY'],
      ['TRUST_PROXY negativo', { TRUST_PROXY: '-1' }, 'TRUST_PROXY'],
      ['TRUST_PROXY con una palabra desconocida', { TRUST_PROXY: 'nginx' }, 'TRUST_PROXY'],
      ['TRUST_PROXY con una IP inválida', { TRUST_PROXY: '999.1.1.1' }, 'TRUST_PROXY'],
      ['TRUST_PROXY con prefijo CIDR fuera de rango (IPv4)', { TRUST_PROXY: '10.0.0.0/33' }, 'TRUST_PROXY'],
      ['TRUST_PROXY con prefijo CIDR fuera de rango (IPv6)', { TRUST_PROXY: 'fd00::/129' }, 'TRUST_PROXY'],
      ['TRUST_PROXY con prefijo CIDR no numérico', { TRUST_PROXY: '10.0.0.0/ocho' }, 'TRUST_PROXY'],
      ['TRUST_PROXY con doble barra', { TRUST_PROXY: '10.0.0.0/8/8' }, 'TRUST_PROXY'],
      ['TRUST_PROXY mezclando booleano y lista', { TRUST_PROXY: 'false,10.0.0.1' }, 'TRUST_PROXY'],
      ['LOG_LEVEL desconocido', { LOG_LEVEL: 'verbose' }, 'LOG_LEVEL'],
      ['LOG_LEVEL con mayúsculas', { LOG_LEVEL: 'INFO' }, 'LOG_LEVEL'],
      ['LOG_LEVEL vacío', { LOG_LEVEL: '' }, 'LOG_LEVEL'],
    ])('%s', (_nombre, cambios, variable) => {
      expect(() => cargarEnv({ ...VARIABLES_BASE, ...cambios })).toThrow('process.exit simulado');
      expect(process.exit).toHaveBeenCalledWith(1);
      const mensajes = consola.mock.calls.map((c) => c.join(' ')).join('\n');
      expect(mensajes).toContain('Configuración de entorno inválida');
      expect(mensajes).toContain(variable);
    });
  });
});
