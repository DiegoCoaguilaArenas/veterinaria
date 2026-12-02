'use strict';

// Manejador global de errores: traduce cada tipo de error al sobre estándar
//   { success:false, message, error:{ code, details? } }
// Se prueba la función directamente con un res simulado (sin Express ni BD).

const { z, ZodError } = require('zod');
const errorHandler = require('../../src/middlewares/errorHandler');
const AppError = require('../../src/utils/AppError');
const { errorPrisma, errorInicializacion } = require('../helpers/fakePrisma');
const { espiarErrores } = require('../helpers/logs');

function resMock(extra = {}) {
  return { headersSent: false, status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(), ...extra };
}

/** Ejecuta el handler y devuelve { res, status, body, next }. */
function manejar(err, resExtra) {
  const res = resMock(resExtra);
  const next = jest.fn();
  errorHandler(err, {}, res, next);
  return {
    res,
    next,
    status: res.status.mock.calls[0]?.[0],
    body: res.json.mock.calls[0]?.[0],
  };
}

let consola;
beforeEach(() => {
  // El handler registra los errores 5xx con el logger (pino, silencioso en las pruebas): se espía y se comprueba cuando importa.
  consola = espiarErrores();
});

describe('AppError', () => {
  it('responde con su status, code, message y details', () => {
    const detalles = [{ campo: 'x', mensaje: 'mal' }];
    const { status, body } = manejar(new AppError(409, 'HORARIO_NO_DISPONIBLE', 'Ocupado', detalles));

    expect(status).toBe(409);
    expect(body).toEqual({
      success: false,
      message: 'Ocupado',
      error: { code: 'HORARIO_NO_DISPONIBLE', details: detalles },
    });
  });

  it('sin details, la clave "details" no aparece en la respuesta', () => {
    const { body } = manejar(new AppError(404, 'CITA_NO_ENCONTRADA', 'No existe'));
    expect(body.error).toEqual({ code: 'CITA_NO_ENCONTRADA' });
    expect('details' in body.error).toBe(false);
  });

  it.each([400, 401, 403, 404, 409, 422])('un AppError %i (4xx) no se registra en consola', (codigo) => {
    manejar(new AppError(codigo, 'X', 'msg'));
    expect(consola).not.toHaveBeenCalled();
  });

  it.each([500, 503])('un AppError %i (5xx) sí se registra en consola', (codigo) => {
    const err = new AppError(codigo, 'TENANT_REQUERIDO', 'msg');
    const { status, body } = manejar(err);
    expect(status).toBe(codigo);
    expect(body.error.code).toBe('TENANT_REQUERIDO');
    expect(consola).toHaveBeenCalledWith({ err, code: 'TENANT_REQUERIDO' }, '[TENANT_REQUERIDO] msg');
  });
});

describe('ZodError', () => {
  const unaIssue = (schema, valor) => {
    const r = schema.safeParse(valor);
    expect(r.success).toBe(false);
    return r.error;
  };

  it('claves no permitidas (.strict) -> 400 VALIDATION_ERROR y el campo es la clave sobrante', () => {
    const error = unaIssue(z.object({ nombre: z.string() }).strict(), { nombre: 'x', clinicaId: 'abc' });
    const { status, body } = manejar(error);

    expect(error).toBeInstanceOf(ZodError);
    expect(status).toBe(400);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details[0].campo).toBe('clinicaId');
    expect(typeof body.error.details[0].mensaje).toBe('string');
  });

  it('une la ruta del campo con puntos (objetos anidados y arreglos)', () => {
    const schema = z.object({ datos: z.object({ edad: z.number() }), lista: z.array(z.string()) });
    const { body } = manejar(unaIssue(schema, { datos: { edad: 'x' }, lista: ['a', 5] }));
    expect(body.error.details.map((d) => d.campo)).toEqual(['datos.edad', 'lista.1']);
  });

  it('un error en la raíz usa "(raíz)" como campo', () => {
    const { body } = manejar(unaIssue(z.object({ a: z.string() }), [1, 2]));
    expect(body.error.details).toEqual([{ campo: '(raíz)', mensaje: expect.any(String) }]);
  });

  it('un error por campo: una entrada de details por cada issue', () => {
    const schema = z.object({ a: z.string(), b: z.number(), c: z.boolean() });
    const { body } = manejar(unaIssue(schema, {}));
    expect(body.error.details.map((d) => d.campo)).toEqual(['a', 'b', 'c']);
  });

  it('no se registra en consola (es un error del cliente)', () => {
    manejar(unaIssue(z.string(), 5));
    expect(consola).not.toHaveBeenCalled();
  });
});

describe('errores conocidos de Prisma (se detectan por name, sin importar el cliente generado)', () => {
  it('P2002 -> 409 DUPLICADO con details.campos = meta.target', () => {
    const { status, body } = manejar(errorPrisma('P2002', { target: ['email'] }));
    expect(status).toBe(409);
    expect(body.error.code).toBe('DUPLICADO');
    expect(body.error.details).toEqual({ campos: ['email'] });
  });

  it('P2002 sin meta -> 409 DUPLICADO sin campos', () => {
    const { status, body } = manejar(errorPrisma('P2002'));
    expect(status).toBe(409);
    expect(body.error.code).toBe('DUPLICADO');
    expect(body.error.details.campos).toBeUndefined();
  });

  it('P2025 -> 404 NO_ENCONTRADO', () => {
    const { status, body } = manejar(errorPrisma('P2025'));
    expect(status).toBe(404);
    expect(body.error.code).toBe('NO_ENCONTRADO');
  });

  it('P2003 -> 409 EN_USO', () => {
    const { status, body } = manejar(errorPrisma('P2003'));
    expect(status).toBe(409);
    expect(body.error.code).toBe('EN_USO');
  });

  it('cualquier otro código de Prisma -> 500 ERROR_INTERNO (y se registra)', () => {
    const { status, body } = manejar(errorPrisma('P2010'));
    expect(status).toBe(500);
    expect(body.error.code).toBe('ERROR_INTERNO');
    expect(consola).toHaveBeenCalled();
  });

  it('un error con code P2002 pero SIN el name de Prisma no se traduce como duplicado', () => {
    const { status, body } = manejar(Object.assign(new Error('x'), { code: 'P2002' }));
    expect(status).toBe(500);
    expect(body.error.code).toBe('ERROR_INTERNO');
  });

  it('PrismaClientInitializationError -> 503 BASE_DE_DATOS_NO_DISPONIBLE (y se registra)', () => {
    const { status, body } = manejar(errorInicializacion('no se puede conectar'));
    expect(status).toBe(503);
    expect(body.error.code).toBe('BASE_DE_DATOS_NO_DISPONIBLE');
    expect(body.message).not.toContain('conectar'); // no se filtra el detalle interno
    expect(consola).toHaveBeenCalledWith({ err: expect.objectContaining({ message: 'no se puede conectar' }) }, 'Base de datos no disponible');
  });
});

describe('errores de body-parser y de Express', () => {
  it('entity.parse.failed -> 400 JSON_INVALIDO', () => {
    const { status, body } = manejar(Object.assign(new SyntaxError('Unexpected token'), { type: 'entity.parse.failed', status: 400 }));
    expect(status).toBe(400);
    expect(body.error.code).toBe('JSON_INVALIDO');
    expect(body.message).not.toContain('Unexpected');
  });

  it('entity.too.large -> 413 PAYLOAD_DEMASIADO_GRANDE', () => {
    const { status, body } = manejar(Object.assign(new Error('too large'), { type: 'entity.too.large', status: 413 }));
    expect(status).toBe(413);
    expect(body.error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
  });

  it('un 4xx "expose" lanzado por un middleware -> mismo status y code PETICION_INVALIDA', () => {
    const { status, body } = manejar(Object.assign(new Error('Method Not Allowed'), { status: 405, expose: true }));
    expect(status).toBe(405);
    expect(body.error.code).toBe('PETICION_INVALIDA');
    expect(body.message).toBe('Method Not Allowed');
  });

  it.each([
    ['4xx sin expose', { status: 400 }],
    ['status 5xx aunque sea expose', { status: 502, expose: true }],
    ['status 3xx', { status: 302, expose: true }],
    ['status no entero', { status: '400', expose: true }],
    ['status decimal', { status: 400.5, expose: true }],
  ])('%s -> 500 ERROR_INTERNO', (_nombre, props) => {
    const { status, body } = manejar(Object.assign(new Error('x'), props));
    expect(status).toBe(500);
    expect(body.error.code).toBe('ERROR_INTERNO');
  });
});

describe('error genérico', () => {
  it('500 ERROR_INTERNO con mensaje neutro y sin details (no se filtra el stack)', () => {
    const err = new Error('secreto interno: password=1234');
    const { status, body } = manejar(err);

    expect(status).toBe(500);
    expect(body.success).toBe(false);
    expect(body.error).toEqual({ code: 'ERROR_INTERNO' });
    expect('details' in body.error).toBe(false);
    expect(JSON.stringify(body)).not.toContain('secreto interno');
    expect(JSON.stringify(body)).not.toContain('stack');
    expect(consola).toHaveBeenCalledWith({ err }, 'Error no controlado');
  });

  it.each([
    ['un string', 'boom'],
    ['un objeto sin forma de error', {}],
  ])('si se lanza %s (no un Error) tampoco se rompe: 500 ERROR_INTERNO', (_nombre, lanzado) => {
    const { status, body } = manejar(lanzado);
    expect(status).toBe(500);
    expect(body.error.code).toBe('ERROR_INTERNO');
  });

  describe('en NODE_ENV=development', () => {
    afterEach(() => {
      jest.dontMock('../../src/config/env');
    });

    it('expone el stack en details (solo en desarrollo)', () => {
      let handlerDev;
      jest.isolateModules(() => {
        jest.doMock('../../src/config/env', () => ({ NODE_ENV: 'development', LOG_LEVEL: 'silent' }));
        handlerDev = require('../../src/middlewares/errorHandler');
      });

      const err = new Error('fallo');
      const res = resMock();
      handlerDev(err, {}, res, jest.fn());

      const body = res.json.mock.calls[0][0];
      expect(res.status).toHaveBeenCalledWith(500);
      expect(body.error.code).toBe('ERROR_INTERNO');
      expect(body.error.details.stack).toBe(err.stack);
    });
  });
});

describe('cabeceras ya enviadas', () => {
  it('si headersSent es true delega en next(err) y no escribe nada', () => {
    const err = new AppError(400, 'X', 'x');
    const { res, next } = manejar(err, { headersSent: true });

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(err);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('formato de salida', () => {
  it.each([
    ['AppError', () => new AppError(409, 'C', 'm')],
    ['ZodError', () => z.string().safeParse(1).error],
    ['Prisma P2002', () => errorPrisma('P2002', { target: ['a'] })],
    ['JSON inválido', () => Object.assign(new Error('x'), { type: 'entity.parse.failed' })],
    ['error genérico', () => new Error('x')],
  ])('%s -> { success:false, message:string, error:{ code:string } } con una sola llamada a json', (_nombre, crear) => {
    const { res, body } = manejar(crear());
    expect(res.json).toHaveBeenCalledTimes(1);
    expect(body.success).toBe(false);
    expect(typeof body.message).toBe('string');
    expect(typeof body.error.code).toBe('string');
    expect(Object.keys(body).sort()).toEqual(['error', 'message', 'success']);
  });
});
