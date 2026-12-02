'use strict';

// Middlewares y utilidades transversales, probados como funciones puras con req/res/next simulados:
// authorize, tenantScope, validate (+ mapa de errores en español), assertTenant, notFound,
// utils/response, asyncHandler y AppError.

const { z, ZodError } = require('zod');
const authorize = require('../../src/middlewares/authorize');
const tenantScope = require('../../src/middlewares/tenantScope');
const validate = require('../../src/middlewares/validate');
const notFound = require('../../src/middlewares/notFound');
const asyncHandler = require('../../src/utils/asyncHandler');
const AppError = require('../../src/utils/AppError');
const { assertTenant } = require('../../src/utils/tenant');
const { ok, created, noContent, fail } = require('../../src/utils/response');

const resMock = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn().mockReturnThis(),
  end: jest.fn().mockReturnThis(),
});

/** Devuelve el AppError con el que se llamó a next (o undefined si next() se llamó sin argumentos). */
const errorDe = (next) => next.mock.calls[0][0];

describe('AppError', () => {
  it('es un Error con name, status, code, message y details', () => {
    const err = new AppError(422, 'FECHA_INVALIDA', 'Fecha mala', [{ campo: 'fechaHora' }]);
    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
    expect(err.name).toBe('AppError');
    expect([err.status, err.code, err.message, err.details]).toEqual([422, 'FECHA_INVALIDA', 'Fecha mala', [{ campo: 'fechaHora' }]]);
    expect(typeof err.stack).toBe('string');
  });

  it('details es opcional (undefined)', () => {
    expect(new AppError(404, 'X', 'x').details).toBeUndefined();
  });
});

describe('authorize', () => {
  const run = (roles, user) => {
    const req = user === undefined ? {} : { user };
    const next = jest.fn();
    authorize(...roles)(req, {}, next);
    return next;
  };

  it('sin req.user -> 401 TOKEN_INVALIDO', () => {
    const err = errorDe(run(['ADMIN_CLINICA']));
    expect(err).toBeInstanceOf(AppError);
    expect([err.status, err.code]).toEqual([401, 'TOKEN_INVALIDO']);
  });

  it('rol fuera de la lista -> 403 ROL_NO_PERMITIDO', () => {
    const err = errorDe(run(['ADMIN_CLINICA', 'VETERINARIO'], { id: 'u', rol: 'CLIENTE' }));
    expect([err.status, err.code]).toEqual([403, 'ROL_NO_PERMITIDO']);
  });

  it('rol dentro de la lista -> next() SIN argumentos', () => {
    const next = run(['ADMIN_CLINICA', 'VETERINARIO'], { id: 'u', rol: 'VETERINARIO' });
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it('acepta los roles como arreglo o como argumentos sueltos', () => {
    expect(run([['ADMIN_CLINICA']], { rol: 'ADMIN_CLINICA' })).toHaveBeenCalledWith();
    expect(errorDe(run([['ADMIN_CLINICA']], { rol: 'CLIENTE' })).code).toBe('ROL_NO_PERMITIDO');
  });

  it('sin roles permitidos nadie pasa', () => {
    expect(errorDe(run([], { rol: 'SUPER_ADMIN' })).code).toBe('ROL_NO_PERMITIDO');
  });

  it('un rol desconocido o ausente en req.user no pasa', () => {
    expect(errorDe(run(['CLIENTE'], { id: 'u' })).code).toBe('ROL_NO_PERMITIDO');
    expect(errorDe(run(['CLIENTE'], { id: 'u', rol: 'cliente' })).code).toBe('ROL_NO_PERMITIDO'); // sensible a mayúsculas
  });
});

describe('tenantScope', () => {
  const run = (user) => {
    const req = user === undefined ? {} : { user };
    const next = jest.fn();
    tenantScope(req, {}, next);
    return { req, next };
  };

  it.each([
    ['CLIENTE', { id: 'u', rol: 'CLIENTE', clinicaId: null }],
    ['SUPER_ADMIN', { id: 'u', rol: 'SUPER_ADMIN', clinicaId: null }],
    ['usuario sin la propiedad clinicaId', { id: 'u', rol: 'ADMIN_CLINICA' }],
    ['clinicaId cadena vacía', { id: 'u', rol: 'VETERINARIO', clinicaId: '' }],
  ])('%s -> 403 SIN_CLINICA y no fija el tenant', (_nombre, user) => {
    const { req, next } = run(user);
    const err = errorDe(next);
    expect([err.status, err.code]).toEqual([403, 'SIN_CLINICA']);
    expect(req.tenantId).toBeUndefined();
  });

  it('sin req.user -> 403 SIN_CLINICA', () => {
    expect(errorDe(run().next).code).toBe('SIN_CLINICA');
  });

  it.each(['ADMIN_CLINICA', 'VETERINARIO'])('%s con clínica -> req.tenantId = su clinicaId y next() sin argumentos', (rol) => {
    const { req, next } = run({ id: 'u', rol, clinicaId: 'clinica-123' });
    expect(req.tenantId).toBe('clinica-123');
    expect(next).toHaveBeenCalledWith();
  });

  it('el tenant sale SOLO del usuario autenticado, no del body ni de la URL', () => {
    const req = { user: { id: 'u', rol: 'ADMIN_CLINICA', clinicaId: 'A' }, body: { clinicaId: 'B' }, params: { clinicaId: 'B' } };
    tenantScope(req, {}, jest.fn());
    expect(req.tenantId).toBe('A');
  });
});

describe('validate', () => {
  const UUID = '3f2b8c1e-5a4d-4e7f-9b6a-1c2d3e4f5a6b';

  const esquemas = {
    params: z.object({ id: z.string().uuid() }),
    query: z.object({ activo: z.enum(['true', 'false']).transform((v) => v === 'true').optional() }),
    body: z.object({ nombre: z.string().trim().min(2), duracionMin: z.number().int().default(30) }).strict(),
  };

  const ejecutar = (req, schemas = esquemas) => {
    const next = jest.fn();
    validate(schemas)(req, {}, next);
    return { req, next, err: next.mock.calls[0][0] };
  };

  it('datos válidos -> req.validated con trim, transformaciones y defaults; next() sin argumentos', () => {
    const { req, next } = ejecutar({ params: { id: UUID }, query: { activo: 'false' }, body: { nombre: '  Consulta  ' } });

    expect(next).toHaveBeenCalledWith();
    expect(req.validated).toEqual({
      params: { id: UUID },
      query: { activo: false },
      body: { nombre: 'Consulta', duracionMin: 30 },
    });
  });

  it('solo valida (y deja en req.validated) las partes que tienen esquema', () => {
    const { req, next } = ejecutar({ params: { id: UUID }, body: { x: 1 } }, { params: esquemas.params });
    expect(next).toHaveBeenCalledWith();
    expect(Object.keys(req.validated)).toEqual(['params']);
  });

  it('no modifica req.body: el resultado parseado va en req.validated', () => {
    const body = { nombre: '  X1  ' };
    const { req } = ejecutar({ params: { id: UUID }, query: {}, body });
    expect(req.body).toBe(body);
    expect(req.body.nombre).toBe('  X1  ');
    expect(req.validated.body.nombre).toBe('X1');
  });

  it('reúne los errores de params, query y body en UN solo ZodError', () => {
    const { err, next, req } = ejecutar({ params: { id: 'no-uuid' }, query: { activo: 'quizas' }, body: { nombre: 'x', extra: 1 } });

    expect(next).toHaveBeenCalledTimes(1);
    expect(err).toBeInstanceOf(ZodError);
    const rutas = err.issues.map((i) => i.path.join('.') || i.code);
    expect(rutas).toEqual(expect.arrayContaining(['id', 'activo', 'nombre', 'unrecognized_keys']));
    expect(err.issues).toHaveLength(4);
    expect(req.validated).toBeUndefined();
  });

  it('si una parte falla, las demás se siguen validando (se informan todos los errores)', () => {
    const { err } = ejecutar({ params: { id: UUID }, query: { activo: 'x' }, body: {} });
    const campos = err.issues.map((i) => i.path[0]);
    expect(campos).toEqual(['activo', 'nombre']);
  });

  it('una parte ausente de req se valida como objeto vacío', () => {
    const { err } = ejecutar({ params: { id: UUID } }); // sin query ni body
    expect(err).toBeInstanceOf(ZodError);
    expect(err.issues.map((i) => i.path[0])).toEqual(['nombre']); // query es opcional; body obligatorio
  });

  it('un body que no es objeto (arreglo) falla con un error de tipo', () => {
    const { err } = ejecutar({ params: { id: UUID }, query: {}, body: [1, 2] });
    expect(err).toBeInstanceOf(ZodError);
    expect(err.issues[0].code).toBe('invalid_type');
  });

  it('mensajes en español: campo ausente -> "Este campo es obligatorio"', () => {
    const { err } = ejecutar({ params: { id: UUID }, query: {}, body: {} });
    expect(err.issues[0].path).toEqual(['nombre']);
    expect(err.issues[0].message).toBe('Este campo es obligatorio');
  });

  it('sin esquemas no valida nada', () => {
    const next = jest.fn();
    const req = {};
    validate()(req, {}, next);
    expect(next).toHaveBeenCalledWith();
    expect(req.validated).toEqual({});
  });
});

// El mapa de errores global (z.setErrorMap) se instala al cargar middlewares/validate.js.
describe('mensajes de validación en español (mapa de errores de Zod)', () => {
  const mensaje = (schema, valor) => {
    const r = schema.safeParse(valor);
    expect(r.success).toBe(false);
    return r.error.issues[0].message;
  };

  it.each([
    ['campo ausente', z.string(), undefined, 'Este campo es obligatorio'],
    ['texto recibido como número', z.string(), 5, 'Tipo de dato inválido (se esperaba texto)'],
    ['número recibido como texto', z.number(), 'a', 'Tipo de dato inválido (se esperaba número)'],
    ['booleano', z.boolean(), 'si', 'Tipo de dato inválido (se esperaba booleano)'],
    ['objeto', z.object({}), 'x', 'Tipo de dato inválido (se esperaba objeto)'],
    ['lista', z.array(z.string()), 'x', 'Tipo de dato inválido (se esperaba lista)'],
    ['tipo sin traducción (fecha)', z.date(), 'x', 'Tipo de dato inválido (se esperaba date)'],
    ['texto vacío con min(1)', z.string().min(1), '', 'No puede estar vacío'],
    ['texto corto', z.string().min(3), 'ab', 'Debe tener al menos 3 caracteres'],
    ['número menor (inclusivo)', z.number().min(5), 1, 'Debe ser mayor o igual a 5'],
    ['número menor (exclusivo)', z.number().gt(5), 1, 'Debe ser mayor a 5'],
    ['lista corta', z.array(z.string()).min(2), [], 'Debe contener al menos 2 elemento(s)'],
    ['texto largo', z.string().max(2), 'abc', 'Debe tener como máximo 2 caracteres'],
    ['número mayor (inclusivo)', z.number().max(5), 9, 'Debe ser menor o igual a 5'],
    ['número mayor (exclusivo)', z.number().lt(5), 9, 'Debe ser menor a 5'],
    ['lista larga', z.array(z.string()).max(1), ['a', 'b'], 'Debe contener como máximo 1 elemento(s)'],
    ['correo', z.string().email(), 'x', 'Correo electrónico inválido'],
    ['uuid', z.string().uuid(), 'x', 'Debe ser un identificador UUID válido'],
    ['url', z.string().url(), 'x', 'Debe ser una URL válida'],
    ['fecha ISO', z.string().datetime({ offset: true }), '2030-01-01', 'Debe ser una fecha y hora ISO 8601 con zona horaria (ej. 2026-11-20T10:00:00-05:00)'],
    ['expresión regular', z.string().regex(/^a$/), 'b', 'Formato inválido'],
    ['enumerado', z.enum(['PENDIENTE', 'CANCELADA']), 'X', 'Valor no permitido. Opciones válidas: PENDIENTE, CANCELADA'],
    ['clave no permitida', z.object({ a: z.string() }).strict(), { a: 'x', b: 1, c: 2 }, 'Campos no permitidos: b, c'],
    ['múltiplo', z.number().multipleOf(5), 7, 'Debe ser múltiplo de 5'],
    ['unión', z.union([z.string(), z.number()]), true, 'Valor inválido'],
  ])('%s', (_nombre, schema, valor, esperado) => {
    expect(mensaje(schema, valor)).toBe(esperado);
  });

  it.each([
    ['fecha mínima (too_small de otro tipo)', z.date().min(new Date('2030-01-01')), new Date('2020-01-01')],
    ['fecha máxima (too_big de otro tipo)', z.date().max(new Date('2020-01-01')), new Date('2030-01-01')],
    ['validación de texto sin traducción (ip)', z.string().ip(), 'x'],
    ['literal', z.literal('a'), 'b'],
    ['refine sin mensaje (custom)', z.string().refine(() => false), 'x'],
  ])('%s -> cae al mensaje por defecto de Zod (no vacío)', (_nombre, schema, valor) => {
    const texto = mensaje(schema, valor);
    expect(typeof texto).toBe('string');
    expect(texto.length).toBeGreaterThan(0);
  });

  it('un mensaje definido en el propio esquema tiene prioridad sobre el mapa global', () => {
    expect(mensaje(z.string().min(5, 'Mínimo cinco letras'), 'ab')).toBe('Mínimo cinco letras');
  });
});

describe('assertTenant', () => {
  it.each([null, undefined, '', 0])('%p -> AppError 500 TENANT_REQUERIDO', (valor) => {
    let capturado;
    try {
      assertTenant(valor);
    } catch (e) {
      capturado = e;
    }
    expect(capturado).toBeInstanceOf(AppError);
    expect([capturado.status, capturado.code]).toEqual([500, 'TENANT_REQUERIDO']);
  });

  it('con un tenant devuelve el mismo valor', () => {
    expect(assertTenant('clinica-1')).toBe('clinica-1');
  });
});

describe('notFound', () => {
  it('encadena un AppError 404 RUTA_NO_ENCONTRADA con el método y la URL', () => {
    const next = jest.fn();
    notFound({ method: 'GET', originalUrl: '/api/nope?x=1' }, {}, next);

    const err = errorDe(next);
    expect(err).toBeInstanceOf(AppError);
    expect([err.status, err.code]).toEqual([404, 'RUTA_NO_ENCONTRADA']);
    expect(err.message).toContain('GET');
    expect(err.message).toContain('/api/nope?x=1');
    expect(next).toHaveBeenCalledTimes(1);
  });
});

describe('utils/response', () => {
  describe('fail', () => {
    it('sin details la clave "details" no existe', () => {
      const res = resMock();
      fail(res, 404, 'NO_ENCONTRADO', 'No existe');

      expect(res.status).toHaveBeenCalledWith(404);
      const cuerpo = res.json.mock.calls[0][0];
      expect(cuerpo).toEqual({ success: false, message: 'No existe', error: { code: 'NO_ENCONTRADO' } });
      expect('details' in cuerpo.error).toBe(false);
    });

    it.each([
      ['un arreglo', [{ campo: 'a', mensaje: 'b' }]],
      ['un arreglo vacío', []],
      ['null', null],
      ['un objeto', { campos: ['email'] }],
    ])('con details (%s) lo incluye tal cual', (_nombre, details) => {
      const res = resMock();
      fail(res, 400, 'VALIDATION_ERROR', 'Mal', details);
      expect(res.json.mock.calls[0][0].error).toEqual({ code: 'VALIDATION_ERROR', details });
    });
  });

  describe('ok', () => {
    it('200 con { success:true, data, message }; sin meta no incluye la clave', () => {
      const res = resMock();
      ok(res, { a: 1 }, 'Listo');
      expect(res.status).toHaveBeenCalledWith(200);
      const cuerpo = res.json.mock.calls[0][0];
      expect(cuerpo).toEqual({ success: true, data: { a: 1 }, message: 'Listo' });
      expect('meta' in cuerpo).toBe(false);
    });

    it('con meta la incluye; por defecto data null y message "OK"', () => {
      const res = resMock();
      ok(res, [1], 'Citas', { total: 1 });
      expect(res.json.mock.calls[0][0].meta).toEqual({ total: 1 });

      const res2 = resMock();
      ok(res2);
      expect(res2.json.mock.calls[0][0]).toEqual({ success: true, data: null, message: 'OK' });
    });
  });

  describe('created', () => {
    it('201 con data y message; por defecto message "Creado"', () => {
      const res = resMock();
      created(res, { id: 1 });
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json.mock.calls[0][0]).toEqual({ success: true, data: { id: 1 }, message: 'Creado' });
    });

    it('sin argumentos: data null y message "Creado"', () => {
      const res = resMock();
      created(res);
      expect(res.json.mock.calls[0][0]).toEqual({ success: true, data: null, message: 'Creado' });
    });

    it('con meta la incluye', () => {
      const res = resMock();
      created(res, null, 'Hecho', { x: 1 });
      expect(res.json.mock.calls[0][0].meta).toEqual({ x: 1 });
    });
  });

  it('noContent -> 204 sin cuerpo (end, no json)', () => {
    const res = resMock();
    noContent(res);
    expect(res.status).toHaveBeenCalledWith(204);
    expect(res.end).toHaveBeenCalledTimes(1);
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('asyncHandler', () => {
  it('un handler que resuelve no llama a next con error', async () => {
    const fn = jest.fn().mockResolvedValue('listo');
    const next = jest.fn();
    asyncHandler(fn)({ r: 1 }, { s: 2 }, next);
    await new Promise(setImmediate);

    expect(fn).toHaveBeenCalledWith({ r: 1 }, { s: 2 }, next);
    expect(next).not.toHaveBeenCalled();
  });

  it('un rechazo llega a next(err)', async () => {
    const error = new AppError(409, 'X', 'x');
    const next = jest.fn();
    asyncHandler(async () => {
      throw error;
    })({}, {}, next);
    await new Promise(setImmediate);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(error);
  });

  it('un rechazo tardío (después de un await) también llega a next', async () => {
    const error = new Error('tarde');
    const next = jest.fn();
    asyncHandler(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      throw error;
    })({}, {}, next);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(next).toHaveBeenCalledWith(error);
  });

  it('un handler síncrono también se acepta (su valor de retorno se ignora)', async () => {
    const next = jest.fn();
    asyncHandler(() => 'sync')({}, {}, next);
    await new Promise(setImmediate);
    expect(next).not.toHaveBeenCalled();
  });
});
