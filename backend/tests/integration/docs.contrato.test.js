jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// CONTRATO del spec OpenAPI: se hacen peticiones REALES a la app (Express + middlewares + servicios
// sobre el Prisma falso) y cada respuesta se valida contra lo que el spec documenta para esa operación
// (status documentado, cuerpo contra su schema y `error.code` entre los ejemplos de esa respuesta).
// Si el código cambia una respuesta sin tocar el spec (o al revés), estos tests fallan: son la prueba
// de que la documentación describe lo que la API hace de verdad.
//
// El validador está en tests/helpers/contrato.js. La última sección prueba el PROPIO validador con
// casos negativos para demostrar que detecta deriva (campo incorrecto, status o código no documentado).
//
// Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z. Los tokens se firman dentro de cada test,
// después de congelar o mover el reloj (helpers/reloj.js).

const fs = require('fs');
const crypto = require('crypto');
const Ajv = require('ajv');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { crearEspecificacion } = require('../../src/docs/openapi');
const { ICONOS } = require('../../src/constants/iconos');
const { api, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const {
  crearCita,
  crearClinica,
  crearClinicaEspecialidad,
  crearHistoria,
  crearMascota,
  crearServicio,
  crearUsuario,
  PASSWORD,
} = require('../helpers/factories');
const { errorInicializacion } = require('../helpers/fakePrisma');
const { AHORA, congelarReloj, moverReloj, restaurarReloj, enMin, enDias } = require('../helpers/reloj');
const { crearValidador, ErrorContrato } = require('../helpers/contrato');
const { PNG_VALIDO, JPEG_VALIDO, SVG, pngDeTamano } = require('../helpers/imagenes');
const { obtenerAlmacen } = require('../../src/storage');
const AppError = require('../../src/utils/AppError');
const servicioService = require('../../src/modules/servicios/servicio.service');
const authService = require('../../src/modules/auth/auth.service');
const citaService = require('../../src/modules/citas/cita.service');
const mascotaService = require('../../src/modules/mascotas/mascota.service');
const clinicaService = require('../../src/modules/clinicas/clinica.service');
const veterinarioService = require('../../src/modules/veterinarios/veterinario.service');
const historiaService = require('../../src/modules/historias/historia.service');
const { reiniciarLimitador } = require('../../src/modules/chatbot/chatbot.service');

const MS_MIN = 60 * 1000;
const LINK = 'https://meet.jit.si/vetsaas-6f1c1c52-8a4e-4b7e-9d3a-1f2e3d4c5b6a';

const spec = crearEspecificacion();
const { validarRespuesta, validarContraComponente, validarPeticionMultipart } = crearValidador(spec);

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  obtenerAlmacen().vaciar();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

// --- utilidades -----------------------------------------------------------------------------------

/** Petición HTTP. `quien`: undefined (sin token) o un usuario del escenario (se firma en el momento). */
function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo](ruta);
  if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

/**
 * Comprueba el status esperado y que la respuesta cumple el contrato de `metodo rutaSpec`
 * (rutaSpec con `{id}`, como en spec.paths). Devuelve el cuerpo.
 */
function conforme(metodo, rutaSpec, res, status) {
  if (res.status !== status) {
    throw new Error(`Se esperaba HTTP ${status} en ${metodo} ${rutaSpec} y llegó ${res.status}. Cuerpo: ${String(res.text).slice(0, 600)}`);
  }
  validarRespuesta(metodo, rutaSpec, res);
  return res.body;
}

/** Respuesta "falsa" derivada de una real: mismo aspecto que la de supertest con campos cambiados. */
function simular(res, { status = res.status, body = res.body, headers = res.headers } = {}) {
  return { status, body, headers, text: body === undefined ? '' : JSON.stringify(body) };
}

const campos = (cuerpoError) => cuerpoError.error.details.map((d) => d.campo);

/**
 * Algunos esquemas de respuesta son ABIERTOS (Servicio, Cita y sus relacionados), así que Ajv no detecta un
 * campo nuevo que el código empiece a devolver sin documentarlo. Esta comprobación lo cubre en las entidades
 * principales: la respuesta no puede tener campos que el componente no declare. Los de mascotas y clínicas
 * (Mascota, Clinica, ClinicaPublica, ClinicaCercana, ClinicaCreada, VeterinarioPublico) y Usuario son
 * CERRADOS (additionalProperties:false): ahí Ajv ya lo detecta; esta función es un seguro adicional.
 */
function sinCamposSinDocumentar(componente, objeto) {
  const documentados = Object.keys(spec.components.schemas[componente].properties);
  expect(Object.keys(objeto).filter((clave) => !documentados.includes(clave))).toEqual([]);
}

/** Cita y sus 4 objetos relacionados, sin campos sin documentar. */
function citaSinCamposSinDocumentar(cita) {
  sinCamposSinDocumentar('Cita', cita);
  sinCamposSinDocumentar('ServicioDeCita', cita.servicio);
  sinCamposSinDocumentar('VeterinarioDeCita', cita.veterinario);
  sinCamposSinDocumentar('MascotaDeCita', cita.mascota);
  sinCamposSinDocumentar('ClinicaDeCita', cita.clinica);
}

const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});

// Cuerpo válido de POST /api/citas: cliente1 reserva a Firulais con vetA1, consulta general, pasado mañana 10:00 UTC.
const cuerpoCita = (over = {}) => ({
  clinicaId: esc.clinicas.A.id,
  veterinarioId: esc.usuarios.vetA1.id,
  mascotaId: esc.mascotas.firulais.id,
  servicioId: esc.servicios.consultaA.id,
  fechaHora: enDias(2, 10, 0),
  ...over,
});

// Cita insertada directamente (cliente1/firulais con vetA1 en la clínica A), pasado mañana 10:00 UTC.
const citaDirecta = (over = {}) =>
  crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: enDias(2, 10, 0),
    ...over,
  });
const virtualConfirmada = (over = {}) => citaDirecta({ modalidad: 'VIRTUAL', estado: 'CONFIRMADA', linkReunion: LINK, ...over });

// =================================================================================================
// El documento que se valida es el que publica la app
// =================================================================================================

describe('contrato: documento publicado', () => {
  it('GET /api/docs.json es el mismo documento contra el que se validan las respuestas', async () => {
    const res = await api().get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(spec);
  });

  // Guardián: una operación nueva en el spec (que ya habría pasado la paridad con las rutas de Express)
  // sin ningún test de contrato aquí hace fallar esta prueba. Lee el código de este archivo (determinista,
  // no depende del orden ni de qué tests se ejecuten): busca `conforme('MÉTODO', '/ruta', ...)`.
  it('cada operación del spec tiene al menos un test de contrato en este archivo', () => {
    const fuente = fs.readFileSync(__filename, 'utf8');
    const operaciones = Object.entries(spec.paths).flatMap(([ruta, item]) =>
      ['get', 'put', 'post', 'delete', 'patch'].filter((m) => item[m]).map((m) => ({ metodo: m.toUpperCase(), ruta }))
    );

    expect(operaciones.length).toBeGreaterThanOrEqual(50);
    const sinContrato = operaciones
      .filter(({ metodo, ruta }) => !fuente.includes(`conforme('${metodo}', '${ruta}'`))
      .map(({ metodo, ruta }) => `${metodo} ${ruta}`);
    expect(sinContrato).toEqual([]);
  });
});

// =================================================================================================
// Sistema
// =================================================================================================

describe('contrato: Sistema', () => {
  it('GET /health -> 200 Health (público, con reloj congelado)', async () => {
    const res = await pedir('get', '/api/health');

    const cuerpo = conforme('GET', '/health', res, 200);
    expect(cuerpo.data).toEqual({ status: 'ok', uptime: expect.any(Number), timestamp: AHORA.toISOString() });
  });
});

// =================================================================================================
// Autenticación
// =================================================================================================

describe('contrato: Autenticación', () => {
  const login = (body) => pedir('post', '/api/auth/login', undefined, body);

  describe('POST /auth/login', () => {
    it.each([
      ['superAdmin', false],
      ['adminA', true],
      ['vetA1', true],
      ['cliente1', false],
    ])('200 de %s: AuthRespuesta con `clinica` %s', async (clave, conClinica) => {
      const res = await login({ email: EMAILS[clave], password: PASSWORD });

      const { data } = conforme('POST', '/auth/login', res, 200);
      expect(typeof data.token).toBe('string');
      expect(data.usuario.email).toBe(EMAILS[clave]);
      if (conClinica) {
        expect(data.usuario.clinica).toMatchObject({ id: esc.usuarios[clave].clinicaId, estado: 'ACTIVA' });
      } else {
        expect(data.usuario.clinica).toBeNull();
        expect(data.usuario.clinicaId).toBeNull();
      }
      noFiltraPassword(res);
    });

    it.each([
      ['contraseña incorrecta', () => ({ email: EMAILS.adminA, password: 'Incorrecta99' })],
      ['correo inexistente', () => ({ email: 'nadie@vet.test', password: PASSWORD })],
    ])('401 CREDENCIALES_INVALIDAS (%s)', async (_nombre, cuerpo) => {
      const res = await login(cuerpo());

      const error = conforme('POST', '/auth/login', res, 401);
      expect(error.error.code).toBe('CREDENCIALES_INVALIDAS');
    });

    it.each([
      ['USUARIO_INACTIVO', 'clienteInactivo'],
      ['CLINICA_SUSPENDIDA', 'adminS'],
    ])('403 %s con la contraseña correcta (en el login el usuario inactivo es 403, no 401)', async (code, clave) => {
      const res = await login({ email: EMAILS[clave], password: PASSWORD });

      expect(conforme('POST', '/auth/login', res, 403).error.code).toBe(code);
    });

    it('400 VALIDATION_ERROR: correo inválido y contraseña vacía, con `details` por campo (ErrorValidacion)', async () => {
      const res = await login({ email: 'no-es-un-correo', password: '' });

      const cuerpo = conforme('POST', '/auth/login', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo).sort()).toEqual(['email', 'password']);
    });
  });

  describe('POST /auth/register', () => {
    const registrar = (body) => pedir('post', '/api/auth/register', undefined, body);

    it('201: AuthRespuesta de un CLIENTE global y el Usuario NUNCA lleva password', async () => {
      const res = await registrar({ nombre: 'Nueva Persona', email: 'nueva@correo.com', password: 'Segura1234', telefono: '987654321' });

      const { data } = conforme('POST', '/auth/register', res, 201);
      expect(data.usuario).toMatchObject({ rol: 'CLIENTE', clinicaId: null, clinica: null, telefono: '987654321' });
      validarContraComponente('Usuario', data.usuario);
      expect('password' in data.usuario).toBe(false);
      noFiltraPassword(res);
    });

    it('409 EMAIL_DUPLICADO (aunque cambien las mayúsculas del correo)', async () => {
      const res = await registrar({ nombre: 'Otro Nombre', email: EMAILS.cliente1.toUpperCase(), password: 'Segura1234' });

      expect(conforme('POST', '/auth/register', res, 409).error.code).toBe('EMAIL_DUPLICADO');
    });

    it('400 VALIDATION_ERROR: contraseña corta y campo no permitido (rol)', async () => {
      const res = await registrar({ nombre: 'Ana', email: 'ana@correo.com', password: '1234567', rol: 'SUPER_ADMIN' });

      const cuerpo = conforme('POST', '/auth/register', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(expect.arrayContaining(['password', 'rol']));
    });
  });

  describe('GET /auth/me', () => {
    it('del CLIENTE: `clinica` y `clinicaId` son null (ClinicaDeUsuario nullable)', async () => {
      const res = await pedir('get', '/api/auth/me', esc.usuarios.cliente1);

      const { data } = conforme('GET', '/auth/me', res, 200);
      expect(data).toMatchObject({ rol: 'CLIENTE', clinicaId: null, clinica: null });
      validarContraComponente('Usuario', data);
    });

    it('del ADMIN_CLINICA: `clinica` con los 7 campos documentados', async () => {
      const res = await pedir('get', '/api/auth/me', esc.usuarios.adminA);

      const { data } = conforme('GET', '/auth/me', res, 200);
      expect(Object.keys(data.clinica).sort()).toEqual(
        ['colorPrimario', 'colorSecundario', 'estado', 'id', 'logoUrl', 'nombre', 'slug']
      );
      expect(data.clinica.id).toBe(esc.clinicas.A.id);
    });

    it('401 TOKEN_INVALIDO sin token (respuesta común referenciada por $ref)', async () => {
      const res = await pedir('get', '/api/auth/me');

      expect(conforme('GET', '/auth/me', res, 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('401 USUARIO_INACTIVO con el token de un usuario desactivado (en authenticate es 401, no 403)', async () => {
      const res = await pedir('get', '/api/auth/me', esc.usuarios.vetAInactivo);

      expect(conforme('GET', '/auth/me', res, 401).error.code).toBe('USUARIO_INACTIVO');
    });

    it('403 CLINICA_SUSPENDIDA con el token de personal de una clínica suspendida', async () => {
      const res = await pedir('get', '/api/auth/me', esc.usuarios.adminS);

      expect(conforme('GET', '/auth/me', res, 403).error.code).toBe('CLINICA_SUSPENDIDA');
    });
  });

  describe('PATCH /auth/password', () => {
    const NUEVA = 'NuevaClave2030';
    const cambiar = (quien, body) => pedir('patch', '/api/auth/password', quien, body);
    const validos = { passwordActual: PASSWORD, passwordNueva: NUEVA };

    it.each([
      ['superAdmin', 'SUPER_ADMIN'],
      ['adminA', 'ADMIN_CLINICA'],
      ['vetA1', 'VETERINARIO'],
      ['cliente1', 'CLIENTE'],
    ])('200 de %s (%s: cualquier rol autenticado): `Usuario` actualizado, sin password, y el login con la nueva funciona', async (clave, rol) => {
      const res = await cambiar(esc.usuarios[clave], validos);

      const cuerpo = conforme('PATCH', '/auth/password', res, 200);
      expect(cuerpo.message).toBe('Contraseña actualizada');
      expect(cuerpo.data).toMatchObject({ id: esc.usuarios[clave].id, email: EMAILS[clave], rol });
      validarContraComponente('Usuario', cuerpo.data);
      expect('password' in cuerpo.data).toBe(false);
      noFiltraPassword(res);

      const nueva = await pedir('post', '/api/auth/login', undefined, { email: EMAILS[clave], password: NUEVA });
      conforme('POST', '/auth/login', nueva, 200);
      const vieja = await pedir('post', '/api/auth/login', undefined, { email: EMAILS[clave], password: PASSWORD });
      expect(conforme('POST', '/auth/login', vieja, 401).error.code).toBe('CREDENCIALES_INVALIDAS');
    });

    it('400 VALIDATION_ERROR si la contraseña actual es incorrecta: ErrorValidacion con campo `passwordActual` (400 y no 401)', async () => {
      const res = await cambiar(esc.usuarios.cliente1, { passwordActual: 'Incorrecta99', passwordNueva: NUEVA });

      const cuerpo = conforme('PATCH', '/auth/password', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(cuerpo.error.code).toBe('VALIDATION_ERROR');
      expect(cuerpo.error.details).toEqual([{ campo: 'passwordActual', mensaje: 'La contraseña actual no es correcta' }]);
      // No se cambió nada: la contraseña de siempre sigue funcionando.
      conforme('POST', '/auth/login', await pedir('post', '/api/auth/login', undefined, { email: EMAILS.cliente1, password: PASSWORD }), 200);
    });

    it('400 VALIDATION_ERROR si la nueva es igual a la actual: ErrorValidacion con campo `passwordNueva`', async () => {
      const res = await cambiar(esc.usuarios.cliente1, { passwordActual: PASSWORD, passwordNueva: PASSWORD });

      const cuerpo = conforme('PATCH', '/auth/password', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(cuerpo.error.details).toEqual([{ campo: 'passwordNueva', mensaje: 'La nueva contraseña debe ser distinta de la actual' }]);
    });

    it.each([
      ['nueva de 7 caracteres', { passwordActual: PASSWORD, passwordNueva: '1234567' }, ['passwordNueva']],
      ['nueva de 73 caracteres', { passwordActual: PASSWORD, passwordNueva: 'x'.repeat(73) }, ['passwordNueva']],
      ['actual vacía', { passwordActual: '', passwordNueva: NUEVA }, ['passwordActual']],
      ['falta la nueva', { passwordActual: PASSWORD }, ['passwordNueva']],
      ['campo no permitido (.strict())', { ...validos, rol: 'SUPER_ADMIN' }, ['rol']],
    ])('400 VALIDATION_ERROR con %s: ErrorValidacion con campos %j', async (_nombre, body, esperados) => {
      const cuerpo = conforme('PATCH', '/auth/password', await cambiar(esc.usuarios.cliente1, body), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect([...new Set(campos(cuerpo))]).toEqual(esperados);
    });

    it('400 JSON_INVALIDO con un cuerpo que no es JSON y 413 PAYLOAD_DEMASIADO_GRANDE con más de 100 kb', async () => {
      const roto = await api()
        .patch('/api/auth/password')
        .set('Authorization', bearer(esc.usuarios.cliente1))
        .set('Content-Type', 'application/json')
        .send('{"passwordActual": ');
      expect(conforme('PATCH', '/auth/password', roto, 400).error.code).toBe('JSON_INVALIDO');

      const grande = await cambiar(esc.usuarios.cliente1, { passwordActual: 'x'.repeat(101 * 1024), passwordNueva: NUEVA });
      expect(conforme('PATCH', '/auth/password', grande, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it('401 TOKEN_INVALIDO sin token y 401 USUARIO_INACTIVO con el token de un usuario desactivado', async () => {
      expect(conforme('PATCH', '/auth/password', await cambiar(undefined, validos), 401).error.code).toBe('TOKEN_INVALIDO');

      const inactivo = await cambiar(esc.usuarios.vetAInactivo, validos);
      expect(conforme('PATCH', '/auth/password', inactivo, 401).error.code).toBe('USUARIO_INACTIVO');
    });

    it('403 CLINICA_SUSPENDIDA con el token de personal de una clínica suspendida', async () => {
      const res = await cambiar(esc.usuarios.adminS, validos);

      expect(conforme('PATCH', '/auth/password', res, 403).error.code).toBe('CLINICA_SUSPENDIDA');
    });
  });
});

// =================================================================================================
// Servicios
// =================================================================================================

describe('contrato: Servicios', () => {
  describe('GET /servicios/iconos', () => {
    it.each(['superAdmin', 'adminA', 'vetA1', 'cliente1'])('200 para %s (cualquier rol autenticado): la lista blanca ICONOS', async (clave) => {
      const res = await pedir('get', '/api/servicios/iconos', esc.usuarios[clave]);

      const { data } = conforme('GET', '/servicios/iconos', res, 200);
      expect(data).toEqual([...ICONOS]);
    });

    it('401 sin token', async () => {
      expect(conforme('GET', '/servicios/iconos', await pedir('get', '/api/servicios/iconos'), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('GET /servicios', () => {
    it('200 de adminA: los servicios de su clínica ordenados por nombre, con precio numérico', async () => {
      const res = await pedir('get', '/api/servicios', esc.usuarios.adminA);

      const { data } = conforme('GET', '/servicios', res, 200);
      expect(data.map((s) => s.nombre)).toEqual(['Cirugía', 'Consulta general', 'Vacunación']);
      expect(data.every((s) => typeof s.precio === 'number')).toBe(true);
      data.forEach((servicio) => sinCamposSinDocumentar('Servicio', servicio));
    });

    it('200 con ?activo=false (solo inactivos) y con ?activo=true', async () => {
      const inactivos = conforme('GET', '/servicios', await pedir('get', '/api/servicios?activo=false', esc.usuarios.vetA1), 200);
      expect(inactivos.data.map((s) => s.nombre)).toEqual(['Vacunación']);

      const activos = conforme('GET', '/servicios', await pedir('get', '/api/servicios?activo=true', esc.usuarios.adminA), 200);
      expect(activos.data.map((s) => s.nombre)).toEqual(['Cirugía', 'Consulta general']);
    });

    it('400 VALIDATION_ERROR con ?activo=quizas (ErrorValidacion con campo `activo`)', async () => {
      const cuerpo = conforme('GET', '/servicios', await pedir('get', '/api/servicios?activo=quizas', esc.usuarios.adminA), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['activo']);
    });

    it('403 ROL_NO_PERMITIDO para el CLIENTE y 403 CLINICA_SUSPENDIDA para el personal de la clínica suspendida', async () => {
      const rol = conforme('GET', '/servicios', await pedir('get', '/api/servicios', esc.usuarios.cliente1), 403);
      expect(rol.error.code).toBe('ROL_NO_PERMITIDO');

      const suspendida = conforme('GET', '/servicios', await pedir('get', '/api/servicios', esc.usuarios.adminS), 403);
      expect(suspendida.error.code).toBe('CLINICA_SUSPENDIDA');
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('GET', '/servicios', await pedir('get', '/api/servicios'), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('GET /servicios/{id}', () => {
    it('200: el servicio con todos los campos documentados', async () => {
      const res = await pedir('get', `/api/servicios/${esc.servicios.consultaA.id}`, esc.usuarios.vetA1);

      const { data } = conforme('GET', '/servicios/{id}', res, 200);
      expect(data).toMatchObject({ id: esc.servicios.consultaA.id, nombre: 'Consulta general', duracionMin: 30, precio: 60, activo: true });
    });

    it.each([
      ['un UUID que no existe', () => crypto.randomUUID()],
      ['un servicio de OTRA clínica (no se distingue)', () => esc.servicios.peluqueriaB.id],
    ])('404 SERVICIO_NO_ENCONTRADO con %s', async (_nombre, id) => {
      const res = await pedir('get', `/api/servicios/${id()}`, esc.usuarios.adminA);

      expect(conforme('GET', '/servicios/{id}', res, 404).error.code).toBe('SERVICIO_NO_ENCONTRADO');
    });

    it('400 VALIDATION_ERROR con un id que no es UUID', async () => {
      const cuerpo = conforme('GET', '/servicios/{id}', await pedir('get', '/api/servicios/no-es-uuid', esc.usuarios.adminA), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['id']);
    });
  });

  describe('POST /servicios', () => {
    const crear = (quien, body) => pedir('post', '/api/servicios', quien, body);

    it.each([
      [
        'con todos los campos',
        { nombre: 'Rayos X', descripcion: 'Radiografía digital', nombreIcono: 'Scan', duracionMin: 45, precio: 120.5, activo: false },
        { duracionMin: 45, precio: 120.5, activo: false },
      ],
      ['solo los obligatorios (valores por defecto)', { nombre: 'Desparasitación', nombreIcono: 'Pill' }, { duracionMin: 30, precio: null, descripcion: null, activo: true }],
    ])('201 %s', async (_nombre, body, esperado) => {
      const res = await crear(esc.usuarios.adminA, body);

      const { data } = conforme('POST', '/servicios', res, 201);
      expect(data).toMatchObject({ clinicaId: esc.clinicas.A.id, nombre: body.nombre, nombreIcono: body.nombreIcono, ...esperado });
      sinCamposSinDocumentar('Servicio', data);
    });

    it('409 SERVICIO_DUPLICADO con un nombre que solo cambia en mayúsculas', async () => {
      const res = await crear(esc.usuarios.adminA, { nombre: 'consulta GENERAL', nombreIcono: 'Stethoscope' });

      expect(conforme('POST', '/servicios', res, 409).error.code).toBe('SERVICIO_DUPLICADO');
    });

    it('400 con `clinicaId` en el body (.strict()): VALIDATION_ERROR con `details` por campo (ErrorValidacion)', async () => {
      const res = await crear(esc.usuarios.adminA, { nombre: 'Rayos X', nombreIcono: 'Scan', clinicaId: esc.clinicas.B.id });

      const cuerpo = conforme('POST', '/servicios', res, 400);
      expect(cuerpo.error.code).toBe('VALIDATION_ERROR');
      // El spec documenta este 400 con el schema general `Error` (también puede ser JSON_INVALIDO),
      // pero un VALIDATION_ERROR real siempre cumple además el schema estricto ErrorValidacion.
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(cuerpo.error.details).toEqual([{ campo: 'clinicaId', mensaje: 'Campos no permitidos: clinicaId' }]);
      expect(db.$tabla('servicio')).toHaveLength(4); // no se creó nada
    });

    it('400 VALIDATION_ERROR con varios campos inválidos (un `details` por campo)', async () => {
      const res = await crear(esc.usuarios.adminA, { nombre: 'X', nombreIcono: 'Unicornio', duracionMin: 7, precio: -1 });

      const cuerpo = conforme('POST', '/servicios', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo).sort()).toEqual(['duracionMin', 'nombre', 'nombreIcono', 'precio']);
    });

    it('400 JSON_INVALIDO con un cuerpo que no es JSON', async () => {
      const res = await api()
        .post('/api/servicios')
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'application/json')
        .send('{"nombre": ');

      expect(conforme('POST', '/servicios', res, 400).error.code).toBe('JSON_INVALIDO');
    });

    it('413 PAYLOAD_DEMASIADO_GRANDE con más de 100 kb (respuesta común por $ref)', async () => {
      const res = await crear(esc.usuarios.adminA, { nombre: 'Grande', nombreIcono: 'Dog', descripcion: 'x'.repeat(101 * 1024) });

      expect(conforme('POST', '/servicios', res, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it('403 ROL_NO_PERMITIDO para el VETERINARIO (solo el ADMIN_CLINICA escribe)', async () => {
      const res = await crear(esc.usuarios.vetA1, { nombre: 'Rayos X', nombreIcono: 'Scan' });

      expect(conforme('POST', '/servicios', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('PUT /servicios/{id}', () => {
    const reemplazar = (id, quien, body) => pedir('put', `/api/servicios/${id}`, quien, body);

    it('200: reemplazo completo (los opcionales omitidos quedan en null y duracionMin vuelve a 30)', async () => {
      const res = await reemplazar(esc.servicios.cirugiaA.id, esc.usuarios.adminA, { nombre: 'Cirugía mayor', nombreIcono: 'Bandage' });

      const { data } = conforme('PUT', '/servicios/{id}', res, 200);
      expect(data).toMatchObject({ id: esc.servicios.cirugiaA.id, nombre: 'Cirugía mayor', duracionMin: 30, precio: null, descripcion: null });
    });

    it('409 SERVICIO_DUPLICADO al renombrar con el nombre de otro servicio de la clínica', async () => {
      const res = await reemplazar(esc.servicios.cirugiaA.id, esc.usuarios.adminA, { nombre: 'consulta general', nombreIcono: 'Bandage' });

      expect(conforme('PUT', '/servicios/{id}', res, 409).error.code).toBe('SERVICIO_DUPLICADO');
    });

    it('400 con `activo` en el cuerpo (el PUT no lo admite): ErrorValidacion con campo `activo`', async () => {
      const res = await reemplazar(esc.servicios.cirugiaA.id, esc.usuarios.adminA, { nombre: 'Cirugía', nombreIcono: 'Bandage', activo: false });

      const cuerpo = conforme('PUT', '/servicios/{id}', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['activo']);
    });

    it('404 SERVICIO_NO_ENCONTRADO con un servicio de otra clínica', async () => {
      const res = await reemplazar(esc.servicios.peluqueriaB.id, esc.usuarios.adminA, { nombre: 'Peluquería', nombreIcono: 'Scissors' });

      expect(conforme('PUT', '/servicios/{id}', res, 404).error.code).toBe('SERVICIO_NO_ENCONTRADO');
    });
  });

  describe('PATCH /servicios/{id}/estado', () => {
    const cambiar = (id, quien, body) => pedir('patch', `/api/servicios/${id}/estado`, quien, body);

    it.each([
      [false, 'Servicio desactivado'],
      [true, 'Servicio activado'],
    ])('200 con activo=%s: el mensaje es "%s"', async (activo, mensaje) => {
      const id = activo ? esc.servicios.vacunaAInactiva.id : esc.servicios.consultaA.id;

      const cuerpo = conforme('PATCH', '/servicios/{id}/estado', await cambiar(id, esc.usuarios.adminA, { activo }), 200);

      expect(cuerpo.message).toBe(mensaje);
      expect(cuerpo.data).toMatchObject({ id, activo });
    });

    it('400 VALIDATION_ERROR con `activo` que no es booleano', async () => {
      const cuerpo = conforme('PATCH', '/servicios/{id}/estado', await cambiar(esc.servicios.consultaA.id, esc.usuarios.adminA, { activo: 'no' }), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['activo']);
    });

    it('404 SERVICIO_NO_ENCONTRADO con un UUID que no existe', async () => {
      const res = await cambiar(crypto.randomUUID(), esc.usuarios.adminA, { activo: true });

      expect(conforme('PATCH', '/servicios/{id}/estado', res, 404).error.code).toBe('SERVICIO_NO_ENCONTRADO');
    });
  });

  describe('DELETE /servicios/{id}', () => {
    const eliminar = (id, quien) => pedir('delete', `/api/servicios/${id}`, quien);

    it('204 sin cuerpo al eliminar vacunaAInactiva (el spec no declara `content`)', async () => {
      const res = await eliminar(esc.servicios.vacunaAInactiva.id, esc.usuarios.adminA);

      expect(conforme('DELETE', '/servicios/{id}', res, 204)).toEqual({});
      expect(res.text).toBe('');
      expect(spec.paths['/servicios/{id}'].delete.responses[204].content).toBeUndefined();
      expect(db.$tabla('servicio').map((s) => s.nombre).sort()).toEqual(['Cirugía', 'Consulta general', 'Peluquería']);
    });

    it('409 SERVICIO_CON_CITAS si el servicio ya se usó en una cita', async () => {
      citaDirecta();

      const res = await eliminar(esc.servicios.consultaA.id, esc.usuarios.adminA);

      expect(conforme('DELETE', '/servicios/{id}', res, 409).error.code).toBe('SERVICIO_CON_CITAS');
    });

    it('404 SERVICIO_NO_ENCONTRADO con un servicio de otra clínica', async () => {
      const res = await eliminar(esc.servicios.peluqueriaB.id, esc.usuarios.adminA);

      expect(conforme('DELETE', '/servicios/{id}', res, 404).error.code).toBe('SERVICIO_NO_ENCONTRADO');
    });
  });
});

// =================================================================================================
// Catálogo público
// =================================================================================================

describe('contrato: Catálogo público', () => {
  const catalogo = (clinicaId) => pedir('get', `/api/public/clinicas/${clinicaId}/servicios`);

  it('200 sin token: solo los servicios ACTIVOS y solo los 7 campos del catálogo (con etiqueta; sin clinicaId ni activo)', async () => {
    await db.servicio.updateMany({ where: { id: esc.servicios.cirugiaA.id }, data: { etiqueta: 'CIRUGIA' } });
    const res = await catalogo(esc.clinicas.A.id);

    const { data } = conforme('GET', '/public/clinicas/{clinicaId}/servicios', res, 200);
    expect(data.map((s) => s.nombre)).toEqual(['Cirugía', 'Consulta general']);
    for (const servicio of data) {
      expect(Object.keys(servicio).sort()).toEqual(['descripcion', 'duracionMin', 'etiqueta', 'id', 'nombre', 'nombreIcono', 'precio']);
    }
    expect(data.map((s) => s.etiqueta)).toEqual(['CIRUGIA', null]);
  });

  it('404 CLINICA_NO_ENCONTRADA con un UUID aleatorio', async () => {
    expect(conforme('GET', '/public/clinicas/{clinicaId}/servicios', await catalogo(crypto.randomUUID()), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
  });

  it('404 CLINICA_NO_ENCONTRADA también para una clínica SUSPENDIDA', async () => {
    expect(conforme('GET', '/public/clinicas/{clinicaId}/servicios', await catalogo(esc.clinicas.S.id), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
  });

  it('400 VALIDATION_ERROR con un clinicaId que no es UUID', async () => {
    const cuerpo = conforme('GET', '/public/clinicas/{clinicaId}/servicios', await catalogo('no-es-uuid'), 400);

    validarContraComponente('ErrorValidacion', cuerpo);
    expect(campos(cuerpo)).toEqual(['clinicaId']);
  });
});

// =================================================================================================
// Catálogo público: clínicas (slug, veterinarios y cercanas)
// =================================================================================================

describe('contrato: Catálogo público de clínicas', () => {
  const CAMPOS_PUBLICOS = ['colorPrimario', 'colorSecundario', 'direccion', 'id', 'logoArchivoUrl', 'logoUrl', 'nombre', 'plantilla', 'slug', 'telefono'];
  const CAMPOS_FICHA = [...CAMPOS_PUBLICOS, 'especialidades'].sort();
  const LIMA = 'lat=-12.1219&lng=-77.0297'; // las coordenadas de la clínica A del escenario
  const LIMA_CENTRO = 'lat=-12.0464&lng=-77.0428';
  const cercanas = (consulta = '') => pedir('get', `/api/public/clinicas/cercanas${consulta ? `?${consulta}` : ''}`);

  describe('GET /public/clinicas/{slug}', () => {
    const porSlug = (slug) => pedir('get', `/api/public/clinicas/${slug}`);

    it('200 sin token: los 10 campos públicos + especialidades (sin estado, coordenadas ni fechas)', async () => {
      crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });
      crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });

      const res = await porSlug(esc.clinicas.A.slug);

      const { data } = conforme('GET', '/public/clinicas/{slug}', res, 200);
      expect(Object.keys(data).sort()).toEqual(CAMPOS_FICHA);
      expect(data).toMatchObject({ id: esc.clinicas.A.id, nombre: 'Clínica Norte', slug: 'clinica-norte', colorPrimario: '#0F766E' });
      expect(data.especialidades).toEqual(['DERMATOLOGIA', 'CIRUGIA']);
      sinCamposSinDocumentar('ClinicaFicha', data);
    });

    it('200 con el slug en mayúsculas (se normaliza antes de buscar)', async () => {
      const { data } = conforme('GET', '/public/clinicas/{slug}', await porSlug('CLINICA-NORTE'), 200);

      expect(data.id).toBe(esc.clinicas.A.id);
    });

    it.each([
      ['una clínica SUSPENDIDA', () => esc.clinicas.S.slug],
      ['un slug válido que no existe', () => 'no-existe'],
      ['un UUID (cumple el formato de slug) que no existe', () => crypto.randomUUID()],
      ['`mia` (identificador reservado, no es un slug)', () => 'mia'],
    ])('404 CLINICA_NO_ENCONTRADA con %s', async (_nombre, slug) => {
      const res = await porSlug(slug());

      expect(conforme('GET', '/public/clinicas/{slug}', res, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });

    it('400 VALIDATION_ERROR con un slug de formato inválido (`a_b`): ErrorValidacion con campo `slug`', async () => {
      const cuerpo = conforme('GET', '/public/clinicas/{slug}', await porSlug('a_b'), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['slug']);
    });
  });

  describe('GET /public/clinicas/{clinicaId}/veterinarios', () => {
    const veterinarios = (clinicaId) => pedir('get', `/api/public/clinicas/${clinicaId}/veterinarios`);

    it('200 sin token: solo los veterinarios ACTIVOS (sin el inactivo ni el admin), ordenados, con `id` y `nombre`', async () => {
      const res = await veterinarios(esc.clinicas.A.id);

      const { data } = conforme('GET', '/public/clinicas/{clinicaId}/veterinarios', res, 200);
      expect(data).toEqual([
        { id: esc.usuarios.vetA1.id, nombre: 'Vet A1' },
        { id: esc.usuarios.vetA2.id, nombre: 'Vet A2' },
      ]);
      data.forEach((vet) => sinCamposSinDocumentar('VeterinarioPublico', vet));
      expect(res.text).not.toContain(EMAILS.vetA1);
    });

    it('200 con `data` vacío si la clínica no tiene veterinarios (no es un error)', async () => {
      const sinVets = crearClinica(db, { nombre: 'Clínica Vacía', slug: 'clinica-vacia' });

      const { data } = conforme('GET', '/public/clinicas/{clinicaId}/veterinarios', await veterinarios(sinVets.id), 200);

      expect(data).toEqual([]);
    });

    it.each([
      ['una clínica SUSPENDIDA', () => esc.clinicas.S.id],
      ['un UUID que no existe', () => crypto.randomUUID()],
    ])('404 CLINICA_NO_ENCONTRADA con %s', async (_nombre, id) => {
      const res = await veterinarios(id());

      expect(conforme('GET', '/public/clinicas/{clinicaId}/veterinarios', res, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });

    it('400 VALIDATION_ERROR con un clinicaId que no es UUID', async () => {
      const cuerpo = conforme('GET', '/public/clinicas/{clinicaId}/veterinarios', await veterinarios('no-es-uuid'), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['clinicaId']);
    });
  });

  describe('GET /public/clinicas/{clinicaId}/logo', () => {
    const logo = (clinicaId) => api().get(`/api/public/clinicas/${clinicaId}/logo`);
    const conLogo = async (clinica, contenido = PNG_VALIDO, mime = 'image/png') => {
      const clave = await obtenerAlmacen().guardar({ contenido, mime, carpeta: 'logos' });
      await db.clinica.updateMany({ where: { id: clinica.id }, data: { logoClave: clave } });
    };

    it('200 sin token: imagen binaria (validada por Content-Type, bytes y cabeceras documentadas)', async () => {
      await conLogo(esc.clinicas.A);

      const res = await logo(esc.clinicas.A.id);

      conforme('GET', '/public/clinicas/{clinicaId}/logo', res, 200);
      expect(res.body.equals(PNG_VALIDO)).toBe(true);
    });

    it('200 con un JPEG: el Content-Type es el real y también cumple el contrato', async () => {
      await conLogo(esc.clinicas.A, JPEG_VALIDO, 'image/jpeg');

      const res = await logo(esc.clinicas.A.id);

      conforme('GET', '/public/clinicas/{clinicaId}/logo', res, 200);
      expect(res.headers['content-type']).toBe('image/jpeg');
    });

    it.each([
      [
        'una clínica SUSPENDIDA con logo',
        async () => {
          await conLogo(esc.clinicas.S);
          return esc.clinicas.S.id;
        },
      ],
      ['una clínica sin logo', async () => esc.clinicas.A.id],
      ['un UUID que no existe', async () => crypto.randomUUID()],
    ])('404 LOGO_NO_ENCONTRADO con %s', async (_nombre, preparar) => {
      const id = await preparar();

      const res = await logo(id);

      expect(conforme('GET', '/public/clinicas/{clinicaId}/logo', res, 404).error.code).toBe('LOGO_NO_ENCONTRADO');
    });

    it('400 VALIDATION_ERROR con un clinicaId que no es UUID', async () => {
      const cuerpo = conforme('GET', '/public/clinicas/{clinicaId}/logo', await logo('no-es-uuid'), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['clinicaId']);
    });
  });

  describe('GET /public/clinicas/cercanas', () => {
    it('200 sin token desde Lima: solo la clínica A (ni la suspendida ni la de Cusco), a 0 km y con `meta`', async () => {
      const res = await cercanas(LIMA);

      const cuerpo = conforme('GET', '/public/clinicas/cercanas', res, 200);
      expect(cuerpo.data.map((c) => c.id)).toEqual([esc.clinicas.A.id]);
      expect(cuerpo.data[0]).toMatchObject({ slug: 'clinica-norte', latitud: -12.1219, longitud: -77.0297, distanciaKm: 0 });
      expect(cuerpo.meta).toEqual({ total: 1, radioKm: 10, limite: 50 }); // radioKm 10 por defecto
      cuerpo.data.forEach((c) => sinCamposSinDocumentar('ClinicaCercana', c));
      expect(Object.keys(cuerpo.data[0]).sort()).toEqual([...CAMPOS_PUBLICOS, 'distanciaKm', 'latitud', 'longitud'].sort());
    });

    it('200 con `radioKm`, `icono` y distancia con 2 decimales: Lima centro queda a 8-9 km de la clínica A', async () => {
      const cuerpo = conforme('GET', '/public/clinicas/cercanas', await cercanas(`${LIMA_CENTRO}&radioKm=10&icono=Stethoscope`), 200);

      expect(cuerpo.data.map((c) => c.id)).toEqual([esc.clinicas.A.id]);
      expect(cuerpo.data[0].distanciaKm).toBeGreaterThan(8);
      expect(cuerpo.data[0].distanciaKm).toBeLessThan(9);
      expect(Math.round(cuerpo.data[0].distanciaKm * 100) / 100).toBe(cuerpo.data[0].distanciaKm);
      expect(cuerpo.meta).toEqual({ total: 1, radioKm: 10, limite: 50 });
    });

    it('200 con la lista vacía (no es un error): radio corto o un icono que ninguna clínica activa ofrece', async () => {
      const corto = conforme('GET', '/public/clinicas/cercanas', await cercanas(`${LIMA_CENTRO}&radioKm=5`), 200);
      expect(corto.data).toEqual([]);
      expect(corto.meta).toEqual({ total: 0, radioKm: 5, limite: 50 });

      // El servicio "Vacunación" (Syringe) de la clínica A está inactivo: no cuenta.
      const inactivo = conforme('GET', '/public/clinicas/cercanas', await cercanas(`${LIMA}&icono=Syringe`), 200);
      expect(inactivo.data).toEqual([]);
      expect(inactivo.meta.total).toBe(0);
    });

    it('200 desde Cusco: encuentra a la clínica B a ~2 km (las coordenadas son números, no texto)', async () => {
      const cuerpo = conforme('GET', '/public/clinicas/cercanas', await cercanas('lat=-13.5167&lng=-71.9788'), 200);

      expect(cuerpo.data.map((c) => c.id)).toEqual([esc.clinicas.B.id]);
      expect(typeof cuerpo.data[0].latitud).toBe('number');
      expect(typeof cuerpo.data[0].longitud).toBe('number');
      expect(cuerpo.data[0].distanciaKm).toBeGreaterThan(1.8);
      expect(cuerpo.data[0].distanciaKm).toBeLessThan(2.4);
    });

    it.each([
      ['sin parámetros', '', ['lat', 'lng']],
      ['lat vacío (`lat=`)', 'lat=&lng=-77.0297', ['lat']],
      ['lat no numérico (`lat=abc`)', 'lat=abc&lng=-77.0297', ['lat']],
      ['lat fuera de rango (91)', 'lat=91&lng=-77.0297', ['lat']],
      ['lng fuera de rango (-181)', 'lat=-12.1&lng=-181', ['lng']],
      ['radioKm por encima del máximo (51)', `${LIMA}&radioKm=51`, ['radioKm']],
      ['radioKm por debajo del mínimo (0)', `${LIMA}&radioKm=0`, ['radioKm']],
      ['icono que no es de la lista blanca', `${LIMA}&icono=Unicornio`, ['icono']],
    ])('400 VALIDATION_ERROR %s: ErrorValidacion con los campos %j', async (_nombre, consulta, esperados) => {
      const cuerpo = conforme('GET', '/public/clinicas/cercanas', await cercanas(consulta), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo).sort()).toEqual(esperados);
    });

    it('503 BASE_DE_DATOS_NO_DISPONIBLE si Prisma no puede conectar (respuesta común por $ref)', async () => {
      silenciarConsola();
      db.$failNext('clinica', 'findMany', errorInicializacion('no se puede conectar'));

      const res = await cercanas(LIMA);

      expect(conforme('GET', '/public/clinicas/cercanas', res, 503).error.code).toBe('BASE_DE_DATOS_NO_DISPONIBLE');
    });
  });

  describe('GET /public/clinicas/buscar', () => {
    const buscar = (consulta) => pedir('get', `/api/public/clinicas/buscar?${consulta}`);
    const texto = (valor) => `q=${encodeURIComponent(valor)}`;

    beforeEach(() => {
      crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
      crearServicio(db, esc.clinicas.B.id, { nombre: 'Rayos X', etiqueta: 'IMAGENES' });
    });

    it('200 sin token con texto natural: se entiende DERMATOLOGIA y la clínica trae «Se especializa en»', async () => {
      const cuerpo = conforme('GET', '/public/clinicas/buscar', await buscar(texto('mi perro se rasca mucho')), 200);

      expect(cuerpo.data.map((c) => c.slug)).toEqual(['clinica-norte']);
      expect(cuerpo.data[0].coincidencias).toEqual([{ tipo: 'ESPECIALIDAD', etiqueta: 'DERMATOLOGIA', texto: 'Se especializa en Dermatología' }]);
      expect(cuerpo.data[0]).toMatchObject({ distanciaKm: null, relevancia: 3 });
      expect(cuerpo.meta).toEqual({ total: 1, limite: 50, interpretacion: [{ clave: 'DERMATOLOGIA', nombre: 'Dermatología' }], sinInterpretacion: false });
      cuerpo.data.forEach((clinica) => sinCamposSinDocumentar('ClinicaBusqueda', clinica));
    });

    it('200 con un chip de servicio y ubicación: «Ofrece el servicio» y distanciaKm numérica', async () => {
      const cuerpo = conforme('GET', '/public/clinicas/buscar', await buscar('etiquetas=IMAGENES&lat=-13.5319&lng=-71.9675&radioKm=5'), 200);

      expect(cuerpo.data).toHaveLength(1);
      expect(cuerpo.data[0].coincidencias[0]).toMatchObject({ tipo: 'SERVICIO', etiqueta: 'IMAGENES', texto: 'Ofrece el servicio Rayos X' });
      expect(typeof cuerpo.data[0].distanciaKm).toBe('number');
      for (const clinica of cuerpo.data) {
        expect(clinica).not.toHaveProperty('latitud');
        expect(clinica).not.toHaveProperty('estado');
      }
    });

    it('200 con data vacío y sinInterpretacion cuando no se entiende nada (no es un error)', async () => {
      const cuerpo = conforme('GET', '/public/clinicas/buscar', await buscar(texto('quiero comprar una bicicleta')), 200);

      expect(cuerpo.data).toEqual([]);
      expect(cuerpo.meta).toEqual({ total: 0, limite: 50, interpretacion: [], sinInterpretacion: true });
    });

    it.each([
      ['sin q ni etiquetas', '', ['q']],
      ['una etiqueta desconocida', 'etiquetas=NO_EXISTE', ['etiquetas']],
      ['lat sin lng', `${texto('piel')}&lat=-12.1`, ['lng']],
      ['un parámetro desconocido', `${texto('piel')}&clinicaId=x`, ['clinicaId']],
    ])('400 VALIDATION_ERROR %s', async (_nombre, consulta, esperados) => {
      const cuerpo = conforme('GET', '/public/clinicas/buscar', await buscar(consulta), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(esperados);
    });

    it('503 BASE_DE_DATOS_NO_DISPONIBLE si Prisma no puede conectar', async () => {
      silenciarConsola();
      db.$failNext('clinica', 'findMany', errorInicializacion('no se puede conectar'));

      const res = await buscar(texto('piel'));

      expect(conforme('GET', '/public/clinicas/buscar', res, 503).error.code).toBe('BASE_DE_DATOS_NO_DISPONIBLE');
    });
  });

  describe('GET /public/etiquetas', () => {
    it('200 sin token: el catálogo [{clave, nombre, icono}] sin raíces ni frases', async () => {
      const res = await pedir('get', '/api/public/etiquetas');

      const { data } = conforme('GET', '/public/etiquetas', res, 200);
      expect(data).toHaveLength(18);
      for (const etiqueta of data) expect(Object.keys(etiqueta).sort()).toEqual(['clave', 'icono', 'nombre']);
      expect(res.text).not.toContain('raices');
      expect(res.text).not.toContain('frases');
    });

    it('500 ERROR_INTERNO si el servicio falla (respuesta común por $ref)', async () => {
      silenciarConsola();
      jest.spyOn(clinicaService, 'listarEtiquetas').mockImplementationOnce(() => {
        throw new Error('boom');
      });

      const res = await pedir('get', '/api/public/etiquetas');

      expect(conforme('GET', '/public/etiquetas', res, 500).error.code).toBe('ERROR_INTERNO');
    });
  });
});

// =================================================================================================
// Mascotas
// =================================================================================================

describe('contrato: Mascotas', () => {
  const CAMPOS_MASCOTA = ['createdAt', 'especie', 'fechaNacimiento', 'id', 'nombre', 'raza', 'updatedAt', 'usuarioId'];
  const nueva = { nombre: 'Luna', especie: 'Gato', raza: 'Siamés', fechaNacimiento: '2023-08-02' };
  // Varias reglas de un mismo campo (p. ej. fecha inexistente Y futura) pueden repetir el `campo` en `details`.
  const camposUnicos = (cuerpoError) => [...new Set(campos(cuerpoError))];

  describe('POST /mascotas', () => {
    const crear = (quien, body) => pedir('post', '/api/mascotas', quien, body);

    it('201 de cliente1 con todos los campos: el dueño sale del token y la fecha es solo `YYYY-MM-DD`', async () => {
      const res = await crear(esc.usuarios.cliente1, nueva);

      const { data } = conforme('POST', '/mascotas', res, 201);
      expect(data).toMatchObject({ ...nueva, usuarioId: esc.usuarios.cliente1.id });
      expect(Object.keys(data).sort()).toEqual(CAMPOS_MASCOTA);
      sinCamposSinDocumentar('Mascota', data);
      expect(db.$tabla('mascota')).toHaveLength(4);
    });

    it('201 solo con los obligatorios: `raza` y `fechaNacimiento` son null', async () => {
      const res = await crear(esc.usuarios.cliente2, { nombre: 'Michi 2', especie: 'Gato' });

      const { data } = conforme('POST', '/mascotas', res, 201);
      expect(data).toMatchObject({ usuarioId: esc.usuarios.cliente2.id, raza: null, fechaNacimiento: null });
    });

    it.each([
      ['fechaNacimiento futura (el reloj está en 2030-01-14)', { fechaNacimiento: '2030-01-15' }, 'fechaNacimiento'],
      ['fechaNacimiento que no existe (31 de febrero)', { fechaNacimiento: '2030-02-31' }, 'fechaNacimiento'],
      ['usuarioId en el cuerpo (.strict(): el dueño sale del token)', { usuarioId: crypto.randomUUID() }, 'usuarioId'],
      ['nombre vacío', { nombre: '' }, 'nombre'],
      ['especie de 41 caracteres', { especie: 'x'.repeat(41) }, 'especie'],
    ])('400 VALIDATION_ERROR con %s: ErrorValidacion con campo `%s`', async (_nombre, extra, campo) => {
      const res = await crear(esc.usuarios.cliente1, { ...nueva, ...extra });

      const cuerpo = conforme('POST', '/mascotas', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(camposUnicos(cuerpo)).toEqual([campo]);
      expect(db.$tabla('mascota')).toHaveLength(3); // no se creó nada
    });

    it('400 JSON_INVALIDO con un cuerpo que no es JSON', async () => {
      const res = await api()
        .post('/api/mascotas')
        .set('Authorization', bearer(esc.usuarios.cliente1))
        .set('Content-Type', 'application/json')
        .send('{"nombre": ');

      expect(conforme('POST', '/mascotas', res, 400).error.code).toBe('JSON_INVALIDO');
    });

    it('413 PAYLOAD_DEMASIADO_GRANDE con más de 100 kb', async () => {
      const res = await crear(esc.usuarios.cliente1, { ...nueva, raza: 'x'.repeat(101 * 1024) });

      expect(conforme('POST', '/mascotas', res, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it.each(['superAdmin', 'adminA', 'vetA1'])('403 ROL_NO_PERMITIDO para %s (solo el CLIENTE tiene mascotas)', async (quien) => {
      const res = await crear(esc.usuarios[quien], nueva);

      expect(conforme('POST', '/mascotas', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('POST', '/mascotas', await crear(undefined, nueva), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('GET /mascotas', () => {
    it('200 de cliente1: solo SUS mascotas, ordenadas por nombre', async () => {
      crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Atila', especie: 'Perro' });

      const res = await pedir('get', '/api/mascotas', esc.usuarios.cliente1);

      const { data } = conforme('GET', '/mascotas', res, 200);
      expect(data.map((m) => m.nombre)).toEqual(['Atila', 'Firulais']);
      expect(data.every((m) => m.usuarioId === esc.usuarios.cliente1.id)).toBe(true);
      data.forEach((mascota) => sinCamposSinDocumentar('Mascota', mascota));
    });

    it('200 con `data` vacío para un cliente sin mascotas', async () => {
      const sinMascotas = crearUsuario(db, 'CLIENTE', { nombre: 'Cliente Nuevo' });

      const res = await pedir('get', '/api/mascotas', sinMascotas);

      expect(conforme('GET', '/mascotas', res, 200).data).toEqual([]);
    });

    it.each(['superAdmin', 'adminA', 'vetA1'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      const res = await pedir('get', '/api/mascotas', esc.usuarios[quien]);

      expect(conforme('GET', '/mascotas', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('401 sin token y 401 USUARIO_INACTIVO con un cliente desactivado', async () => {
      expect(conforme('GET', '/mascotas', await pedir('get', '/api/mascotas'), 401).error.code).toBe('TOKEN_INVALIDO');

      const inactivo = await pedir('get', '/api/mascotas', esc.usuarios.clienteInactivo);
      expect(conforme('GET', '/mascotas', inactivo, 401).error.code).toBe('USUARIO_INACTIVO');
    });

    it('500 ERROR_INTERNO ante un fallo inesperado (sin filtrar el mensaje)', async () => {
      silenciarConsola();
      db.$failNext('mascota', 'findMany', new Error('boom'));

      const res = await pedir('get', '/api/mascotas', esc.usuarios.cliente1);

      expect(conforme('GET', '/mascotas', res, 500).error.code).toBe('ERROR_INTERNO');
      expect(res.text).not.toContain('boom');
    });
  });

  describe('GET /mascotas/{id}', () => {
    const obtener = (id, quien) => pedir('get', `/api/mascotas/${id}`, quien);

    it('200 del dueño (cliente1) con la ficha completa', async () => {
      const { data } = conforme('GET', '/mascotas/{id}', await obtener(esc.mascotas.firulais.id, esc.usuarios.cliente1), 200);

      expect(data).toMatchObject({ id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro', raza: 'Mestizo', fechaNacimiento: null });
      sinCamposSinDocumentar('Mascota', data);
    });

    it.each(['adminA', 'vetA2'])('200 de %s (personal) si la mascota tiene alguna cita en su clínica', async (quien) => {
      citaDirecta();

      const { data } = conforme('GET', '/mascotas/{id}', await obtener(esc.mascotas.firulais.id, esc.usuarios[quien]), 200);

      expect(data.id).toBe(esc.mascotas.firulais.id);
    });

    it.each([
      ['otro cliente (la mascota es de cliente1)', 'cliente2', () => esc.mascotas.firulais.id],
      ['personal de OTRA clínica (la cita es en A)', 'adminB', () => esc.mascotas.firulais.id],
      ['un UUID que no existe', 'cliente1', () => crypto.randomUUID()],
    ])('404 MASCOTA_NO_ENCONTRADA para %s (no se distingue de que no exista)', async (_nombre, quien, id) => {
      citaDirecta();

      const res = await obtener(id(), esc.usuarios[quien]);

      expect(conforme('GET', '/mascotas/{id}', res, 404).error.code).toBe('MASCOTA_NO_ENCONTRADA');
    });

    it('404 MASCOTA_NO_ENCONTRADA para el personal si la mascota NO tiene citas en su clínica', async () => {
      const res = await obtener(esc.mascotas.firulais.id, esc.usuarios.adminA);

      expect(conforme('GET', '/mascotas/{id}', res, 404).error.code).toBe('MASCOTA_NO_ENCONTRADA');
    });

    it('403 ROL_NO_PERMITIDO para el SUPER_ADMIN y 403 CLINICA_SUSPENDIDA para el personal de una clínica suspendida', async () => {
      const rol = conforme('GET', '/mascotas/{id}', await obtener(esc.mascotas.firulais.id, esc.usuarios.superAdmin), 403);
      expect(rol.error.code).toBe('ROL_NO_PERMITIDO');

      const suspendida = conforme('GET', '/mascotas/{id}', await obtener(esc.mascotas.firulais.id, esc.usuarios.adminS), 403);
      expect(suspendida.error.code).toBe('CLINICA_SUSPENDIDA');
    });

    it('400 VALIDATION_ERROR con un id que no es UUID y 401 sin token', async () => {
      const invalido = conforme('GET', '/mascotas/{id}', await obtener('no-es-uuid', esc.usuarios.cliente1), 400);
      validarContraComponente('ErrorValidacion', invalido);
      expect(campos(invalido)).toEqual(['id']);

      expect(conforme('GET', '/mascotas/{id}', await obtener(esc.mascotas.firulais.id), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('PUT /mascotas/{id}', () => {
    const reemplazar = (id, quien, body) => pedir('put', `/api/mascotas/${id}`, quien, body);

    it('200: reemplazo completo (la `raza` y la fecha omitidas quedan en null)', async () => {
      const res = await reemplazar(esc.mascotas.firulais.id, esc.usuarios.cliente1, { nombre: 'Firulais II', especie: 'Perro' });

      const { data } = conforme('PUT', '/mascotas/{id}', res, 200);
      expect(data).toMatchObject({ id: esc.mascotas.firulais.id, nombre: 'Firulais II', raza: null, fechaNacimiento: null });
      sinCamposSinDocumentar('Mascota', data);
    });

    it('200 con todos los campos (la fecha se devuelve como `YYYY-MM-DD`)', async () => {
      const cuerpo = { nombre: 'Firulais', especie: 'Perro', raza: 'Labrador mestizo', fechaNacimiento: '2021-03-15' };

      const { data } = conforme('PUT', '/mascotas/{id}', await reemplazar(esc.mascotas.firulais.id, esc.usuarios.cliente1, cuerpo), 200);

      expect(data).toMatchObject({ raza: 'Labrador mestizo', fechaNacimiento: '2021-03-15' });
    });

    it('404 MASCOTA_NO_ENCONTRADA con la mascota de otro cliente (y no se modifica)', async () => {
      const res = await reemplazar(esc.mascotas.firulais.id, esc.usuarios.cliente2, { nombre: 'Robada', especie: 'Perro' });

      expect(conforme('PUT', '/mascotas/{id}', res, 404).error.code).toBe('MASCOTA_NO_ENCONTRADA');
      expect(db.$tabla('mascota').find((m) => m.id === esc.mascotas.firulais.id).nombre).toBe('Firulais');
    });

    it('400 VALIDATION_ERROR con una fecha futura y con `usuarioId` en el cuerpo', async () => {
      const futura = await reemplazar(esc.mascotas.firulais.id, esc.usuarios.cliente1, { ...nueva, fechaNacimiento: '2030-01-15' });
      const cuerpoFutura = conforme('PUT', '/mascotas/{id}', futura, 400);
      validarContraComponente('ErrorValidacion', cuerpoFutura);
      expect(camposUnicos(cuerpoFutura)).toEqual(['fechaNacimiento']);

      const extra = await reemplazar(esc.mascotas.firulais.id, esc.usuarios.cliente1, { ...nueva, usuarioId: esc.usuarios.cliente2.id });
      expect(campos(conforme('PUT', '/mascotas/{id}', extra, 400))).toEqual(['usuarioId']);
    });

    it('413 PAYLOAD_DEMASIADO_GRANDE con más de 100 kb', async () => {
      const res = await reemplazar(esc.mascotas.firulais.id, esc.usuarios.cliente1, { ...nueva, raza: 'x'.repeat(101 * 1024) });

      expect(conforme('PUT', '/mascotas/{id}', res, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it.each(['superAdmin', 'adminA', 'vetA1'])('403 ROL_NO_PERMITIDO para %s (el personal solo LEE mascotas)', async (quien) => {
      const res = await reemplazar(esc.mascotas.firulais.id, esc.usuarios[quien], nueva);

      expect(conforme('PUT', '/mascotas/{id}', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('DELETE /mascotas/{id}', () => {
    const eliminar = (id, quien) => pedir('delete', `/api/mascotas/${id}`, quien);

    it('204 sin cuerpo al borrar una mascota sin citas (el spec no declara `content`)', async () => {
      const res = await eliminar(esc.mascotas.firulais.id, esc.usuarios.cliente1);

      expect(conforme('DELETE', '/mascotas/{id}', res, 204)).toEqual({});
      expect(res.text).toBe('');
      expect(spec.paths['/mascotas/{id}'].delete.responses[204].content).toBeUndefined();
      expect(db.$tabla('mascota').map((m) => m.nombre).sort()).toEqual(['Michi', 'RaraAvis']);
    });

    it('409 MASCOTA_CON_CITAS si la mascota ya tuvo una cita (no se borra)', async () => {
      citaDirecta();

      const res = await eliminar(esc.mascotas.firulais.id, esc.usuarios.cliente1);

      expect(conforme('DELETE', '/mascotas/{id}', res, 409).error.code).toBe('MASCOTA_CON_CITAS');
      expect(db.$tabla('mascota')).toHaveLength(3);
    });

    it.each([
      ['la mascota de otro cliente', 'cliente2', () => esc.mascotas.firulais.id],
      ['un UUID que no existe', 'cliente1', () => crypto.randomUUID()],
    ])('404 MASCOTA_NO_ENCONTRADA con %s (y la tabla queda intacta)', async (_nombre, quien, id) => {
      const res = await eliminar(id(), esc.usuarios[quien]);

      expect(conforme('DELETE', '/mascotas/{id}', res, 404).error.code).toBe('MASCOTA_NO_ENCONTRADA');
      expect(db.$tabla('mascota')).toHaveLength(3);
    });

    it('400 VALIDATION_ERROR con un id que no es UUID', async () => {
      const cuerpo = conforme('DELETE', '/mascotas/{id}', await eliminar('no-es-uuid', esc.usuarios.cliente1), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['id']);
    });

    it.each(['superAdmin', 'adminA', 'vetA1'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      const res = await eliminar(esc.mascotas.firulais.id, esc.usuarios[quien]);

      expect(conforme('DELETE', '/mascotas/{id}', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });
});

// =================================================================================================
// Clínicas (personal y administración)
// =================================================================================================

describe('contrato: Clínicas', () => {
  const CAMPOS_CLINICA = [
    'colorPrimario', 'colorSecundario', 'createdAt', 'direccion', 'estado', 'id', 'latitud', 'logoArchivoUrl', 'logoUrl', 'longitud', 'nombre', 'plantilla', 'slug', 'telefono', 'updatedAt',
  ];
  const CAMPOS_MIA = [...CAMPOS_CLINICA, 'especialidades'].sort();

  // Cuerpo válido de POST /api/clinicas (sin slug: se genera del nombre -> 'clinica-veterinaria-misti').
  const cuerpoClinica = (over = {}) => ({
    nombre: 'Clínica Veterinaria Misti',
    direccion: 'Av. Ejército 710, Yanahuara, Arequipa',
    telefono: '+51 54 255 880',
    latitud: -16.3989,
    longitud: -71.535,
    adminNombre: 'Lucero Cáceres',
    adminEmail: 'admin.misti@vetsaas.test',
    adminPassword: 'Demo1234',
    adminTelefono: '+51 954 321 876',
    ...over,
  });

  describe('GET /clinicas/mia', () => {
    const mia = (quien) => pedir('get', '/api/clinicas/mia', quien);

    it.each(['adminA', 'vetA1'])('200 de %s: la clínica A completa, con coordenadas numéricas, los 13 campos y las especialidades', async (quien) => {
      crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CARDIOLOGIA' });
      const res = await mia(esc.usuarios[quien]);

      const { data } = conforme('GET', '/clinicas/mia', res, 200);
      expect(data).toMatchObject({ id: esc.clinicas.A.id, slug: 'clinica-norte', estado: 'ACTIVA', latitud: -12.1219, longitud: -77.0297 });
      expect(Object.keys(data).sort()).toEqual(CAMPOS_MIA);
      expect(data.especialidades).toEqual(['CARDIOLOGIA']);
      sinCamposSinDocumentar('ClinicaMia', data);
    });

    it('cada personal ve SU clínica (adminB ve B, no A)', async () => {
      const { data } = conforme('GET', '/clinicas/mia', await mia(esc.usuarios.adminB), 200);

      expect(data.id).toBe(esc.clinicas.B.id);
    });

    it.each(['cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      expect(conforme('GET', '/clinicas/mia', await mia(esc.usuarios[quien]), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('403 CLINICA_SUSPENDIDA con el personal de una clínica suspendida', async () => {
      expect(conforme('GET', '/clinicas/mia', await mia(esc.usuarios.adminS), 403).error.code).toBe('CLINICA_SUSPENDIDA');
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('GET', '/clinicas/mia', await mia(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('404 CLINICA_NO_ENCONTRADA si la clínica del token ya no existe (solo ante datos inconsistentes)', async () => {
      jest.spyOn(db.clinica, 'findFirst').mockResolvedValueOnce(null);

      const res = await mia(esc.usuarios.adminA);

      expect(conforme('GET', '/clinicas/mia', res, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });
  });

  describe('PUT /clinicas/mia/marca', () => {
    const marca = (quien, body) => pedir('put', '/api/clinicas/mia/marca', quien, body);

    it('200: PUT parcial, solo cambia lo enviado y devuelve la clínica completa', async () => {
      const res = await marca(esc.usuarios.adminA, { colorPrimario: '#7C3AED', colorSecundario: '#111111' });

      const cuerpo = conforme('PUT', '/clinicas/mia/marca', res, 200);
      expect(cuerpo.message).toBe('Marca actualizada');
      expect(cuerpo.data).toMatchObject({ id: esc.clinicas.A.id, colorPrimario: '#7C3AED', colorSecundario: '#111111', nombre: 'Clínica Norte', slug: 'clinica-norte' });
      expect(cuerpo.data.especialidades).toEqual([]);
      sinCamposSinDocumentar('ClinicaMia', cuerpo.data);
    });

    it('200 con todos los campos editables y 200 al borrar el logo con `null`', async () => {
      const completo = {
        nombre: 'Veterinaria Norte Plus',
        direccion: 'Av. Larco 1150, Miraflores, Lima',
        telefono: '+51 1 445 2300',
        logoUrl: 'https://cdn.vetsaas.test/logos/norte.png',
        colorPrimario: '#0F766E',
        colorSecundario: '#F59E0B',
      };
      const conLogo = conforme('PUT', '/clinicas/mia/marca', await marca(esc.usuarios.adminA, completo), 200);
      expect(conLogo.data).toMatchObject(completo);

      const sinLogo = conforme('PUT', '/clinicas/mia/marca', await marca(esc.usuarios.adminA, { logoUrl: null, telefono: null }), 200);
      expect(sinLogo.data).toMatchObject({ logoUrl: null, telefono: null, nombre: 'Veterinaria Norte Plus' });
    });

    it.each([
      ['cuerpo vacío `{}` (indica al menos un campo)', {}, ['body']],
      ['color sin `#` (`123456`)', { colorPrimario: '123456' }, ['colorPrimario']],
      ['color con un dígito no hexadecimal (`#12345G`)', { colorSecundario: '#12345G' }, ['colorSecundario']],
      ['logoUrl con esquema `javascript:`', { logoUrl: 'javascript:alert(1)' }, ['logoUrl']],
      ['`clinicaId` en el cuerpo (.strict(): la clínica sale del token)', { clinicaId: crypto.randomUUID() }, ['clinicaId']],
    ])('400 VALIDATION_ERROR con %s: ErrorValidacion con campos %j', async (_nombre, body, esperados) => {
      const cuerpo = conforme('PUT', '/clinicas/mia/marca', await marca(esc.usuarios.adminA, body), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect([...new Set(campos(cuerpo))]).toEqual(esperados);
    });

    it('400 JSON_INVALIDO con un cuerpo que no es JSON y 413 PAYLOAD_DEMASIADO_GRANDE con más de 100 kb', async () => {
      const roto = await api()
        .put('/api/clinicas/mia/marca')
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'application/json')
        .send('{"nombre": ');
      expect(conforme('PUT', '/clinicas/mia/marca', roto, 400).error.code).toBe('JSON_INVALIDO');

      const grande = await marca(esc.usuarios.adminA, { nombre: 'x'.repeat(101 * 1024) });
      expect(conforme('PUT', '/clinicas/mia/marca', grande, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s (solo el ADMIN_CLINICA edita la marca)', async (quien) => {
      const res = await marca(esc.usuarios[quien], { colorPrimario: '#7C3AED' });

      expect(conforme('PUT', '/clinicas/mia/marca', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('403 CLINICA_SUSPENDIDA para el administrador de una clínica suspendida y 401 sin token', async () => {
      const suspendida = await marca(esc.usuarios.adminS, { colorPrimario: '#7C3AED' });
      expect(conforme('PUT', '/clinicas/mia/marca', suspendida, 403).error.code).toBe('CLINICA_SUSPENDIDA');

      expect(conforme('PUT', '/clinicas/mia/marca', await marca(undefined, { colorPrimario: '#7C3AED' }), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('404 CLINICA_NO_ENCONTRADA si la clínica del token ya no existe (solo ante datos inconsistentes)', async () => {
      jest.spyOn(db.clinica, 'updateMany').mockResolvedValueOnce({ count: 0 });

      const res = await marca(esc.usuarios.adminA, { colorPrimario: '#7C3AED' });

      expect(conforme('PUT', '/clinicas/mia/marca', res, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });
  });

  describe('PUT /clinicas/mia/especialidades', () => {
    const especialidades = (quien, body) => pedir('put', '/api/clinicas/mia/especialidades', quien, body);

    it('200: reemplaza el conjunto y devuelve las claves en el orden del catálogo', async () => {
      crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'ODONTOLOGIA' });

      const res = await especialidades(esc.usuarios.adminA, { etiquetas: ['CIRUGIA', 'DERMATOLOGIA'] });

      const cuerpo = conforme('PUT', '/clinicas/mia/especialidades', res, 200);
      expect(cuerpo.message).toBe('Especialidades actualizadas');
      expect(cuerpo.data).toEqual(['DERMATOLOGIA', 'CIRUGIA']);
    });

    it('200 con una lista vacía: las quita todas', async () => {
      crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'ODONTOLOGIA' });

      const cuerpo = conforme('PUT', '/clinicas/mia/especialidades', await especialidades(esc.usuarios.adminA, { etiquetas: [] }), 200);

      expect(cuerpo.data).toEqual([]);
    });

    it.each([
      ['etiqueta desconocida', { etiquetas: ['NO_EXISTE'] }, ['etiquetas.0']],
      ['etiquetas repetidas', { etiquetas: ['CIRUGIA', 'CIRUGIA'] }, ['etiquetas']],
      ['más de 5', { etiquetas: ['VACUNACION', 'DERMATOLOGIA', 'ODONTOLOGIA', 'IMAGENES', 'EMERGENCIAS', 'CIRUGIA'] }, ['etiquetas']],
      ['sin etiquetas', {}, ['etiquetas']],
      ['campo no permitido (clinicaId)', { etiquetas: [], clinicaId: crypto.randomUUID() }, ['clinicaId']],
    ])('400 VALIDATION_ERROR: %s', async (_nombre, body, esperados) => {
      const cuerpo = conforme('PUT', '/clinicas/mia/especialidades', await especialidades(esc.usuarios.adminA, body), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(esperados);
    });

    it('400 JSON_INVALIDO y 413 PAYLOAD_DEMASIADO_GRANDE', async () => {
      const roto = await api()
        .put('/api/clinicas/mia/especialidades')
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'application/json')
        .send('{ "etiquetas": [');
      expect(conforme('PUT', '/clinicas/mia/especialidades', roto, 400).error.code).toBe('JSON_INVALIDO');

      const grande = await especialidades(esc.usuarios.adminA, { etiquetas: [], relleno: 'x'.repeat(200 * 1024) });
      expect(conforme('PUT', '/clinicas/mia/especialidades', grande, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it('403 ROL_NO_PERMITIDO para el veterinario y el cliente; 403 CLINICA_SUSPENDIDA; 401 sin token', async () => {
      expect(conforme('PUT', '/clinicas/mia/especialidades', await especialidades(esc.usuarios.vetA1, { etiquetas: [] }), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PUT', '/clinicas/mia/especialidades', await especialidades(esc.usuarios.cliente1, { etiquetas: [] }), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PUT', '/clinicas/mia/especialidades', await especialidades(esc.usuarios.adminS, { etiquetas: [] }), 403).error.code).toBe('CLINICA_SUSPENDIDA');
      expect(conforme('PUT', '/clinicas/mia/especialidades', await especialidades(undefined, { etiquetas: [] }), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('POST /clinicas/mia/logo', () => {
    const subir = (quien, { campo = 'logo', contenido = PNG_VALIDO, nombre = 'logo.png', tipo = 'image/png' } = {}) => {
      let req = api().post('/api/clinicas/mia/logo');
      if (quien) req = req.set('Authorization', bearer(quien));
      return req.attach(campo, contenido, { filename: nombre, contentType: tipo });
    };

    it('200: la petición multipart cumple lo documentado y la clínica devuelta es ClinicaMia con logoArchivoUrl', async () => {
      expect(validarPeticionMultipart('POST', '/clinicas/mia/logo', { logo: PNG_VALIDO })).toBe(true);

      const res = await subir(esc.usuarios.adminA);

      const { data } = conforme('POST', '/clinicas/mia/logo', res, 200);
      expect(data.logoArchivoUrl).toMatch(/^\/public\/clinicas\/[0-9a-f-]{36}\/logo\?v=[0-9a-f]{8}$/);
      expect(data.logoUrl).toBeNull();
      sinCamposSinDocumentar('ClinicaMia', data);
    });

    it('400 ARCHIVO_REQUERIDO (cuerpo JSON sin archivo) y 400 VALIDATION_ERROR (archivo en otro campo)', async () => {
      const sinArchivo = await pedir('post', '/api/clinicas/mia/logo', esc.usuarios.adminA, {});
      const otroCampo = await subir(esc.usuarios.adminA, { campo: 'foto' });

      expect(conforme('POST', '/clinicas/mia/logo', sinArchivo, 400).error.code).toBe('ARCHIVO_REQUERIDO');
      const cuerpo = conforme('POST', '/clinicas/mia/logo', otroCampo, 400);
      expect(cuerpo.error.code).toBe('VALIDATION_ERROR');
      validarContraComponente('ErrorValidacion', cuerpo);
    });

    it('400 JSON_INVALIDO con un cuerpo JSON roto (el body no era multipart)', async () => {
      const res = await api()
        .post('/api/clinicas/mia/logo')
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'application/json')
        .send('{roto');

      expect(conforme('POST', '/clinicas/mia/logo', res, 400).error.code).toBe('JSON_INVALIDO');
    });

    it('413 ARCHIVO_DEMASIADO_GRANDE (más de 1 MiB) y 413 PAYLOAD_DEMASIADO_GRANDE (JSON de más de 100 kb)', async () => {
      const grande = await subir(esc.usuarios.adminA, { contenido: pngDeTamano(1024 * 1024 + 1) });
      const json = await api()
        .post('/api/clinicas/mia/logo')
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ x: 'a'.repeat(200 * 1024) }));

      expect(conforme('POST', '/clinicas/mia/logo', grande, 413).error.code).toBe('ARCHIVO_DEMASIADO_GRANDE');
      expect(conforme('POST', '/clinicas/mia/logo', json, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it('415 TIPO_ARCHIVO_NO_PERMITIDO con un SVG', async () => {
      const res = await subir(esc.usuarios.adminA, { contenido: SVG, nombre: 'logo.svg', tipo: 'image/svg+xml' });

      expect(conforme('POST', '/clinicas/mia/logo', res, 415).error.code).toBe('TIPO_ARCHIVO_NO_PERMITIDO');
    });

    it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      expect(conforme('POST', '/clinicas/mia/logo', await subir(esc.usuarios[quien]), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('403 CLINICA_SUSPENDIDA y 401 TOKEN_INVALIDO', async () => {
      expect(conforme('POST', '/clinicas/mia/logo', await subir(esc.usuarios.adminS), 403).error.code).toBe('CLINICA_SUSPENDIDA');
      expect(conforme('POST', '/clinicas/mia/logo', await subir(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('404 CLINICA_NO_ENCONTRADA si la clínica del token ya no existe (solo ante datos inconsistentes)', async () => {
      jest.spyOn(db.clinica, 'findFirst').mockResolvedValueOnce(null);

      const res = await subir(esc.usuarios.adminA);

      expect(conforme('POST', '/clinicas/mia/logo', res, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });

    it('500 ERROR_INTERNO si el almacén falla al guardar', async () => {
      silenciarConsola();
      jest.spyOn(obtenerAlmacen(), 'guardar').mockRejectedValueOnce(new Error('disco lleno'));

      const res = await subir(esc.usuarios.adminA);

      expect(conforme('POST', '/clinicas/mia/logo', res, 500).error.code).toBe('ERROR_INTERNO');
    });
  });

  describe('DELETE /clinicas/mia/logo', () => {
    const borrar = (quien) => pedir('delete', '/api/clinicas/mia/logo', quien);

    it('200: la clínica sin logo subido; repetirlo también es 200 (idempotente)', async () => {
      const clave = await obtenerAlmacen().guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
      await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { logoClave: clave } });

      const primera = conforme('DELETE', '/clinicas/mia/logo', await borrar(esc.usuarios.adminA), 200);
      const segunda = conforme('DELETE', '/clinicas/mia/logo', await borrar(esc.usuarios.adminA), 200);

      expect(primera.data.logoArchivoUrl).toBeNull();
      expect(segunda.data).toEqual(primera.data);
      sinCamposSinDocumentar('ClinicaMia', primera.data);
    });

    it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      expect(conforme('DELETE', '/clinicas/mia/logo', await borrar(esc.usuarios[quien]), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('DELETE', '/clinicas/mia/logo', await borrar(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('404 CLINICA_NO_ENCONTRADA si la clínica del token ya no existe (solo ante datos inconsistentes)', async () => {
      jest.spyOn(db.clinica, 'findFirst').mockResolvedValueOnce(null);

      expect(conforme('DELETE', '/clinicas/mia/logo', await borrar(esc.usuarios.adminA), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });
  });

  describe('GET /clinicas', () => {
    const listar = (quien, consulta = '') => pedir('get', `/api/clinicas${consulta}`, quien);

    it('200 del SUPER_ADMIN: todas las clínicas (activas y suspendidas) ordenadas por nombre, con `meta.total`', async () => {
      const res = await listar(esc.usuarios.superAdmin);

      const cuerpo = conforme('GET', '/clinicas', res, 200);
      expect(cuerpo.data.map((c) => c.nombre)).toEqual(['Clínica Norte', 'Clínica Sur', 'Clínica Suspendida']);
      expect(cuerpo.meta).toEqual({ total: 3 });
      cuerpo.data.forEach((clinica) => sinCamposSinDocumentar('Clinica', clinica));
      expect(cuerpo.data.every((c) => typeof c.latitud === 'number' && typeof c.longitud === 'number')).toBe(true);
    });

    it.each([
      ['SUSPENDIDA', ['Clínica Suspendida']],
      ['ACTIVA', ['Clínica Norte', 'Clínica Sur']],
    ])('200 con ?estado=%s: solo esas clínicas y `meta.total` coherente', async (estado, nombres) => {
      const cuerpo = conforme('GET', '/clinicas', await listar(esc.usuarios.superAdmin, `?estado=${estado}`), 200);

      expect(cuerpo.data.map((c) => c.nombre)).toEqual(nombres);
      expect(cuerpo.meta.total).toBe(nombres.length);
    });

    it('400 VALIDATION_ERROR con ?estado=X (fuera del enum): ErrorValidacion con campo `estado`', async () => {
      const cuerpo = conforme('GET', '/clinicas', await listar(esc.usuarios.superAdmin, '?estado=X'), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['estado']);
    });

    it.each(['adminA', 'vetA1', 'cliente1'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      expect(conforme('GET', '/clinicas', await listar(esc.usuarios[quien]), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('GET', '/clinicas', await listar(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('POST /clinicas', () => {
    const crear = (quien, body) => pedir('post', '/api/clinicas', quien, body);

    it('201 con el slug generado del nombre: ClinicaCreada con la clínica y su admin SIN contraseña', async () => {
      const res = await crear(esc.usuarios.superAdmin, cuerpoClinica());

      const { data } = conforme('POST', '/clinicas', res, 201);
      expect(data.clinica).toMatchObject({ nombre: 'Clínica Veterinaria Misti', slug: 'clinica-veterinaria-misti', estado: 'ACTIVA', latitud: -16.3989, longitud: -71.535 });
      expect(data.admin).toMatchObject({ nombre: 'Lucero Cáceres', email: 'admin.misti@vetsaas.test', rol: 'ADMIN_CLINICA', clinicaId: data.clinica.id, activo: true });
      expect(Object.keys(data).sort()).toEqual(['admin', 'clinica']);
      sinCamposSinDocumentar('Clinica', data.clinica);
      sinCamposSinDocumentar('Usuario', data.admin);
      expect('password' in data.admin).toBe(false);
      noFiltraPassword(res);
      expect(db.$tabla('clinica')).toHaveLength(4);
    });

    it('201 con slug propio, logo y colores; el admin creado puede iniciar sesión (contrato del login)', async () => {
      const body = cuerpoClinica({ slug: 'misti-arequipa', logoUrl: 'https://cdn.vetsaas.test/logos/misti.png', colorPrimario: '#7C3AED', colorSecundario: '#F59E0B' });

      const { data } = conforme('POST', '/clinicas', await crear(esc.usuarios.superAdmin, body), 201);
      expect(data.clinica).toMatchObject({ slug: 'misti-arequipa', logoUrl: body.logoUrl, colorPrimario: '#7C3AED', colorSecundario: '#F59E0B' });

      const login = await pedir('post', '/api/auth/login', undefined, { email: body.adminEmail, password: body.adminPassword });
      const sesion = conforme('POST', '/auth/login', login, 200);
      expect(sesion.data.usuario).toMatchObject({ rol: 'ADMIN_CLINICA', clinicaId: data.clinica.id });

      const publica = conforme('GET', '/public/clinicas/{slug}', await pedir('get', '/api/public/clinicas/misti-arequipa'), 200);
      expect(publica.data.id).toBe(data.clinica.id);
    });

    it.each([
      ['SLUG_DUPLICADO', cuerpoClinica({ slug: 'clinica-norte' })],
      ['EMAIL_DUPLICADO', cuerpoClinica({ adminEmail: EMAILS.adminA.toUpperCase() })],
    ])('409 %s (y no se crea ni la clínica ni el admin)', async (code, body) => {
      const res = await crear(esc.usuarios.superAdmin, body);

      expect(conforme('POST', '/clinicas', res, 409).error.code).toBe(code);
      expect(db.$tabla('clinica')).toHaveLength(3);
      expect(db.$tabla('usuario')).toHaveLength(11);
    });

    it.each(['cercanas', 'mia', 'admin', 'api', 'public', 'docs'])('422 SLUG_RESERVADO con el slug `%s`', async (slug) => {
      const res = await crear(esc.usuarios.superAdmin, cuerpoClinica({ slug }));

      expect(conforme('POST', '/clinicas', res, 422).error.code).toBe('SLUG_RESERVADO');
      expect(db.$tabla('clinica')).toHaveLength(3);
    });

    it('400 VALIDATION_ERROR con varios campos inválidos (un `details` por campo)', async () => {
      const res = await crear(esc.usuarios.superAdmin, cuerpoClinica({ adminPassword: '1234567', latitud: 91, adminEmail: 'no-es-un-correo' }));

      const cuerpo = conforme('POST', '/clinicas', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo).sort()).toEqual(['adminEmail', 'adminPassword', 'latitud']);
    });

    it('400 VALIDATION_ERROR (campo `slug`) si no se puede generar un slug del nombre (`!!!`)', async () => {
      const res = await crear(esc.usuarios.superAdmin, cuerpoClinica({ nombre: '!!!' }));

      const cuerpo = conforme('POST', '/clinicas', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['slug']);
      expect(db.$tabla('clinica')).toHaveLength(3);
    });

    it('400 VALIDATION_ERROR con un campo desconocido (.strict()) y 413 con más de 100 kb', async () => {
      const extra = conforme('POST', '/clinicas', await crear(esc.usuarios.superAdmin, cuerpoClinica({ estado: 'SUSPENDIDA' })), 400);
      expect(campos(extra)).toEqual(['estado']);

      const grande = await crear(esc.usuarios.superAdmin, cuerpoClinica({ direccion: 'x'.repeat(101 * 1024) }));
      expect(conforme('POST', '/clinicas', grande, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it.each(['adminA', 'vetA1', 'cliente1'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      const res = await crear(esc.usuarios[quien], cuerpoClinica());

      expect(conforme('POST', '/clinicas', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(db.$tabla('clinica')).toHaveLength(3);
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('POST', '/clinicas', await crear(undefined, cuerpoClinica()), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('PATCH /clinicas/{id}/estado', () => {
    const cambiar = (id, quien, body) => pedir('patch', `/api/clinicas/${id}/estado`, quien, body);

    it.each([
      ['SUSPENDIDA', 'Clínica suspendida', () => esc.clinicas.A.id],
      ['ACTIVA', 'Clínica reactivada', () => esc.clinicas.S.id],
    ])('200 con estado=%s: el mensaje es "%s" y devuelve la clínica completa', async (estado, mensaje, id) => {
      const cuerpo = conforme('PATCH', '/clinicas/{id}/estado', await cambiar(id(), esc.usuarios.superAdmin, { estado }), 200);

      expect(cuerpo.message).toBe(mensaje);
      expect(cuerpo.data).toMatchObject({ id: id(), estado });
      sinCamposSinDocumentar('Clinica', cuerpo.data);
    });

    it('200 idempotente: repetir el estado actual responde 200 igualmente', async () => {
      const cuerpo = conforme('PATCH', '/clinicas/{id}/estado', await cambiar(esc.clinicas.S.id, esc.usuarios.superAdmin, { estado: 'SUSPENDIDA' }), 200);

      expect(cuerpo.data.estado).toBe('SUSPENDIDA');
    });

    it('al suspender, su personal recibe 403 CLINICA_SUSPENDIDA y el slug público responde 404 (lo que documenta la descripción)', async () => {
      conforme('PATCH', '/clinicas/{id}/estado', await cambiar(esc.clinicas.A.id, esc.usuarios.superAdmin, { estado: 'SUSPENDIDA' }), 200);

      const personal = await pedir('get', '/api/clinicas/mia', esc.usuarios.adminA);
      expect(conforme('GET', '/clinicas/mia', personal, 403).error.code).toBe('CLINICA_SUSPENDIDA');

      const publica = await pedir('get', `/api/public/clinicas/${esc.clinicas.A.slug}`);
      expect(conforme('GET', '/public/clinicas/{slug}', publica, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });

    it('404 CLINICA_NO_ENCONTRADA con un UUID que no existe', async () => {
      const res = await cambiar(crypto.randomUUID(), esc.usuarios.superAdmin, { estado: 'ACTIVA' });

      expect(conforme('PATCH', '/clinicas/{id}/estado', res, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });

    it.each([
      ['estado fuera del enum', { estado: 'BORRADA' }, ['estado']],
      ['campo desconocido (.strict())', { estado: 'ACTIVA', nombre: 'Otra' }, ['nombre']],
    ])('400 VALIDATION_ERROR con %s: ErrorValidacion con campos %j', async (_nombre, body, esperados) => {
      const cuerpo = conforme('PATCH', '/clinicas/{id}/estado', await cambiar(esc.clinicas.A.id, esc.usuarios.superAdmin, body), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(esperados);
    });

    it('400 VALIDATION_ERROR con un id que no es UUID', async () => {
      const cuerpo = conforme('PATCH', '/clinicas/{id}/estado', await cambiar('no-es-uuid', esc.usuarios.superAdmin, { estado: 'ACTIVA' }), 400);

      expect(campos(cuerpo)).toEqual(['id']);
    });

    it('413 PAYLOAD_DEMASIADO_GRANDE con más de 100 kb', async () => {
      const res = await cambiar(esc.clinicas.A.id, esc.usuarios.superAdmin, { estado: 'x'.repeat(101 * 1024) });

      expect(conforme('PATCH', '/clinicas/{id}/estado', res, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it.each(['adminA', 'vetA1', 'cliente1'])('403 ROL_NO_PERMITIDO para %s (y la clínica no cambia)', async (quien) => {
      const res = await cambiar(esc.clinicas.B.id, esc.usuarios[quien], { estado: 'SUSPENDIDA' });

      expect(conforme('PATCH', '/clinicas/{id}/estado', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(db.$tabla('clinica').find((c) => c.id === esc.clinicas.B.id).estado).toBe('ACTIVA');
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('PATCH', '/clinicas/{id}/estado', await cambiar(esc.clinicas.A.id, undefined, { estado: 'ACTIVA' }), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });
});

// =================================================================================================
// Citas
// =================================================================================================

describe('contrato: Citas', () => {
  const reservar = (quien, body) => pedir('post', '/api/citas', quien, body);

  describe('POST /citas', () => {
    it('VIRTUAL como cliente1: 201 con `linkReunion` null, y la MISMA cita leída por adminA trae el enlace (string)', async () => {
      const creada = conforme('POST', '/citas', await reservar(esc.usuarios.cliente1, cuerpoCita({ modalidad: 'VIRTUAL' })), 201).data;

      expect(creada).toMatchObject({ estado: 'PENDIENTE', origen: 'CLIENTE', modalidad: 'VIRTUAL', linkReunion: null });
      citaSinCamposSinDocumentar(creada);

      const comoAdmin = conforme('GET', '/citas/{id}', await pedir('get', `/api/citas/${creada.id}`, esc.usuarios.adminA), 200).data;
      expect(comoAdmin.id).toBe(creada.id);
      expect(typeof comoAdmin.linkReunion).toBe('string');
      expect(comoAdmin.linkReunion).toMatch(/^https:\/\/meet\.jit\.si\/vetsaas-/);

      // el cliente sigue sin verlo mientras la cita no esté EN_CURSO
      const comoCliente = conforme('GET', '/citas/{id}', await pedir('get', `/api/citas/${creada.id}`, esc.usuarios.cliente1), 200).data;
      expect(comoCliente.linkReunion).toBeNull();
    });

    it('PRESENCIAL como adminA (sin clinicaId): 201 CONFIRMADA de origen CLINICA con los datos relacionados y `linkReunion` null', async () => {
      const { clinicaId, ...sinClinica } = cuerpoCita({ motivo: 'Revisión anual' });

      const { data } = conforme('POST', '/citas', await reservar(esc.usuarios.adminA, sinClinica), 201);

      expect(data).toMatchObject({ clinicaId, modalidad: 'PRESENCIAL', estado: 'CONFIRMADA', origen: 'CLINICA', linkReunion: null, motivo: 'Revisión anual' });
      expect(Object.keys(data.servicio).sort()).toEqual(['duracionMin', 'id', 'nombre', 'nombreIcono']);
      expect(Object.keys(data.clinica).sort()).toEqual(['id', 'nombre', 'slug']);
      citaSinCamposSinDocumentar(data);
    });

    describe('errores documentados', () => {
      it.each([
        ['400 VALIDATION_ERROR: el CLIENTE no envía clinicaId', 400, 'VALIDATION_ERROR', 'cliente1', ({ clinicaId, ...resto }) => resto],
        ['400 VALIDATION_ERROR: veterinarioId no es UUID', 400, 'VALIDATION_ERROR', 'cliente1', (c) => ({ ...c, veterinarioId: 'no-es-uuid' })],
        ['403 ROL_NO_PERMITIDO: el SUPER_ADMIN no reserva', 403, 'ROL_NO_PERMITIDO', 'superAdmin', (c) => c],
        ['403 NO_ES_VETERINARIO_ASIGNADO: el VETERINARIO agenda para otro veterinario', 403, 'NO_ES_VETERINARIO_ASIGNADO', 'vetA1', (c) => ({ ...c, veterinarioId: esc.usuarios.vetA2.id })],
        ['400 VALIDATION_ERROR: el CLIENTE no envía veterinarioId', 400, 'VALIDATION_ERROR', 'cliente1', ({ veterinarioId, ...resto }) => resto],
        ['403 TENANT_MISMATCH: ADMIN_CLINICA de A indica la clínica B', 403, 'TENANT_MISMATCH', 'adminA', (c) => ({ ...c, clinicaId: esc.clinicas.B.id })],
        ['404 CLINICA_NO_ENCONTRADA: clínica que no existe', 404, 'CLINICA_NO_ENCONTRADA', 'cliente1', (c) => ({ ...c, clinicaId: crypto.randomUUID() })],
        ['404 SERVICIO_NO_ENCONTRADO: servicio de otra clínica', 404, 'SERVICIO_NO_ENCONTRADO', 'cliente1', (c) => ({ ...c, servicioId: esc.servicios.peluqueriaB.id })],
        ['404 MASCOTA_NO_ENCONTRADA: la mascota es de otro cliente', 404, 'MASCOTA_NO_ENCONTRADA', 'cliente1', (c) => ({ ...c, mascotaId: esc.mascotas.michi.id })],
        ['422 CLINICA_NO_DISPONIBLE: clínica suspendida', 422, 'CLINICA_NO_DISPONIBLE', 'cliente1', (c) => ({ ...c, clinicaId: esc.clinicas.S.id })],
        ['422 SERVICIO_INACTIVO: servicio desactivado', 422, 'SERVICIO_INACTIVO', 'cliente1', (c) => ({ ...c, servicioId: esc.servicios.vacunaAInactiva.id })],
        ['422 VETERINARIO_INVALIDO: veterinario desactivado', 422, 'VETERINARIO_INVALIDO', 'cliente1', (c) => ({ ...c, veterinarioId: esc.usuarios.vetAInactivo.id })],
        ['422 FECHA_INVALIDA: con solo 5 minutos de antelación', 422, 'FECHA_INVALIDA', 'cliente1', (c) => ({ ...c, fechaHora: enMin(5) })],
      ])('%s', async (_nombre, status, code, quien, armar) => {
        const res = await reservar(esc.usuarios[quien], armar(cuerpoCita()));

        const cuerpo = conforme('POST', '/citas', res, status);
        expect(cuerpo.error.code).toBe(code);
        if (code === 'VALIDATION_ERROR') validarContraComponente('ErrorValidacion', cuerpo);
        expect(db.$tabla('cita')).toHaveLength(0);
      });

      it('409 HORARIO_NO_DISPONIBLE: el veterinario ya tiene una cita CONFIRMADA que se solapa', async () => {
        citaDirecta({ mascotaId: esc.mascotas.michi.id, estado: 'CONFIRMADA' });

        const res = await reservar(esc.usuarios.cliente1, cuerpoCita());

        expect(conforme('POST', '/citas', res, 409).error.code).toBe('HORARIO_NO_DISPONIBLE');
        expect(db.$tabla('cita')).toHaveLength(1);
      });

      it('409 SOLICITUD_DUPLICADA: la misma mascota ya tiene una solicitud solapada', async () => {
        citaDirecta({ veterinarioId: esc.usuarios.vetA2.id });

        const res = await reservar(esc.usuarios.cliente1, cuerpoCita());

        expect(conforme('POST', '/citas', res, 409).error.code).toBe('SOLICITUD_DUPLICADA');
        expect(db.$tabla('cita')).toHaveLength(1);
      });

      it('una solicitud PENDIENTE no ocupa horario: dos clientes piden el mismo hueco y ambas dan 201', async () => {
        citaDirecta({ mascotaId: esc.mascotas.michi.id }); // PENDIENTE de otro cliente en el mismo hueco

        const res = await reservar(esc.usuarios.cliente1, cuerpoCita());

        expect(conforme('POST', '/citas', res, 201).data.estado).toBe('PENDIENTE');
      });

      it('201 del VETERINARIO sin clinicaId ni veterinarioId: cita para sí mismo, CONFIRMADA y de origen CLINICA', async () => {
        const { clinicaId, veterinarioId, ...propia } = cuerpoCita({ mascotaId: esc.mascotas.michi.id });

        const { data } = conforme('POST', '/citas', await reservar(esc.usuarios.vetA1, propia), 201);

        expect(data).toMatchObject({ veterinarioId: esc.usuarios.vetA1.id, estado: 'CONFIRMADA', origen: 'CLINICA' });
        citaSinCamposSinDocumentar(data);
      });
    });
  });

  describe('GET /citas', () => {
    // La semana UTC actual es [lunes 14-ene-2030, lunes 21-ene-2030): la cita de pasado mañana cae dentro.
    it.each([
      ['superAdmin', true],
      ['adminA', true],
      ['vetA1', true],
      ['cliente1', false],
    ])('200 de %s: lista con `meta` (semana actual UTC) y enlace visible=%s', async (clave, ve) => {
      citaDirecta({ modalidad: 'VIRTUAL', estado: 'CONFIRMADA', linkReunion: LINK });

      const cuerpo = conforme('GET', '/citas', await pedir('get', '/api/citas', esc.usuarios[clave]), 200);

      expect(cuerpo.meta).toEqual({ desde: '2030-01-14T00:00:00.000Z', hasta: '2030-01-21T00:00:00.000Z', total: 1 });
      expect(cuerpo.data).toHaveLength(cuerpo.meta.total);
      cuerpo.data.forEach(citaSinCamposSinDocumentar);
      if (ve) expect(cuerpo.data[0].linkReunion).toBe(LINK);
      else expect(cuerpo.data[0].linkReunion).toBeNull();
    });

    it('200 con lista vacía: `data` es [] y `meta.total` es 0', async () => {
      const cuerpo = conforme('GET', '/citas', await pedir('get', '/api/citas', esc.usuarios.adminA), 200);

      expect(cuerpo.data).toEqual([]);
      expect(cuerpo.meta.total).toBe(0);
    });

    it('200 con filtros (?desde, ?hasta con fecha y con ISO + zona, ?estado, ?veterinarioId)', async () => {
      citaDirecta();
      const consultas = [
        '/api/citas?desde=2030-01-15&hasta=2030-01-20',
        '/api/citas?desde=2030-01-15T00:00:00-05:00&hasta=2030-01-20T00:00:00-05:00',
        `/api/citas?estado=PENDIENTE&veterinarioId=${esc.usuarios.vetA1.id}`,
        '/api/citas?estado=CANCELADA',
      ];

      for (const consulta of consultas) {
        const cuerpo = conforme('GET', '/citas', await pedir('get', consulta, esc.usuarios.adminA), 200);
        expect(cuerpo.meta.total).toBe(consulta.includes('CANCELADA') ? 0 : 1);
      }
    });

    it.each([
      { nombre: 'desde posterior a hasta', ruta: '/api/citas?desde=2030-02-01&hasta=2030-01-01', campo: 'desde' },
      { nombre: 'estado fuera del enum', ruta: '/api/citas?estado=FINALIZADA', campo: 'estado' },
      { nombre: 'fecha inexistente', ruta: '/api/citas?desde=2030-02-31', campo: 'desde' },
    ])('400 VALIDATION_ERROR ($nombre): ErrorValidacion con campo `$campo`', async ({ ruta, campo }) => {
      const cuerpo = conforme('GET', '/citas', await pedir('get', ruta, esc.usuarios.adminA), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toContain(campo);
    });
  });

  describe('GET /citas/{id}', () => {
    it('200 del cliente dueño; 404 CITA_NO_ENCONTRADA para otro cliente (no se distingue de que no exista)', async () => {
      const cita = citaDirecta();

      const propia = conforme('GET', '/citas/{id}', await pedir('get', `/api/citas/${cita.id}`, esc.usuarios.cliente1), 200);
      expect(propia.data.id).toBe(cita.id);

      const ajena = conforme('GET', '/citas/{id}', await pedir('get', `/api/citas/${cita.id}`, esc.usuarios.cliente2), 404);
      expect(ajena.error.code).toBe('CITA_NO_ENCONTRADA');
    });

    it('404 CITA_NO_ENCONTRADA con un UUID que no existe y 400 VALIDATION_ERROR con un id que no es UUID', async () => {
      const noExiste = await pedir('get', `/api/citas/${crypto.randomUUID()}`, esc.usuarios.adminA);
      expect(conforme('GET', '/citas/{id}', noExiste, 404).error.code).toBe('CITA_NO_ENCONTRADA');

      const invalido = conforme('GET', '/citas/{id}', await pedir('get', '/api/citas/no-es-uuid', esc.usuarios.adminA), 400);
      validarContraComponente('ErrorValidacion', invalido);
    });
  });

  describe('PATCH /citas/{id}/estado', () => {
    const cambiar = (id, quien, body) => pedir('patch', `/api/citas/${id}/estado`, quien, body);

    it('200: adminA confirma una cita PENDIENTE', async () => {
      const cita = citaDirecta();

      const { data } = conforme('PATCH', '/citas/{id}/estado', await cambiar(cita.id, esc.usuarios.adminA, { estado: 'CONFIRMADA' }), 200);

      expect(data).toMatchObject({ id: cita.id, estado: 'CONFIRMADA', motivoCancelacion: null });
      citaSinCamposSinDocumentar(data);
    });

    it('200: cliente1 cancela con motivo (motivoCancelacion es string)', async () => {
      const cita = citaDirecta();

      const { data } = conforme('PATCH', '/citas/{id}/estado', await cambiar(cita.id, esc.usuarios.cliente1, { estado: 'CANCELADA', motivoCancelacion: 'No podré asistir' }), 200);

      expect(data).toMatchObject({ estado: 'CANCELADA', motivoCancelacion: 'No podré asistir' });
    });

    it('200: adminA rechaza una solicitud con motivo (RECHAZADA, con motivoRechazo, respondidaEn y leidaEn)', async () => {
      const cita = citaDirecta();

      const { data } = conforme(
        'PATCH',
        '/citas/{id}/estado',
        await cambiar(cita.id, esc.usuarios.adminA, { estado: 'RECHAZADA', motivoRechazo: 'Ese día no atendemos' }),
        200
      );

      expect(data).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: 'Ese día no atendemos' });
      expect(typeof data.respondidaEn).toBe('string');
      expect(typeof data.leidaEn).toBe('string');
      citaSinCamposSinDocumentar(data);
    });

    it('400 VALIDATION_ERROR: RECHAZADA sin motivoRechazo (y con 4 caracteres)', async () => {
      const cita = citaDirecta();

      const sin = conforme('PATCH', '/citas/{id}/estado', await cambiar(cita.id, esc.usuarios.adminA, { estado: 'RECHAZADA' }), 400);
      validarContraComponente('ErrorValidacion', sin);
      expect(campos(sin)).toEqual(['motivoRechazo']);

      const corto = conforme('PATCH', '/citas/{id}/estado', await cambiar(cita.id, esc.usuarios.adminA, { estado: 'RECHAZADA', motivoRechazo: 'nope' }), 400);
      expect(campos(corto)).toEqual(['motivoRechazo']);
    });

    it('422 SOLICITUD_VENCIDA: aceptar una solicitud cuya hora ya pasó', async () => {
      const cita = citaDirecta({ fechaHora: enMin(-30) });

      const res = await cambiar(cita.id, esc.usuarios.adminA, { estado: 'CONFIRMADA' });

      expect(conforme('PATCH', '/citas/{id}/estado', res, 422).error.code).toBe('SOLICITUD_VENCIDA');
    });

    it('409 HORARIO_NO_DISPONIBLE: aceptar la segunda de dos solicitudes solapadas', async () => {
      const primera = citaDirecta();
      const segunda = citaDirecta({ mascotaId: esc.mascotas.michi.id });
      conforme('PATCH', '/citas/{id}/estado', await cambiar(primera.id, esc.usuarios.adminA, { estado: 'CONFIRMADA' }), 200);

      const res = await cambiar(segunda.id, esc.usuarios.vetA1, { estado: 'CONFIRMADA' });

      expect(conforme('PATCH', '/citas/{id}/estado', res, 409).error.code).toBe('HORARIO_NO_DISPONIBLE');
      expect(db.$tabla('cita').find((c) => c.id === segunda.id).estado).toBe('PENDIENTE');
    });

    it('403 ROL_NO_PERMITIDO: el personal ya no cancela una solicitud PENDIENTE', async () => {
      const cita = citaDirecta();

      const res = await cambiar(cita.id, esc.usuarios.adminA, { estado: 'CANCELADA' });

      expect(conforme('PATCH', '/citas/{id}/estado', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('422 TRANSICION_INVALIDA: PENDIENTE -> COMPLETADA no existe en el mapa de transiciones', async () => {
      const cita = citaDirecta();

      const res = await cambiar(cita.id, esc.usuarios.adminA, { estado: 'COMPLETADA' });

      expect(conforme('PATCH', '/citas/{id}/estado', res, 422).error.code).toBe('TRANSICION_INVALIDA');
      expect(db.$tabla('cita')[0].estado).toBe('PENDIENTE');
    });

    it('422 TRANSICION_INVALIDA: una cita ya COMPLETADA no sale de su estado final', async () => {
      const cita = citaDirecta({ estado: 'COMPLETADA' });

      const res = await cambiar(cita.id, esc.usuarios.adminA, { estado: 'PENDIENTE' });

      expect(conforme('PATCH', '/citas/{id}/estado', res, 422).error.code).toBe('TRANSICION_INVALIDA');
    });

    it.each([
      ['ROL_NO_PERMITIDO: el CLIENTE no puede confirmar', 'cliente1', 'ROL_NO_PERMITIDO'],
      ['ROL_NO_PERMITIDO: el SUPER_ADMIN no modifica citas', 'superAdmin', 'ROL_NO_PERMITIDO'],
      ['NO_ES_VETERINARIO_ASIGNADO: otro veterinario de la misma clínica', 'vetA2', 'NO_ES_VETERINARIO_ASIGNADO'],
    ])('403 %s', async (_nombre, quien, code) => {
      const cita = citaDirecta();

      const res = await cambiar(cita.id, esc.usuarios[quien], { estado: 'CONFIRMADA' });

      expect(conforme('PATCH', '/citas/{id}/estado', res, 403).error.code).toBe(code);
    });

    it('404 CITA_NO_ENCONTRADA (cita inexistente o de otra clínica)', async () => {
      const cita = citaDirecta();

      const inexistente = await cambiar(crypto.randomUUID(), esc.usuarios.adminA, { estado: 'CONFIRMADA' });
      expect(conforme('PATCH', '/citas/{id}/estado', inexistente, 404).error.code).toBe('CITA_NO_ENCONTRADA');

      const deOtraClinica = await cambiar(cita.id, esc.usuarios.adminB, { estado: 'CONFIRMADA' });
      expect(conforme('PATCH', '/citas/{id}/estado', deOtraClinica, 404).error.code).toBe('CITA_NO_ENCONTRADA');
    });

    it('400 VALIDATION_ERROR con un estado fuera del enum y con un campo no permitido', async () => {
      const cita = citaDirecta();

      const estado = conforme('PATCH', '/citas/{id}/estado', await cambiar(cita.id, esc.usuarios.adminA, { estado: 'FINALIZADA' }), 400);
      validarContraComponente('ErrorValidacion', estado);
      expect(campos(estado)).toEqual(['estado']);

      const extra = conforme('PATCH', '/citas/{id}/estado', await cambiar(cita.id, esc.usuarios.adminA, { estado: 'CONFIRMADA', clinicaId: esc.clinicas.B.id }), 400);
      expect(campos(extra)).toEqual(['clinicaId']);
    });
  });

  describe('POST /citas/{id}/iniciar-virtual', () => {
    const iniciar = (id, quien) => pedir('post', `/api/citas/${id}/iniciar-virtual`, quien);

    it('200 dentro de la ventana (10 min antes): EN_CURSO con `iniciadaEn` y `linkReunion`', async () => {
      const cita = virtualConfirmada();
      moverReloj(new Date(cita.fechaHora.getTime() - 10 * MS_MIN)); // los tokens se firman DESPUÉS de mover el reloj

      const { data } = conforme('POST', '/citas/{id}/iniciar-virtual', await iniciar(cita.id, esc.usuarios.vetA1), 200);

      expect(data).toMatchObject({ id: cita.id, estado: 'EN_CURSO', linkReunion: LINK });
      citaSinCamposSinDocumentar(data);
      expect(data.iniciadaEn).toBe(new Date(cita.fechaHora.getTime() - 10 * MS_MIN).toISOString());
    });

    it('al pasar a EN_CURSO el CLIENTE ya ve el enlace en GET /citas/{id}', async () => {
      const cita = virtualConfirmada();
      moverReloj(new Date(cita.fechaHora.getTime() - 10 * MS_MIN));
      conforme('POST', '/citas/{id}/iniciar-virtual', await iniciar(cita.id, esc.usuarios.vetA1), 200);

      const { data } = conforme('GET', '/citas/{id}', await pedir('get', `/api/citas/${cita.id}`, esc.usuarios.cliente1), 200);

      expect(data).toMatchObject({ estado: 'EN_CURSO', linkReunion: LINK });
    });

    it('422 FUERA_DE_VENTANA un día antes de la cita (la ventana abre 15 min antes)', async () => {
      const cita = virtualConfirmada({ fechaHora: enDias(1, 10, 0) });

      const res = await iniciar(cita.id, esc.usuarios.vetA1);

      expect(conforme('POST', '/citas/{id}/iniciar-virtual', res, 422).error.code).toBe('FUERA_DE_VENTANA');
      expect(db.$tabla('cita')[0].estado).toBe('CONFIRMADA');
    });

    it('422 NO_ES_VIRTUAL con una cita presencial y 422 TRANSICION_INVALIDA con una virtual aún PENDIENTE', async () => {
      const presencial = citaDirecta({ estado: 'CONFIRMADA' });
      expect(conforme('POST', '/citas/{id}/iniciar-virtual', await iniciar(presencial.id, esc.usuarios.vetA1), 422).error.code).toBe('NO_ES_VIRTUAL');

      const pendiente = virtualConfirmada({ estado: 'PENDIENTE', fechaHora: enDias(3, 10, 0) });
      expect(conforme('POST', '/citas/{id}/iniciar-virtual', await iniciar(pendiente.id, esc.usuarios.vetA1), 422).error.code).toBe('TRANSICION_INVALIDA');
    });

    it.each([
      ['403 NO_ES_VETERINARIO_ASIGNADO: otro veterinario de la clínica', 'vetA2', 403, 'NO_ES_VETERINARIO_ASIGNADO'],
      ['403 ROL_NO_PERMITIDO: el ADMIN_CLINICA no inicia videollamadas', 'adminA', 403, 'ROL_NO_PERMITIDO'],
      ['404 CITA_NO_ENCONTRADA: veterinario de otra clínica', 'vetB1', 404, 'CITA_NO_ENCONTRADA'],
    ])('%s', async (_nombre, quien, status, code) => {
      const cita = virtualConfirmada();

      const res = await iniciar(cita.id, esc.usuarios[quien]);

      expect(conforme('POST', '/citas/{id}/iniciar-virtual', res, status).error.code).toBe(code);
    });

    it('400 VALIDATION_ERROR con un id que no es UUID y 404 con una cita inexistente', async () => {
      const invalido = conforme('POST', '/citas/{id}/iniciar-virtual', await iniciar('no-es-uuid', esc.usuarios.vetA1), 400);
      validarContraComponente('ErrorValidacion', invalido);

      const noExiste = conforme('POST', '/citas/{id}/iniciar-virtual', await iniciar(crypto.randomUUID(), esc.usuarios.vetA1), 404);
      expect(noExiste.error.code).toBe('CITA_NO_ENCONTRADA');
    });
  });
});

describe('contrato: Solicitudes', () => {
  const bandeja = (quien, consulta = '') => pedir('get', `/api/citas/solicitudes${consulta}`, quien);

  describe('GET /citas/solicitudes', () => {
    it('200 de vetA1: cada elemento es una Cita completa + leida, enConflicto, vencida y cliente (nombre y email enmascarado)', async () => {
      citaDirecta();

      const cuerpo = conforme('GET', '/citas/solicitudes', await bandeja(esc.usuarios.vetA1), 200);

      expect(cuerpo.meta).toEqual({ total: 1, limite: 200 });
      const [item] = cuerpo.data;
      expect(item).toMatchObject({ estado: 'PENDIENTE', leida: false, enConflicto: false, vencida: false });
      expect(item.cliente).toEqual({ nombre: 'Cliente Uno', emailEnmascarado: 'c***@vet.test' });
      // la solicitud documenta TODOS los campos que devuelve (Cita + las cuatro extras)
      const { leida, enConflicto, vencida, cliente, ...cita } = item;
      citaSinCamposSinDocumentar(cita);
      expect(Object.keys(item).filter((k) => !Object.keys(spec.components.schemas.Cita.properties).includes(k)).sort()).toEqual(
        ['cliente', 'enConflicto', 'leida', 'vencida']
      );
    });

    it('200 de adminA con lista vacía, con incluirVencidas y con filtro por veterinario', async () => {
      expect(conforme('GET', '/citas/solicitudes', await bandeja(esc.usuarios.adminA), 200).data).toEqual([]);
      citaDirecta({ fechaHora: enMin(-30) });
      expect(conforme('GET', '/citas/solicitudes', await bandeja(esc.usuarios.adminA), 200).data).toEqual([]);
      const vencida = conforme('GET', '/citas/solicitudes', await bandeja(esc.usuarios.adminA, '?incluirVencidas=true'), 200).data;
      expect(vencida).toHaveLength(1);
      expect(vencida[0].vencida).toBe(true);
      const filtrada = conforme('GET', '/citas/solicitudes', await bandeja(esc.usuarios.adminA, `?incluirVencidas=true&veterinarioId=${esc.usuarios.vetA2.id}`), 200);
      expect(filtrada.data).toEqual([]);
    });

    it('200: una solicitud en conflicto con una CONFIRMADA sale con enConflicto true', async () => {
      citaDirecta({ estado: 'CONFIRMADA', mascotaId: esc.mascotas.michi.id });
      citaDirecta();

      const { data } = conforme('GET', '/citas/solicitudes', await bandeja(esc.usuarios.adminA), 200);

      expect(data).toHaveLength(1);
      expect(data[0].enConflicto).toBe(true);
    });

    it.each([
      ['400 VALIDATION_ERROR: veterinarioId no es UUID', '?veterinarioId=no-es-uuid', 'adminA', 400, 'VALIDATION_ERROR'],
      ['400 VALIDATION_ERROR: incluirVencidas fuera de true|false', '?incluirVencidas=quizas', 'adminA', 400, 'VALIDATION_ERROR'],
      ['403 ROL_NO_PERMITIDO: el CLIENTE no ve la bandeja', '', 'cliente1', 403, 'ROL_NO_PERMITIDO'],
      ['403 ROL_NO_PERMITIDO: el SUPER_ADMIN no ve la bandeja', '', 'superAdmin', 403, 'ROL_NO_PERMITIDO'],
      ['403 CLINICA_SUSPENDIDA: ADMIN de una clínica suspendida', '', 'adminS', 403, 'CLINICA_SUSPENDIDA'],
    ])('%s', async (_nombre, consulta, quien, status, code) => {
      const cuerpo = conforme('GET', '/citas/solicitudes', await bandeja(esc.usuarios[quien], consulta), status);
      expect(cuerpo.error.code).toBe(code);
      if (code === 'VALIDATION_ERROR') validarContraComponente('ErrorValidacion', cuerpo);
    });

    it('401 sin token', async () => {
      expect(conforme('GET', '/citas/solicitudes', await bandeja(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('GET /citas/solicitudes/resumen', () => {
    const resumen = (quien) => pedir('get', '/api/citas/solicitudes/resumen', quien);

    it('200: { pendientes, noLeidas } (cerrado, solo enteros)', async () => {
      citaDirecta();
      citaDirecta({ mascotaId: esc.mascotas.michi.id, fechaHora: enDias(3, 10, 0), leidaEn: AHORA });

      const { data } = conforme('GET', '/citas/solicitudes/resumen', await resumen(esc.usuarios.vetA1), 200);

      expect(data).toEqual({ pendientes: 2, noLeidas: 1 });
      validarContraComponente('ResumenSolicitudes', data);
    });

    it.each([
      ['403 ROL_NO_PERMITIDO: CLIENTE', 'cliente1', 403, 'ROL_NO_PERMITIDO'],
      ['403 ROL_NO_PERMITIDO: SUPER_ADMIN', 'superAdmin', 403, 'ROL_NO_PERMITIDO'],
      ['403 CLINICA_SUSPENDIDA: clínica suspendida', 'adminS', 403, 'CLINICA_SUSPENDIDA'],
    ])('%s', async (_nombre, quien, status, code) => {
      expect(conforme('GET', '/citas/solicitudes/resumen', await resumen(esc.usuarios[quien]), status).error.code).toBe(code);
    });

    it('401 sin token', async () => {
      expect(conforme('GET', '/citas/solicitudes/resumen', await resumen(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('PATCH /citas/{id}/leida', () => {
    const leer = (id, quien) => pedir('patch', `/api/citas/${id}/leida`, quien);

    it('200: el veterinario asignado la marca; repetirla es idempotente (mismo leidaEn)', async () => {
      const cita = citaDirecta();

      const primera = conforme('PATCH', '/citas/{id}/leida', await leer(cita.id, esc.usuarios.vetA1), 200).data;
      const segunda = conforme('PATCH', '/citas/{id}/leida', await leer(cita.id, esc.usuarios.vetA1), 200).data;

      expect(primera).toMatchObject({ estado: 'PENDIENTE', leidaEn: AHORA.toISOString() });
      expect(segunda.leidaEn).toBe(primera.leidaEn);
      citaSinCamposSinDocumentar(primera);
    });

    it.each([
      ['403 ROL_NO_PERMITIDO: el ADMIN_CLINICA no la marca', 'adminA', 403, 'ROL_NO_PERMITIDO'],
      ['403 ROL_NO_PERMITIDO: el CLIENTE', 'cliente1', 403, 'ROL_NO_PERMITIDO'],
      ['403 NO_ES_VETERINARIO_ASIGNADO: otro veterinario de la clínica', 'vetA2', 403, 'NO_ES_VETERINARIO_ASIGNADO'],
      ['404 CITA_NO_ENCONTRADA: veterinario de otra clínica', 'vetB1', 404, 'CITA_NO_ENCONTRADA'],
    ])('%s', async (_nombre, quien, status, code) => {
      const cita = citaDirecta();

      expect(conforme('PATCH', '/citas/{id}/leida', await leer(cita.id, esc.usuarios[quien]), status).error.code).toBe(code);
      expect(db.$tabla('cita')[0].leidaEn).toBeNull();
    });

    it('404 con una cita inexistente, 400 con un id que no es UUID y 401 sin token', async () => {
      expect(conforme('PATCH', '/citas/{id}/leida', await leer(crypto.randomUUID(), esc.usuarios.vetA1), 404).error.code).toBe('CITA_NO_ENCONTRADA');
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/citas/{id}/leida', await leer('no-es-uuid', esc.usuarios.vetA1), 400));
      expect(conforme('PATCH', '/citas/{id}/leida', await leer(crypto.randomUUID(), undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });
});

describe('contrato: Pacientes', () => {
  const CAMPOS_PACIENTE = ['emailEnmascarado', 'id', 'mascotas', 'nombre'];
  const listar = (quien, consulta = '') => pedir('get', `/api/pacientes${consulta}`, quien);
  const buscar = (quien, email) => pedir('get', `/api/pacientes/buscar?email=${encodeURIComponent(email)}`, quien);

  describe('GET /pacientes', () => {
    it('200: clientes con citas en la clínica (esquema cerrado; correo enmascarado, sin teléfono ni correo completo)', async () => {
      citaDirecta();

      const res = await listar(esc.usuarios.adminA);

      const cuerpo = conforme('GET', '/pacientes', res, 200);
      expect(cuerpo.meta).toEqual({ total: 1, limite: 100 });
      expect(Object.keys(cuerpo.data[0]).sort()).toEqual(CAMPOS_PACIENTE);
      expect(cuerpo.data[0].emailEnmascarado).toBe('c***@vet.test');
      expect(res.text).not.toContain(EMAILS.cliente1);
      validarContraComponente('Paciente', cuerpo.data[0]);
    });

    it('200 con q (filtro por nombre) y con lista vacía', async () => {
      expect(conforme('GET', '/pacientes', await listar(esc.usuarios.vetA1), 200).data).toEqual([]);
      citaDirecta();
      expect(conforme('GET', '/pacientes', await listar(esc.usuarios.vetA1, '?q=uno'), 200).data).toHaveLength(1);
      expect(conforme('GET', '/pacientes', await listar(esc.usuarios.vetA1, '?q=zzz'), 200).data).toEqual([]);
    });

    it.each([
      ['400 VALIDATION_ERROR: q de 81 caracteres', `?q=${'a'.repeat(81)}`, 'adminA', 400, 'VALIDATION_ERROR'],
      ['403 ROL_NO_PERMITIDO: CLIENTE', '', 'cliente1', 403, 'ROL_NO_PERMITIDO'],
      ['403 ROL_NO_PERMITIDO: SUPER_ADMIN', '', 'superAdmin', 403, 'ROL_NO_PERMITIDO'],
      ['403 CLINICA_SUSPENDIDA: clínica suspendida', '', 'adminS', 403, 'CLINICA_SUSPENDIDA'],
    ])('%s', async (_nombre, consulta, quien, status, code) => {
      const cuerpo = conforme('GET', '/pacientes', await listar(esc.usuarios[quien], consulta), status);
      expect(cuerpo.error.code).toBe(code);
      if (code === 'VALIDATION_ERROR') validarContraComponente('ErrorValidacion', cuerpo);
    });

    it('401 sin token', async () => {
      expect(conforme('GET', '/pacientes', await listar(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('GET /pacientes/buscar', () => {
    it('200: nombre y mascotas del cliente con correo exacto (sin teléfono ni correo), aunque no tenga citas', async () => {
      const res = await buscar(esc.usuarios.adminA, EMAILS.cliente2);

      const { data } = conforme('GET', '/pacientes/buscar', res, 200);

      expect(Object.keys(data).sort()).toEqual(['id', 'mascotas', 'nombre']);
      expect(data).toMatchObject({ id: esc.usuarios.cliente2.id, nombre: 'Cliente Dos' });
      expect(res.text).not.toContain(EMAILS.cliente2);
      validarContraComponente('PacienteEncontrado', data);
    });

    it.each([
      ['404 PACIENTE_NO_ENCONTRADO: correo que no existe', 'nadie@vet.test', 'adminA', 404, 'PACIENTE_NO_ENCONTRADO'],
      ['404 PACIENTE_NO_ENCONTRADO: cliente desactivado', EMAILS.clienteInactivo, 'adminA', 404, 'PACIENTE_NO_ENCONTRADO'],
      ['400 VALIDATION_ERROR: correo mal formado', 'no-es-correo', 'adminA', 400, 'VALIDATION_ERROR'],
      ['403 ROL_NO_PERMITIDO: CLIENTE', EMAILS.cliente2, 'cliente1', 403, 'ROL_NO_PERMITIDO'],
      ['403 CLINICA_SUSPENDIDA: clínica suspendida', EMAILS.cliente2, 'adminS', 403, 'CLINICA_SUSPENDIDA'],
    ])('%s', async (_nombre, email, quien, status, code) => {
      const cuerpo = conforme('GET', '/pacientes/buscar', await buscar(esc.usuarios[quien], email), status);
      expect(cuerpo.error.code).toBe(code);
      if (code === 'VALIDATION_ERROR') validarContraComponente('ErrorValidacion', cuerpo);
    });

    it('400 VALIDATION_ERROR sin el parámetro email y 401 sin token', async () => {
      const sin = conforme('GET', '/pacientes/buscar', await pedir('get', '/api/pacientes/buscar', esc.usuarios.adminA), 400);
      expect(campos(sin)).toEqual(['email']);
      expect(conforme('GET', '/pacientes/buscar', await buscar(undefined, EMAILS.cliente2), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });
});

// =================================================================================================
// Veterinarios (equipo de la clínica)
// =================================================================================================

describe('contrato: Veterinarios', () => {
  const CAMPOS_VETERINARIO = ['activo', 'clinicaId', 'createdAt', 'email', 'id', 'nombre', 'rol', 'telefono', 'updatedAt'];
  const nuevo = { nombre: 'Dra. Rosa Quispe', email: 'rosa.quispe@vet.test', password: 'ClaveInicial2030', telefono: '+51 987 654 321' };
  const camposUnicos = (cuerpoError) => [...new Set(campos(cuerpoError))];
  const login = (email, password) => pedir('post', '/api/auth/login', undefined, { email, password });

  /** Veterinario con el contrato completo: 9 campos exactos, rol fijo y nunca `password`. */
  const veterinarioConforme = (vet) => {
    expect(Object.keys(vet).sort()).toEqual(CAMPOS_VETERINARIO);
    sinCamposSinDocumentar('Veterinario', vet);
    validarContraComponente('Veterinario', vet);
    expect(vet.rol).toBe('VETERINARIO');
    expect('password' in vet).toBe(false);
  };

  describe('GET /veterinarios', () => {
    const listar = (quien) => pedir('get', '/api/veterinarios', quien);

    it('200 de adminA: SUS veterinarios (activos e inactivos, sin el admin ni clientes) ordenados por nombre, con `meta.total` y sin password', async () => {
      const res = await listar(esc.usuarios.adminA);

      const cuerpo = conforme('GET', '/veterinarios', res, 200);
      expect(cuerpo.message).toBe('Veterinarios obtenidos');
      expect(cuerpo.data.map((v) => v.id).sort()).toEqual([esc.usuarios.vetA1.id, esc.usuarios.vetA2.id, esc.usuarios.vetAInactivo.id].sort());
      expect(cuerpo.data.map((v) => v.nombre)).toEqual([...cuerpo.data.map((v) => v.nombre)].sort());
      expect(cuerpo.data.find((v) => v.id === esc.usuarios.vetAInactivo.id).activo).toBe(false);
      expect(cuerpo.meta).toEqual({ total: 3 });
      cuerpo.data.forEach(veterinarioConforme);
      noFiltraPassword(res);
    });

    it('200 de adminB: solo el veterinario de SU clínica (no ve los de A)', async () => {
      const cuerpo = conforme('GET', '/veterinarios', await listar(esc.usuarios.adminB), 200);

      expect(cuerpo.data.map((v) => v.id)).toEqual([esc.usuarios.vetB1.id]);
      expect(cuerpo.meta).toEqual({ total: 1 });
    });

    it('200 con `data` vacío y `meta.total` 0 si la clínica aún no tiene veterinarios (no es un error)', async () => {
      const clinica = crearClinica(db, { nombre: 'Clínica Nueva', slug: 'clinica-nueva' });
      const admin = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: clinica.id });

      const cuerpo = conforme('GET', '/veterinarios', await listar(admin), 200);

      expect(cuerpo.data).toEqual([]);
      expect(cuerpo.meta).toEqual({ total: 0 });
    });

    it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s (solo el ADMIN_CLINICA gestiona el equipo)', async (quien) => {
      expect(conforme('GET', '/veterinarios', await listar(esc.usuarios[quien]), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('403 CLINICA_SUSPENDIDA para el administrador de una clínica suspendida y 401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('GET', '/veterinarios', await listar(esc.usuarios.adminS), 403).error.code).toBe('CLINICA_SUSPENDIDA');
      expect(conforme('GET', '/veterinarios', await listar(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('500 ERROR_INTERNO ante un fallo inesperado (sin filtrar el mensaje)', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'findMany', new Error('boom'));

      const res = await listar(esc.usuarios.adminA);

      expect(conforme('GET', '/veterinarios', res, 500).error.code).toBe('ERROR_INTERNO');
      expect(res.text).not.toContain('boom');
    });
  });

  describe('POST /veterinarios', () => {
    const crear = (quien, body) => pedir('post', '/api/veterinarios', quien, body);

    it('201 con todos los campos: Veterinario de SU clínica, rol fijo VETERINARIO, activo y SIN password', async () => {
      const res = await crear(esc.usuarios.adminA, nuevo);

      const cuerpo = conforme('POST', '/veterinarios', res, 201);
      expect(cuerpo.message).toBe('Veterinario creado');
      expect(cuerpo.data).toMatchObject({ nombre: nuevo.nombre, email: nuevo.email, telefono: nuevo.telefono, rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id, activo: true });
      veterinarioConforme(cuerpo.data);
      noFiltraPassword(res);
      expect(db.$tabla('usuario')).toHaveLength(12);
    });

    it('201 solo con los obligatorios: `telefono` es null; el veterinario creado inicia sesión y aparece en el catálogo público', async () => {
      const { telefono, ...minimo } = nuevo;

      const { data } = conforme('POST', '/veterinarios', await crear(esc.usuarios.adminA, minimo), 201);
      expect(data.telefono).toBeNull();
      veterinarioConforme(data);

      const sesion = conforme('POST', '/auth/login', await login(nuevo.email, nuevo.password), 200);
      expect(sesion.data.usuario).toMatchObject({ rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id });

      const publico = conforme('GET', '/public/clinicas/{clinicaId}/veterinarios', await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/veterinarios`), 200);
      expect(publico.data.map((v) => v.id)).toContain(data.id);
    });

    it.each([
      ['el mismo correo de otro veterinario', () => EMAILS.vetA1],
      ['un correo de OTRA clínica (el correo es único en toda la plataforma)', () => EMAILS.vetB1],
      ['un correo que solo cambia en mayúsculas', () => EMAILS.adminA.toUpperCase()],
    ])('409 EMAIL_DUPLICADO con %s (y no se crea nada)', async (_nombre, email) => {
      const res = await crear(esc.usuarios.adminA, { ...nuevo, email: email() });

      expect(conforme('POST', '/veterinarios', res, 409).error.code).toBe('EMAIL_DUPLICADO');
      expect(db.$tabla('usuario')).toHaveLength(11);
    });

    it.each([
      ['`rol` en el cuerpo (.strict(): el rol es siempre VETERINARIO)', { rol: 'ADMIN_CLINICA' }, ['rol']],
      ['`clinicaId` en el cuerpo (.strict(): la clínica sale del token)', { clinicaId: crypto.randomUUID() }, ['clinicaId']],
      ['contraseña de 7 caracteres', { password: '1234567' }, ['password']],
      ['contraseña de 73 caracteres', { password: 'x'.repeat(73) }, ['password']],
      ['correo inválido', { email: 'no-es-un-correo' }, ['email']],
      ['nombre de un carácter', { nombre: 'X' }, ['nombre']],
      ['teléfono de 5 caracteres', { telefono: '12345' }, ['telefono']],
    ])('400 VALIDATION_ERROR con %s: ErrorValidacion con campos %j', async (_nombre, extra, esperados) => {
      const res = await crear(esc.usuarios.adminA, { ...nuevo, ...extra });

      const cuerpo = conforme('POST', '/veterinarios', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(camposUnicos(cuerpo)).toEqual(esperados);
      expect(db.$tabla('usuario')).toHaveLength(11); // no se creó nada
    });

    it('400 VALIDATION_ERROR sin contraseña y 400 JSON_INVALIDO con un cuerpo que no es JSON', async () => {
      const { password, ...sinClave } = nuevo;
      const faltante = conforme('POST', '/veterinarios', await crear(esc.usuarios.adminA, sinClave), 400);
      validarContraComponente('ErrorValidacion', faltante);
      expect(campos(faltante)).toEqual(['password']);

      const roto = await api()
        .post('/api/veterinarios')
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'application/json')
        .send('{"nombre": ');
      expect(conforme('POST', '/veterinarios', roto, 400).error.code).toBe('JSON_INVALIDO');
    });

    it('413 PAYLOAD_DEMASIADO_GRANDE con más de 100 kb', async () => {
      const res = await crear(esc.usuarios.adminA, { ...nuevo, nombre: 'x'.repeat(101 * 1024) });

      expect(conforme('POST', '/veterinarios', res, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s (y no se crea nada)', async (quien) => {
      const res = await crear(esc.usuarios[quien], nuevo);

      expect(conforme('POST', '/veterinarios', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(db.$tabla('usuario')).toHaveLength(11);
    });

    it('403 CLINICA_SUSPENDIDA para el administrador de una clínica suspendida y 401 sin token', async () => {
      expect(conforme('POST', '/veterinarios', await crear(esc.usuarios.adminS, nuevo), 403).error.code).toBe('CLINICA_SUSPENDIDA');
      expect(conforme('POST', '/veterinarios', await crear(undefined, nuevo), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('GET /veterinarios/{id}', () => {
    const obtener = (id, quien) => pedir('get', `/api/veterinarios/${id}`, quien);

    it('200 de adminA: la ficha completa de vetA1 (9 campos, sin password)', async () => {
      const res = await obtener(esc.usuarios.vetA1.id, esc.usuarios.adminA);

      const cuerpo = conforme('GET', '/veterinarios/{id}', res, 200);
      expect(cuerpo.message).toBe('Veterinario obtenido');
      expect(cuerpo.data).toMatchObject({ id: esc.usuarios.vetA1.id, nombre: 'Vet A1', email: EMAILS.vetA1, clinicaId: esc.clinicas.A.id, activo: true });
      veterinarioConforme(cuerpo.data);
      noFiltraPassword(res);
    });

    it('200 también para un veterinario inactivo (el admin lo ve para poder reactivarlo)', async () => {
      const { data } = conforme('GET', '/veterinarios/{id}', await obtener(esc.usuarios.vetAInactivo.id, esc.usuarios.adminA), 200);

      expect(data.activo).toBe(false);
      veterinarioConforme(data);
    });

    it.each([
      ['un veterinario de OTRA clínica (no se distingue de que no exista)', () => esc.usuarios.vetB1.id],
      ['el id del propio administrador (no es un veterinario)', () => esc.usuarios.adminA.id],
      ['el id de un cliente', () => esc.usuarios.cliente1.id],
      ['un UUID que no existe', () => crypto.randomUUID()],
    ])('404 VETERINARIO_NO_ENCONTRADO con %s', async (_nombre, id) => {
      const res = await obtener(id(), esc.usuarios.adminA);

      expect(conforme('GET', '/veterinarios/{id}', res, 404).error.code).toBe('VETERINARIO_NO_ENCONTRADO');
    });

    it('400 VALIDATION_ERROR con un id que no es UUID: ErrorValidacion con campo `id`', async () => {
      const cuerpo = conforme('GET', '/veterinarios/{id}', await obtener('no-es-uuid', esc.usuarios.adminA), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['id']);
    });

    it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      expect(conforme('GET', '/veterinarios/{id}', await obtener(esc.usuarios.vetA2.id, esc.usuarios[quien]), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('403 CLINICA_SUSPENDIDA para el administrador de una clínica suspendida y 401 sin token', async () => {
      expect(conforme('GET', '/veterinarios/{id}', await obtener(esc.usuarios.vetA1.id, esc.usuarios.adminS), 403).error.code).toBe('CLINICA_SUSPENDIDA');
      expect(conforme('GET', '/veterinarios/{id}', await obtener(esc.usuarios.vetA1.id), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('PUT /veterinarios/{id}', () => {
    const reemplazar = (id, quien, body) => pedir('put', `/api/veterinarios/${id}`, quien, body);

    it('200 sin `password`: reemplazo (el `telefono` omitido queda en null) y la contraseña NO cambia', async () => {
      const res = await reemplazar(esc.usuarios.vetA1.id, esc.usuarios.adminA, { nombre: 'Vet A1 Renombrado', email: 'vet.a1.nuevo@vet.test' });

      const cuerpo = conforme('PUT', '/veterinarios/{id}', res, 200);
      expect(cuerpo.message).toBe('Veterinario actualizado');
      expect(cuerpo.data).toMatchObject({ id: esc.usuarios.vetA1.id, nombre: 'Vet A1 Renombrado', email: 'vet.a1.nuevo@vet.test', telefono: null, rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id });
      veterinarioConforme(cuerpo.data);
      noFiltraPassword(res);

      conforme('POST', '/auth/login', await login('vet.a1.nuevo@vet.test', PASSWORD), 200); // la contraseña se conserva
    });

    it('200 con `password`: restablece la contraseña (entra con la nueva, no con la vieja) y el correo propio no cuenta como duplicado', async () => {
      const body = { nombre: 'Vet A1', email: EMAILS.vetA1, telefono: '+51 999 111 222', password: 'Restablecida2030' };

      const cuerpo = conforme('PUT', '/veterinarios/{id}', await reemplazar(esc.usuarios.vetA1.id, esc.usuarios.adminA, body), 200);
      expect(cuerpo.data).toMatchObject({ telefono: '+51 999 111 222', email: EMAILS.vetA1 });
      veterinarioConforme(cuerpo.data);

      conforme('POST', '/auth/login', await login(EMAILS.vetA1, 'Restablecida2030'), 200);
      expect(conforme('POST', '/auth/login', await login(EMAILS.vetA1, PASSWORD), 401).error.code).toBe('CREDENCIALES_INVALIDAS');
    });

    it('409 EMAIL_DUPLICADO al usar el correo de otro usuario (y no se modifica)', async () => {
      const res = await reemplazar(esc.usuarios.vetA1.id, esc.usuarios.adminA, { nombre: 'Vet A1', email: EMAILS.vetA2.toUpperCase() });

      expect(conforme('PUT', '/veterinarios/{id}', res, 409).error.code).toBe('EMAIL_DUPLICADO');
      expect(db.$tabla('usuario').find((u) => u.id === esc.usuarios.vetA1.id).email).toBe(EMAILS.vetA1);
    });

    it.each([
      ['un veterinario de OTRA clínica', () => esc.usuarios.vetB1.id],
      ['el id del propio administrador', () => esc.usuarios.adminA.id],
      ['un UUID que no existe', () => crypto.randomUUID()],
    ])('404 VETERINARIO_NO_ENCONTRADO con %s (y no se modifica nada)', async (_nombre, id) => {
      const antes = JSON.stringify(db.$tabla('usuario'));

      const res = await reemplazar(id(), esc.usuarios.adminA, { nombre: 'Robado', email: 'robado@vet.test' });

      expect(conforme('PUT', '/veterinarios/{id}', res, 404).error.code).toBe('VETERINARIO_NO_ENCONTRADO');
      expect(JSON.stringify(db.$tabla('usuario'))).toBe(antes);
    });

    it.each([
      ['falta el correo (obligatorio en el reemplazo)', { nombre: 'Vet A1' }, ['email']],
      ['`activo` en el cuerpo (se cambia con PATCH /estado)', { nombre: 'Vet A1', email: 'x@vet.test', activo: false }, ['activo']],
      ['`rol` en el cuerpo', { nombre: 'Vet A1', email: 'x@vet.test', rol: 'ADMIN_CLINICA' }, ['rol']],
      ['contraseña de 7 caracteres', { nombre: 'Vet A1', email: 'x@vet.test', password: '1234567' }, ['password']],
    ])('400 VALIDATION_ERROR si %s: ErrorValidacion con campos %j', async (_nombre, body, esperados) => {
      const cuerpo = conforme('PUT', '/veterinarios/{id}', await reemplazar(esc.usuarios.vetA1.id, esc.usuarios.adminA, body), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(esperados);
    });

    it('400 JSON_INVALIDO y 413 PAYLOAD_DEMASIADO_GRANDE', async () => {
      const roto = await api()
        .put(`/api/veterinarios/${esc.usuarios.vetA1.id}`)
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'application/json')
        .send('{"nombre": ');
      expect(conforme('PUT', '/veterinarios/{id}', roto, 400).error.code).toBe('JSON_INVALIDO');

      const grande = await reemplazar(esc.usuarios.vetA1.id, esc.usuarios.adminA, { nombre: 'x'.repeat(101 * 1024), email: 'x@vet.test' });
      expect(conforme('PUT', '/veterinarios/{id}', grande, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s', async (quien) => {
      const res = await reemplazar(esc.usuarios.vetA2.id, esc.usuarios[quien], { nombre: 'Vet A2', email: EMAILS.vetA2 });

      expect(conforme('PUT', '/veterinarios/{id}', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('PATCH /veterinarios/{id}/estado', () => {
    const cambiar = (id, quien, body) => pedir('patch', `/api/veterinarios/${id}/estado`, quien, body);

    it('200 al desactivar sin citas pendientes: "Veterinario desactivado"; su token deja de valer (401 USUARIO_INACTIVO) y no puede entrar (403)', async () => {
      const res = await cambiar(esc.usuarios.vetA2.id, esc.usuarios.adminA, { activo: false });

      const cuerpo = conforme('PATCH', '/veterinarios/{id}/estado', res, 200);
      expect(cuerpo.message).toBe('Veterinario desactivado');
      expect(cuerpo.data).toMatchObject({ id: esc.usuarios.vetA2.id, activo: false });
      veterinarioConforme(cuerpo.data);

      expect(conforme('GET', '/auth/me', await pedir('get', '/api/auth/me', esc.usuarios.vetA2), 401).error.code).toBe('USUARIO_INACTIVO');
      expect(conforme('POST', '/auth/login', await login(EMAILS.vetA2, PASSWORD), 403).error.code).toBe('USUARIO_INACTIVO');
    });

    it('200 al desactivar con citas solo COMPLETADA, CANCELADA o NO_ASISTIO (no bloquean)', async () => {
      citaDirecta({ estado: 'COMPLETADA' });
      citaDirecta({ estado: 'CANCELADA', motivoCancelacion: 'No podré asistir' });
      citaDirecta({ estado: 'NO_ASISTIO' });

      const { data } = conforme('PATCH', '/veterinarios/{id}/estado', await cambiar(esc.usuarios.vetA1.id, esc.usuarios.adminA, { activo: false }), 200);

      expect(data.activo).toBe(false);
    });

    it('200 al reactivar a un veterinario inactivo: "Veterinario activado"; y repetir el mismo estado también es 200', async () => {
      const cuerpo = conforme('PATCH', '/veterinarios/{id}/estado', await cambiar(esc.usuarios.vetAInactivo.id, esc.usuarios.adminA, { activo: true }), 200);
      expect(cuerpo.message).toBe('Veterinario activado');
      expect(cuerpo.data.activo).toBe(true);

      const repetido = conforme('PATCH', '/veterinarios/{id}/estado', await cambiar(esc.usuarios.vetAInactivo.id, esc.usuarios.adminA, { activo: true }), 200);
      expect(repetido.data.activo).toBe(true);
    });

    it.each([
      ['PENDIENTE', ['PENDIENTE'], 1],
      ['CONFIRMADA', ['CONFIRMADA'], 1],
      ['EN_CURSO', ['EN_CURSO'], 1],
      ['varias (PENDIENTE y EN_CURSO, más una COMPLETADA que no cuenta)', ['PENDIENTE', 'EN_CURSO', 'COMPLETADA'], 2],
    ])('409 VETERINARIO_CON_CITAS_PENDIENTES con citas %s: `details.citasPendientes` = %i y el veterinario sigue activo', async (_nombre, estados, esperadas) => {
      estados.forEach((estado, i) => citaDirecta({ estado, fechaHora: enDias(2 + i, 10, 0) }));

      const res = await cambiar(esc.usuarios.vetA1.id, esc.usuarios.adminA, { activo: false });

      const cuerpo = conforme('PATCH', '/veterinarios/{id}/estado', res, 409);
      expect(cuerpo.error.code).toBe('VETERINARIO_CON_CITAS_PENDIENTES');
      expect(cuerpo.error.details).toEqual({ citasPendientes: esperadas });
      // El `details` real tiene la misma forma que el ejemplo documentado.
      const ejemplo = spec.paths['/veterinarios/{id}/estado'].patch.responses['409'].content['application/json'].examples.VETERINARIO_CON_CITAS_PENDIENTES;
      expect(Object.keys(cuerpo.error.details)).toEqual(Object.keys(ejemplo.value.error.details));
      expect(typeof cuerpo.error.details.citasPendientes).toBe(typeof ejemplo.value.error.details.citasPendientes);
      expect(db.$tabla('usuario').find((u) => u.id === esc.usuarios.vetA1.id).activo).toBe(true);
    });

    it('404 VETERINARIO_NO_ENCONTRADO con un veterinario de otra clínica, un cliente o un UUID que no existe', async () => {
      for (const id of [esc.usuarios.vetB1.id, esc.usuarios.cliente1.id, crypto.randomUUID()]) {
        const res = await cambiar(id, esc.usuarios.adminA, { activo: false });
        expect(conforme('PATCH', '/veterinarios/{id}/estado', res, 404).error.code).toBe('VETERINARIO_NO_ENCONTRADO');
      }
      expect(db.$tabla('usuario').find((u) => u.id === esc.usuarios.vetB1.id).activo).toBe(true);
    });

    it.each([
      ['`activo` que no es booleano', { activo: 'no' }, ['activo']],
      ['cuerpo vacío', {}, ['activo']],
      ['campo no permitido (.strict())', { activo: true, nombre: 'Otro' }, ['nombre']],
    ])('400 VALIDATION_ERROR con %s: ErrorValidacion con campos %j', async (_nombre, body, esperados) => {
      const cuerpo = conforme('PATCH', '/veterinarios/{id}/estado', await cambiar(esc.usuarios.vetA1.id, esc.usuarios.adminA, body), 400);

      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(esperados);
    });

    it('400 JSON_INVALIDO y 413 PAYLOAD_DEMASIADO_GRANDE', async () => {
      const roto = await api()
        .patch(`/api/veterinarios/${esc.usuarios.vetA1.id}/estado`)
        .set('Authorization', bearer(esc.usuarios.adminA))
        .set('Content-Type', 'application/json')
        .send('{"activo": ');
      expect(conforme('PATCH', '/veterinarios/{id}/estado', roto, 400).error.code).toBe('JSON_INVALIDO');

      const grande = await cambiar(esc.usuarios.vetA1.id, esc.usuarios.adminA, { activo: 'x'.repeat(101 * 1024) });
      expect(conforme('PATCH', '/veterinarios/{id}/estado', grande, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it.each(['vetA1', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s (y el veterinario no cambia)', async (quien) => {
      const res = await cambiar(esc.usuarios.vetA2.id, esc.usuarios[quien], { activo: false });

      expect(conforme('PATCH', '/veterinarios/{id}/estado', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(db.$tabla('usuario').find((u) => u.id === esc.usuarios.vetA2.id).activo).toBe(true);
    });
  });
});

// =================================================================================================
// Historia clínica
// =================================================================================================

describe('contrato: Historia clínica', () => {
  const CAMPOS_HISTORIA = ['citaId', 'createdAt', 'diagnostico', 'editableHasta', 'id', 'observaciones', 'receta', 'updatedAt'];
  const CAMPOS_ENTRADA = [...CAMPOS_HISTORIA, 'cita'].sort();
  const MS_HORA = 60 * 60 * 1000;
  const VENTANA_MS = 72 * MS_HORA;
  const contenido = { diagnostico: 'Gastroenteritis leve', receta: 'Dieta blanda 3 días', observaciones: 'Control en una semana' };
  const camposUnicos = (cuerpoError) => [...new Set(campos(cuerpoError))];

  const enCurso = (over = {}) => citaDirecta({ estado: 'EN_CURSO', ...over });
  const registrar = (citaId, quien, body = contenido) => pedir('post', `/api/citas/${citaId}/historia`, quien, body);
  const leer = (citaId, quien) => pedir('get', `/api/citas/${citaId}/historia`, quien);
  const reemplazar = (citaId, quien, body = contenido) => pedir('put', `/api/citas/${citaId}/historia`, quien, body);
  const historial = (mascotaId, quien) => pedir('get', `/api/mascotas/${mascotaId}/historial`, quien);

  /** Historia con el contrato completo: 8 campos exactos y plazo de edición = createdAt + 72 h. */
  const historiaConforme = (historia) => {
    expect(Object.keys(historia).sort()).toEqual(CAMPOS_HISTORIA);
    sinCamposSinDocumentar('HistoriaClinica', historia);
    validarContraComponente('HistoriaClinica', historia);
    expect(new Date(historia.editableHasta).getTime()).toBe(new Date(historia.createdAt).getTime() + VENTANA_MS);
  };

  /** Entrada del historial: la historia más el resumen cerrado de su cita. */
  const entradaConforme = (entrada) => {
    expect(Object.keys(entrada).sort()).toEqual(CAMPOS_ENTRADA);
    sinCamposSinDocumentar('EntradaHistorial', entrada);
    const { cita } = spec.components.schemas.EntradaHistorial.properties;
    expect(Object.keys(entrada.cita).filter((c) => !(c in cita.properties))).toEqual([]);
    for (const clave of ['clinica', 'servicio', 'veterinario']) {
      expect(Object.keys(entrada.cita[clave]).filter((c) => !(c in cita.properties[clave].properties))).toEqual([]);
    }
    validarContraComponente('EntradaHistorial', entrada);
  };

  describe('POST /citas/{id}/historia', () => {
    it('201 de vetA1 sobre su cita EN_CURSO: HistoriaClinica con `receta` y `observaciones` null y `editableHasta` = ahora + 72 h', async () => {
      const cita = enCurso();

      const res = await registrar(cita.id, esc.usuarios.vetA1, { diagnostico: 'Otitis externa' });

      const cuerpo = conforme('POST', '/citas/{id}/historia', res, 201);
      expect(cuerpo.message).toBe('Historia clínica registrada');
      expect(cuerpo.data).toMatchObject({ citaId: cita.id, diagnostico: 'Otitis externa', receta: null, observaciones: null });
      historiaConforme(cuerpo.data);
      expect(cuerpo.data.editableHasta).toBe(new Date(AHORA.getTime() + VENTANA_MS).toISOString());
      expect(db.$tabla('historiaClinica')).toHaveLength(1);
    });

    it('201 sobre una cita COMPLETADA con todos los campos (los textos se guardan recortados y el vacío queda en null)', async () => {
      const cita = citaDirecta({ estado: 'COMPLETADA' });

      const res = await registrar(cita.id, esc.usuarios.vetA1, { diagnostico: '  Gastroenteritis leve  ', receta: ' Dieta blanda ', observaciones: '' });

      const { data } = conforme('POST', '/citas/{id}/historia', res, 201);
      expect(data).toMatchObject({ diagnostico: 'Gastroenteritis leve', receta: 'Dieta blanda', observaciones: null });
      historiaConforme(data);
    });

    it('409 HISTORIA_YA_EXISTE al registrar una segunda vez la historia de la misma cita (queda una sola)', async () => {
      const cita = enCurso();
      conforme('POST', '/citas/{id}/historia', await registrar(cita.id, esc.usuarios.vetA1), 201);

      const res = await registrar(cita.id, esc.usuarios.vetA1, { diagnostico: 'Otro diagnóstico' });

      expect(conforme('POST', '/citas/{id}/historia', res, 409).error.code).toBe('HISTORIA_YA_EXISTE');
      expect(db.$tabla('historiaClinica')).toHaveLength(1);
      expect(db.$tabla('historiaClinica')[0].diagnostico).toBe(contenido.diagnostico);
    });

    it.each(['PENDIENTE', 'CONFIRMADA', 'CANCELADA', 'NO_ASISTIO'])('422 HISTORIA_NO_PERMITIDA con la cita %s (solo EN_CURSO o COMPLETADA)', async (estado) => {
      const cita = citaDirecta({ estado });

      const res = await registrar(cita.id, esc.usuarios.vetA1);

      expect(conforme('POST', '/citas/{id}/historia', res, 422).error.code).toBe('HISTORIA_NO_PERMITIDA');
      expect(db.$tabla('historiaClinica')).toHaveLength(0);
    });

    it('403 NO_ES_VETERINARIO_ASIGNADO con otro veterinario de la misma clínica', async () => {
      const cita = enCurso();

      const res = await registrar(cita.id, esc.usuarios.vetA2);

      expect(conforme('POST', '/citas/{id}/historia', res, 403).error.code).toBe('NO_ES_VETERINARIO_ASIGNADO');
      expect(db.$tabla('historiaClinica')).toHaveLength(0);
    });

    it.each(['adminA', 'cliente1', 'superAdmin'])('403 ROL_NO_PERMITIDO para %s (solo el veterinario registra la historia)', async (quien) => {
      const cita = enCurso();

      const res = await registrar(cita.id, esc.usuarios[quien]);

      expect(conforme('POST', '/citas/{id}/historia', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
    });

    it('403 CLINICA_SUSPENDIDA para un veterinario de una clínica suspendida y 401 TOKEN_INVALIDO sin token', async () => {
      const vetS = crearUsuario(db, 'VETERINARIO', { clinicaId: esc.clinicas.S.id });

      expect(conforme('POST', '/citas/{id}/historia', await registrar(crypto.randomUUID(), vetS), 403).error.code).toBe('CLINICA_SUSPENDIDA');
      expect(conforme('POST', '/citas/{id}/historia', await registrar(crypto.randomUUID(), undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it.each([
      ['una cita de OTRA clínica (no se distingue)', 'vetB1', () => enCurso().id],
      ['un UUID de cita que no existe', 'vetA1', () => crypto.randomUUID()],
    ])('404 CITA_NO_ENCONTRADA con %s', async (_nombre, quien, citaId) => {
      const res = await registrar(citaId(), esc.usuarios[quien]);

      expect(conforme('POST', '/citas/{id}/historia', res, 404).error.code).toBe('CITA_NO_ENCONTRADA');
      expect(db.$tabla('historiaClinica')).toHaveLength(0);
    });

    it.each([
      ['diagnóstico de 2 caracteres', { diagnostico: 'ab' }, ['diagnostico']],
      ['diagnóstico de 5001 caracteres', { diagnostico: 'x'.repeat(5001) }, ['diagnostico']],
      ['receta de 5001 caracteres', { receta: 'x'.repeat(5001) }, ['receta']],
      ['observaciones de 5001 caracteres', { observaciones: 'x'.repeat(5001) }, ['observaciones']],
      ['`citaId` en el cuerpo (.strict(): la cita sale de la URL)', { citaId: crypto.randomUUID() }, ['citaId']],
    ])('400 VALIDATION_ERROR con %s: ErrorValidacion con campos %j', async (_nombre, extra, esperados) => {
      const cita = enCurso();

      const res = await registrar(cita.id, esc.usuarios.vetA1, { ...contenido, ...extra });

      const cuerpo = conforme('POST', '/citas/{id}/historia', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(camposUnicos(cuerpo)).toEqual(esperados);
      expect(db.$tabla('historiaClinica')).toHaveLength(0);
    });

    it('400 VALIDATION_ERROR con un id de cita que no es UUID y 400 JSON_INVALIDO con un cuerpo que no es JSON', async () => {
      const invalido = conforme('POST', '/citas/{id}/historia', await registrar('no-es-uuid', esc.usuarios.vetA1), 400);
      validarContraComponente('ErrorValidacion', invalido);
      expect(campos(invalido)).toEqual(['id']);

      const roto = await api()
        .post(`/api/citas/${enCurso().id}/historia`)
        .set('Authorization', bearer(esc.usuarios.vetA1))
        .set('Content-Type', 'application/json')
        .send('{"diagnostico": ');
      expect(conforme('POST', '/citas/{id}/historia', roto, 400).error.code).toBe('JSON_INVALIDO');
    });

    it('413 PAYLOAD_DEMASIADO_GRANDE con más de 100 kb', async () => {
      const res = await registrar(enCurso().id, esc.usuarios.vetA1, { diagnostico: 'x'.repeat(101 * 1024) });

      expect(conforme('POST', '/citas/{id}/historia', res, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });
  });

  describe('GET /citas/{id}/historia', () => {
    it.each(['vetA1', 'adminA'])('200 de %s (personal con alcance sobre la cita EN_CURSO): la historia completa', async (quien) => {
      const cita = enCurso();
      crearHistoria(db, cita.id, contenido);

      const res = await leer(cita.id, esc.usuarios[quien]);

      const cuerpo = conforme('GET', '/citas/{id}/historia', res, 200);
      expect(cuerpo.message).toBe('Historia clínica obtenida');
      expect(cuerpo.data).toMatchObject({ citaId: cita.id, ...contenido });
      historiaConforme(cuerpo.data);
    });

    it('200 del cliente dueño SOLO cuando la cita está COMPLETADA', async () => {
      const cita = citaDirecta({ estado: 'COMPLETADA' });
      crearHistoria(db, cita.id, contenido);

      const { data } = conforme('GET', '/citas/{id}/historia', await leer(cita.id, esc.usuarios.cliente1), 200);

      expect(data.citaId).toBe(cita.id);
      historiaConforme(data);
    });

    it('404 HISTORIA_NO_ENCONTRADA: la cita existe pero no tiene historia, y para el cliente mientras la cita no está COMPLETADA (borrador)', async () => {
      const sinHistoria = enCurso();
      expect(conforme('GET', '/citas/{id}/historia', await leer(sinHistoria.id, esc.usuarios.vetA1), 404).error.code).toBe('HISTORIA_NO_ENCONTRADA');

      const borrador = enCurso({ fechaHora: enDias(3, 10, 0) });
      crearHistoria(db, borrador.id, contenido);
      expect(conforme('GET', '/citas/{id}/historia', await leer(borrador.id, esc.usuarios.vetA1), 200).data.citaId).toBe(borrador.id);
      expect(conforme('GET', '/citas/{id}/historia', await leer(borrador.id, esc.usuarios.cliente1), 404).error.code).toBe('HISTORIA_NO_ENCONTRADA');
    });

    it.each([
      ['otro cliente', 'cliente2'],
      ['personal de OTRA clínica', 'adminB'],
      ['otro veterinario de la misma clínica (no es el asignado)', 'vetA2'],
    ])('404 CITA_NO_ENCONTRADA para %s (lo que no se ve no se revela)', async (_nombre, quien) => {
      const cita = citaDirecta({ estado: 'COMPLETADA' });
      crearHistoria(db, cita.id, contenido);

      const res = await leer(cita.id, esc.usuarios[quien]);

      expect(conforme('GET', '/citas/{id}/historia', res, 404).error.code).toBe('CITA_NO_ENCONTRADA');
    });

    it('403 ROL_NO_PERMITIDO para el SUPER_ADMIN (datos sensibles) y 403 CLINICA_SUSPENDIDA para el personal de una clínica suspendida', async () => {
      const cita = citaDirecta({ estado: 'COMPLETADA' });
      crearHistoria(db, cita.id, contenido);

      expect(conforme('GET', '/citas/{id}/historia', await leer(cita.id, esc.usuarios.superAdmin), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('GET', '/citas/{id}/historia', await leer(cita.id, esc.usuarios.adminS), 403).error.code).toBe('CLINICA_SUSPENDIDA');
    });

    it('400 VALIDATION_ERROR con un id que no es UUID y 401 sin token', async () => {
      const invalido = conforme('GET', '/citas/{id}/historia', await leer('no-es-uuid', esc.usuarios.vetA1), 400);
      validarContraComponente('ErrorValidacion', invalido);
      expect(campos(invalido)).toEqual(['id']);

      expect(conforme('GET', '/citas/{id}/historia', await leer(crypto.randomUUID()), 401).error.code).toBe('TOKEN_INVALIDO');
    });
  });

  describe('PUT /citas/{id}/historia', () => {
    it('200: reemplazo completo (la `receta` omitida y las observaciones vacías quedan en null) y `editableHasta` no se mueve', async () => {
      const cita = enCurso();
      conforme('POST', '/citas/{id}/historia', await registrar(cita.id, esc.usuarios.vetA1), 201);
      moverReloj(new Date(AHORA.getTime() + MS_HORA)); // el token se firma DESPUÉS de mover el reloj

      const res = await reemplazar(cita.id, esc.usuarios.vetA1, { diagnostico: 'Diagnóstico corregido', observaciones: '' });

      const cuerpo = conforme('PUT', '/citas/{id}/historia', res, 200);
      expect(cuerpo.message).toBe('Historia clínica actualizada');
      expect(cuerpo.data).toMatchObject({ citaId: cita.id, diagnostico: 'Diagnóstico corregido', receta: null, observaciones: null });
      historiaConforme(cuerpo.data);
      expect(cuerpo.data.editableHasta).toBe(new Date(AHORA.getTime() + VENTANA_MS).toISOString());
      expect(db.$tabla('historiaClinica')).toHaveLength(1);
    });

    it('422 HISTORIA_NO_EDITABLE con el reloj movido +72 h (el plazo se cumple en el instante exacto) y la historia queda intacta', async () => {
      const cita = enCurso();
      conforme('POST', '/citas/{id}/historia', await registrar(cita.id, esc.usuarios.vetA1), 201);
      moverReloj(new Date(AHORA.getTime() + VENTANA_MS));

      const res = await reemplazar(cita.id, esc.usuarios.vetA1, { diagnostico: 'Demasiado tarde' });

      expect(conforme('PUT', '/citas/{id}/historia', res, 422).error.code).toBe('HISTORIA_NO_EDITABLE');
      expect(db.$tabla('historiaClinica')[0].diagnostico).toBe(contenido.diagnostico);
    });

    it('422 HISTORIA_NO_PERMITIDA si la cita no está EN_CURSO ni COMPLETADA (documentado también en el PUT)', async () => {
      const cita = citaDirecta({ estado: 'CANCELADA' });

      const res = await reemplazar(cita.id, esc.usuarios.vetA1);

      expect(conforme('PUT', '/citas/{id}/historia', res, 422).error.code).toBe('HISTORIA_NO_PERMITIDA');
    });

    it('404 HISTORIA_NO_ENCONTRADA si la cita aún no tiene historia y 404 CITA_NO_ENCONTRADA con una cita de otra clínica', async () => {
      const cita = enCurso();

      expect(conforme('PUT', '/citas/{id}/historia', await reemplazar(cita.id, esc.usuarios.vetA1), 404).error.code).toBe('HISTORIA_NO_ENCONTRADA');
      expect(conforme('PUT', '/citas/{id}/historia', await reemplazar(cita.id, esc.usuarios.vetB1), 404).error.code).toBe('CITA_NO_ENCONTRADA');
      expect(db.$tabla('historiaClinica')).toHaveLength(0);
    });

    it('403 NO_ES_VETERINARIO_ASIGNADO con otro veterinario y 403 ROL_NO_PERMITIDO para admin, cliente y superAdmin (la historia no cambia)', async () => {
      const cita = enCurso();
      crearHistoria(db, cita.id, contenido);

      const otro = await reemplazar(cita.id, esc.usuarios.vetA2, { diagnostico: 'Intruso' });
      expect(conforme('PUT', '/citas/{id}/historia', otro, 403).error.code).toBe('NO_ES_VETERINARIO_ASIGNADO');

      for (const quien of ['adminA', 'cliente1', 'superAdmin']) {
        const res = await reemplazar(cita.id, esc.usuarios[quien], { diagnostico: 'Intruso' });
        expect(conforme('PUT', '/citas/{id}/historia', res, 403).error.code).toBe('ROL_NO_PERMITIDO');
      }
      expect(db.$tabla('historiaClinica')[0].diagnostico).toBe(contenido.diagnostico);
    });

    it('400 VALIDATION_ERROR con un diagnóstico corto o un `citaId` en el cuerpo; 400 JSON_INVALIDO y 413 PAYLOAD_DEMASIADO_GRANDE', async () => {
      const cita = enCurso();
      crearHistoria(db, cita.id, contenido);

      const corto = conforme('PUT', '/citas/{id}/historia', await reemplazar(cita.id, esc.usuarios.vetA1, { diagnostico: 'ab' }), 400);
      validarContraComponente('ErrorValidacion', corto);
      expect(campos(corto)).toEqual(['diagnostico']);

      const extra = conforme('PUT', '/citas/{id}/historia', await reemplazar(cita.id, esc.usuarios.vetA1, { ...contenido, citaId: crypto.randomUUID() }), 400);
      expect(campos(extra)).toEqual(['citaId']);

      const roto = await api()
        .put(`/api/citas/${cita.id}/historia`)
        .set('Authorization', bearer(esc.usuarios.vetA1))
        .set('Content-Type', 'application/json')
        .send('{"diagnostico": ');
      expect(conforme('PUT', '/citas/{id}/historia', roto, 400).error.code).toBe('JSON_INVALIDO');

      const grande = await reemplazar(cita.id, esc.usuarios.vetA1, { diagnostico: 'x'.repeat(101 * 1024) });
      expect(conforme('PUT', '/citas/{id}/historia', grande, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });
  });

  describe('GET /mascotas/{id}/historial', () => {
    /** Dos citas COMPLETADA de Firulais (la antigua con vetA1, la reciente con vetA2) y una EN_CURSO, cada una con su historia. */
    function historiasDeFirulais() {
      const antigua = citaDirecta({ estado: 'COMPLETADA', fechaHora: enDias(-30, 10, 0) });
      const reciente = citaDirecta({ estado: 'COMPLETADA', fechaHora: enDias(-3, 10, 0), veterinarioId: esc.usuarios.vetA2.id });
      const borrador = citaDirecta({ estado: 'EN_CURSO', fechaHora: enDias(0, 9, 0) });
      crearHistoria(db, antigua.id, { diagnostico: 'Vacunación al día' });
      crearHistoria(db, reciente.id, contenido);
      crearHistoria(db, borrador.id, { diagnostico: 'Borrador del veterinario' });
      return { antigua, reciente, borrador };
    }

    it('200 del cliente dueño: SOLO las historias de citas COMPLETADA, de la más reciente a la más antigua, con `meta.total` y el resumen de la cita', async () => {
      const { reciente, antigua } = historiasDeFirulais();

      const res = await historial(esc.mascotas.firulais.id, esc.usuarios.cliente1);

      const cuerpo = conforme('GET', '/mascotas/{id}/historial', res, 200);
      expect(cuerpo.message).toBe('Historial clínico obtenido');
      expect(cuerpo.data.map((e) => e.citaId)).toEqual([reciente.id, antigua.id]);
      expect(cuerpo.meta).toEqual({ total: 2 });
      cuerpo.data.forEach(entradaConforme);
      expect(cuerpo.data[0].cita).toMatchObject({
        id: reciente.id,
        estado: 'COMPLETADA',
        clinica: { id: esc.clinicas.A.id, nombre: 'Clínica Norte' },
        servicio: { id: esc.servicios.consultaA.id, nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
        veterinario: { id: esc.usuarios.vetA2.id, nombre: 'Vet A2' },
      });
    });

    it.each(['adminA', 'vetA1', 'vetA2'])('200 de %s (personal): todas las historias de las citas de SU clínica (también las de compañeros y las EN_CURSO)', async (quien) => {
      const { borrador, reciente, antigua } = historiasDeFirulais();

      const cuerpo = conforme('GET', '/mascotas/{id}/historial', await historial(esc.mascotas.firulais.id, esc.usuarios[quien]), 200);

      expect(cuerpo.data.map((e) => e.citaId)).toEqual([borrador.id, reciente.id, antigua.id]);
      expect(cuerpo.meta).toEqual({ total: 3 });
      cuerpo.data.forEach(entradaConforme);
    });

    it('200 del personal de otra clínica: solo ve las historias de SU clínica, no las de A', async () => {
      historiasDeFirulais();
      const enB = crearCita(db, {
        clinicaId: esc.clinicas.B.id,
        servicioId: esc.servicios.peluqueriaB.id,
        veterinarioId: esc.usuarios.vetB1.id,
        mascotaId: esc.mascotas.firulais.id,
        fechaHora: enDias(-10, 10, 0),
        estado: 'COMPLETADA',
      });
      crearHistoria(db, enB.id, { diagnostico: 'Baño medicado' });

      const cuerpo = conforme('GET', '/mascotas/{id}/historial', await historial(esc.mascotas.firulais.id, esc.usuarios.adminB), 200);

      expect(cuerpo.data.map((e) => e.citaId)).toEqual([enB.id]);
      expect(cuerpo.data[0].cita.clinica).toEqual({ id: esc.clinicas.B.id, nombre: 'Clínica Sur' });
      entradaConforme(cuerpo.data[0]);
    });

    it('200 con `data` vacío y `meta.total` 0 si la mascota tiene citas pero ninguna historia (no es un error)', async () => {
      citaDirecta({ estado: 'COMPLETADA' });

      const cuerpo = conforme('GET', '/mascotas/{id}/historial', await historial(esc.mascotas.firulais.id, esc.usuarios.cliente1), 200);

      expect(cuerpo.data).toEqual([]);
      expect(cuerpo.meta).toEqual({ total: 0 });
    });

    it.each([
      ['otro cliente (la mascota es de cliente1)', 'cliente2', () => esc.mascotas.firulais.id],
      ['personal de una clínica donde la mascota no tiene citas', 'adminB', () => esc.mascotas.firulais.id],
      ['un UUID de mascota que no existe', 'cliente1', () => crypto.randomUUID()],
    ])('404 MASCOTA_NO_ENCONTRADA para %s (no se distingue de que no exista)', async (_nombre, quien, id) => {
      citaDirecta({ estado: 'COMPLETADA' });

      const res = await historial(id(), esc.usuarios[quien]);

      expect(conforme('GET', '/mascotas/{id}/historial', res, 404).error.code).toBe('MASCOTA_NO_ENCONTRADA');
    });

    it('403 ROL_NO_PERMITIDO para el SUPER_ADMIN y 403 CLINICA_SUSPENDIDA para el personal de una clínica suspendida', async () => {
      const rol = conforme('GET', '/mascotas/{id}/historial', await historial(esc.mascotas.firulais.id, esc.usuarios.superAdmin), 403);
      expect(rol.error.code).toBe('ROL_NO_PERMITIDO');

      const suspendida = conforme('GET', '/mascotas/{id}/historial', await historial(esc.mascotas.firulais.id, esc.usuarios.adminS), 403);
      expect(suspendida.error.code).toBe('CLINICA_SUSPENDIDA');
    });

    it('400 VALIDATION_ERROR con un id que no es UUID y 401 sin token', async () => {
      const invalido = conforme('GET', '/mascotas/{id}/historial', await historial('no-es-uuid', esc.usuarios.cliente1), 400);
      validarContraComponente('ErrorValidacion', invalido);
      expect(campos(invalido)).toEqual(['id']);

      expect(conforme('GET', '/mascotas/{id}/historial', await historial(esc.mascotas.firulais.id), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('500 ERROR_INTERNO ante un fallo inesperado al leer las historias (sin filtrar el mensaje)', async () => {
      citaDirecta({ estado: 'COMPLETADA' });
      silenciarConsola();
      db.$failNext('historiaClinica', 'findMany', new Error('boom'));

      const res = await historial(esc.mascotas.firulais.id, esc.usuarios.cliente1);

      expect(conforme('GET', '/mascotas/{id}/historial', res, 500).error.code).toBe('ERROR_INTERNO');
      expect(res.text).not.toContain('boom');
    });
  });
});

// =================================================================================================
// Chatbot
// =================================================================================================

describe('contrato: Chatbot', () => {
  const RUTA_BIENVENIDA = '/api/chatbot/bienvenida';
  const RUTA_MENSAJES = '/api/chatbot/mensajes';
  const bienvenida = (quien, query = '') => pedir('get', `${RUTA_BIENVENIDA}${query}`, quien);
  const mensaje = (quien, body) => pedir('post', RUTA_MENSAJES, quien, body);

  beforeEach(() => {
    reiniciarLimitador();
  });

  describe('GET /chatbot/bienvenida', () => {
    it.each(['cliente1', 'adminA', 'vetA1', 'superAdmin'])('200 RespuestaChatbot para %s (todos los roles)', async (clave) => {
      const res = await bienvenida(esc.usuarios[clave]);

      const cuerpo = conforme('GET', '/chatbot/bienvenida', res, 200);
      expect(cuerpo.message).toBe('Bienvenida del asistente');
      expect(cuerpo.data.intencion).toBe('bienvenida');
      sinCamposSinDocumentar('RespuestaChatbot', cuerpo.data);
      validarContraComponente('RespuestaChatbot', cuerpo.data);
    });

    it('200 con clinicaSlug: la clínica viaja en `clinica` y las acciones respetan el patrón ^/', async () => {
      const res = await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=clinica-norte');

      const cuerpo = conforme('GET', '/chatbot/bienvenida', res, 200);
      expect(cuerpo.data.clinica).toEqual({ slug: 'clinica-norte', nombre: 'Clínica Norte' });
      expect(cuerpo.data.sugerencias.length).toBeLessThanOrEqual(4);
    });

    it('200 sin clínica: `clinica` es null (el esquema la declara nullable)', async () => {
      const res = await bienvenida(esc.usuarios.cliente1);

      expect(conforme('GET', '/chatbot/bienvenida', res, 200).data.clinica).toBeNull();
    });

    it('400 VALIDATION_ERROR (clinicaSlug con formato inválido) cumple ErrorValidacion', async () => {
      const res = await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=Mi_Clinica');

      const cuerpo = conforme('GET', '/chatbot/bienvenida', res, 400);
      expect(cuerpo.error.code).toBe('VALIDATION_ERROR');
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toContain('clinicaSlug');
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('GET', '/chatbot/bienvenida', await bienvenida(undefined), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('401 USUARIO_INACTIVO con un usuario desactivado', async () => {
      expect(conforme('GET', '/chatbot/bienvenida', await bienvenida(esc.usuarios.clienteInactivo), 401).error.code).toBe('USUARIO_INACTIVO');
    });

    it('403 CLINICA_SUSPENDIDA para el personal de una clínica suspendida', async () => {
      expect(conforme('GET', '/chatbot/bienvenida', await bienvenida(esc.usuarios.adminS), 403).error.code).toBe('CLINICA_SUSPENDIDA');
    });

    it.each([
      ['inexistente', 'no-existe'],
      ['suspendida', 'clinica-suspendida'],
    ])('404 CLINICA_NO_ENCONTRADA con una clínica %s', async (_n, slug) => {
      const res = await bienvenida(esc.usuarios.cliente1, `?clinicaSlug=${slug}`);

      expect(conforme('GET', '/chatbot/bienvenida', res, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });

    it('500 ERROR_INTERNO ante un fallo inesperado al buscar la clínica', async () => {
      silenciarConsola();
      db.$failNext('clinica', 'findFirst', new Error('boom'));

      const res = await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=clinica-norte');

      expect(conforme('GET', '/chatbot/bienvenida', res, 500).error.code).toBe('ERROR_INTERNO');
      expect(res.text).not.toContain('boom');
    });

    it('503 BASE_DE_DATOS_NO_DISPONIBLE si Prisma no puede conectar', async () => {
      silenciarConsola();
      db.$failNext('clinica', 'findFirst', errorInicializacion('no se puede conectar'));

      const res = await bienvenida(esc.usuarios.cliente1, '?clinicaSlug=clinica-norte');

      expect(conforme('GET', '/chatbot/bienvenida', res, 503).error.code).toBe('BASE_DE_DATOS_NO_DISPONIBLE');
    });
  });

  describe('POST /chatbot/mensajes', () => {
    it.each(['cliente1', 'adminA', 'vetA1', 'superAdmin'])('200 RespuestaChatbot para %s (todos los roles)', async (clave) => {
      const res = await mensaje(esc.usuarios[clave], { texto: 'hola' });

      const cuerpo = conforme('POST', '/chatbot/mensajes', res, 200);
      expect(cuerpo.message).toBe('Respuesta del asistente');
      expect(cuerpo.data.intencion).toBe('saludo');
      sinCamposSinDocumentar('RespuestaChatbot', cuerpo.data);
    });

    it.each([
      ['servicios de una clínica', 'cliente1', { texto: '¿Qué servicios ofrecen?', clinicaSlug: 'clinica-norte' }, 'servicios_clinica'],
      ['consulta médica (descargo)', 'cliente1', { texto: 'Mi perro vomita desde ayer', clinicaSlug: 'clinica-norte' }, 'consejo_medico'],
      ['mis mascotas', 'cliente1', { texto: 'mis mascotas' }, 'mis_mascotas'],
      ['próxima cita sin citas', 'vetA1', { texto: '¿Cuál es mi próxima cita?' }, 'proxima_cita'],
      ['mensaje no entendido', 'adminA', { texto: 'xyzzy' }, 'no_entendido'],
      ['sin clínica pide abrir una (acción /)', 'cliente1', { texto: '¿Qué servicios ofrecen?' }, 'servicios_clinica'],
    ])('200: %s cumple RespuestaChatbot', async (_n, clave, body, intencion) => {
      const res = await mensaje(esc.usuarios[clave], body);

      const cuerpo = conforme('POST', '/chatbot/mensajes', res, 200);
      expect(cuerpo.data.intencion).toBe(intencion);
      expect(intencion === 'no_entendido' ? cuerpo.data.texto : '').not.toContain('xyzzy');
    });

    it('200 con una cita real: la respuesta de próxima cita sigue cumpliendo el esquema', async () => {
      citaDirecta({ estado: 'CONFIRMADA' });

      const res = await mensaje(esc.usuarios.cliente1, { texto: '¿Cuál es mi próxima cita?' });

      const cuerpo = conforme('POST', '/chatbot/mensajes', res, 200);
      expect(cuerpo.data.intencion).toBe('proxima_cita');
      expect(cuerpo.data.acciones).toEqual([{ etiqueta: 'Ver mis citas', ruta: '/cuenta/citas' }]);
    });

    it.each([
      ['texto vacío', { texto: '' }],
      ['501 caracteres', { texto: 'a'.repeat(501) }],
      ['campo extra', { texto: 'hola', usuarioId: 'x' }],
      ['clinicaSlug inválido', { texto: 'hola', clinicaSlug: 'Mi_Clinica' }],
    ])('400 VALIDATION_ERROR (%s) cumple ErrorValidacion', async (_n, body) => {
      const res = await mensaje(esc.usuarios.cliente1, body);

      const cuerpo = conforme('POST', '/chatbot/mensajes', res, 400);
      expect(cuerpo.error.code).toBe('VALIDATION_ERROR');
      validarContraComponente('ErrorValidacion', cuerpo);
    });

    it('400 JSON_INVALIDO con un cuerpo que no es JSON', async () => {
      const res = await api()
        .post(RUTA_MENSAJES)
        .set('Authorization', bearer(esc.usuarios.cliente1))
        .set('Content-Type', 'application/json')
        .send('{"texto": ');

      expect(conforme('POST', '/chatbot/mensajes', res, 400).error.code).toBe('JSON_INVALIDO');
    });

    it('401 TOKEN_INVALIDO sin token', async () => {
      expect(conforme('POST', '/chatbot/mensajes', await mensaje(undefined, { texto: 'hola' }), 401).error.code).toBe('TOKEN_INVALIDO');
    });

    it('401 USUARIO_INACTIVO con un usuario desactivado', async () => {
      const res = await mensaje(esc.usuarios.clienteInactivo, { texto: 'hola' });

      expect(conforme('POST', '/chatbot/mensajes', res, 401).error.code).toBe('USUARIO_INACTIVO');
    });

    it('403 CLINICA_SUSPENDIDA para el personal de una clínica suspendida', async () => {
      const res = await mensaje(esc.usuarios.adminS, { texto: 'hola' });

      expect(conforme('POST', '/chatbot/mensajes', res, 403).error.code).toBe('CLINICA_SUSPENDIDA');
    });

    it.each([
      ['inexistente', 'no-existe'],
      ['suspendida', 'clinica-suspendida'],
    ])('404 CLINICA_NO_ENCONTRADA con una clínica %s', async (_n, clinicaSlug) => {
      const res = await mensaje(esc.usuarios.cliente1, { texto: 'hola', clinicaSlug });

      expect(conforme('POST', '/chatbot/mensajes', res, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });

    it('413 PAYLOAD_DEMASIADO_GRANDE con un cuerpo de más de 100 kb', async () => {
      const res = await mensaje(esc.usuarios.cliente1, { texto: 'a'.repeat(101 * 1024) });

      expect(conforme('POST', '/chatbot/mensajes', res, 413).error.code).toBe('PAYLOAD_DEMASIADO_GRANDE');
    });

    it('429 DEMASIADOS_MENSAJES con details.reintentarEnSeg al pasar el límite del minuto', async () => {
      for (let i = 0; i < 20; i += 1) conforme('POST', '/chatbot/mensajes', await mensaje(esc.usuarios.cliente1, { texto: 'hola' }), 200);

      const res = await mensaje(esc.usuarios.cliente1, { texto: 'hola' });

      const cuerpo = conforme('POST', '/chatbot/mensajes', res, 429);
      expect(cuerpo.error.code).toBe('DEMASIADOS_MENSAJES');
      expect(cuerpo.error.details).toEqual({ reintentarEnSeg: expect.any(Number) });
    });

    it('500 ERROR_INTERNO ante un fallo inesperado al leer los datos (sin filtrar el mensaje)', async () => {
      silenciarConsola();
      db.$failNext('servicio', 'findMany', new Error('boom'));

      const res = await mensaje(esc.usuarios.cliente1, { texto: '¿Qué servicios ofrecen?', clinicaSlug: 'clinica-norte' });

      expect(conforme('POST', '/chatbot/mensajes', res, 500).error.code).toBe('ERROR_INTERNO');
      expect(res.text).not.toContain('boom');
    });

    it('503 BASE_DE_DATOS_NO_DISPONIBLE si Prisma no puede conectar', async () => {
      silenciarConsola();
      db.$failNext('servicio', 'findMany', errorInicializacion('no se puede conectar'));

      const res = await mensaje(esc.usuarios.cliente1, { texto: '¿Qué servicios ofrecen?', clinicaSlug: 'clinica-norte' });

      expect(conforme('POST', '/chatbot/mensajes', res, 503).error.code).toBe('BASE_DE_DATOS_NO_DISPONIBLE');
    });
  });
});

// =================================================================================================
// Tienda: productos, imagen, catálogo público y pedidos
// =================================================================================================

describe('contrato: Tienda', () => {
  const { crearProducto, crearPedido } = require('../helpers/factories');

  const producto = (clinica = esc.clinicas.A, over = {}) => crearProducto(db, clinica.id, { precio: 12.5, stock: 6, ...over });
  const subirImagen = (id, quien, { campo = 'imagen', contenido = PNG_VALIDO } = {}) => {
    let req = api().post(`/api/productos/${id}/imagen`);
    if (quien) req = req.set('Authorization', bearer(quien));
    return req.attach(campo, contenido, { filename: 'p.png', contentType: 'image/png' });
  };
  const lineas = (...pares) => ({ items: pares.map(([p, cantidad]) => ({ productoId: p.id, cantidad })) });

  describe('GET /productos', () => {
    it('200 (ADMIN_CLINICA y VETERINARIO): Producto con meta de paginación, sin la clave interna de la imagen', async () => {
      const p = producto(esc.clinicas.A, { categoria: 'HIGIENE', stock: 2 });
      await subirImagen(p.id, esc.usuarios.adminA);
      for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
        const res = await pedir('get', '/api/productos', quien);
        const cuerpo = conforme('GET', '/productos', res, 200);
        expect(cuerpo.data).toHaveLength(1);
        expect(cuerpo.data[0]).toMatchObject({ precio: 12.5, stock: 2, stockBajo: true, categoria: 'HIGIENE' });
        expect(cuerpo.data[0].imagenUrl).toMatch(/^\/public\/clinicas\/[0-9a-f-]{36}\/productos\/[0-9a-f-]{36}\/imagen\?v=[0-9a-f]{8}$/);
        expect(cuerpo.meta).toEqual({ total: 1, pagina: 1, limite: 12, paginas: 1 });
        sinCamposSinDocumentar('Producto', cuerpo.data[0]);
        expect(res.text).not.toContain('imagenClave');
      }
    });

    it('400 con un parámetro inválido; 401 sin token; 403 para el CLIENTE', async () => {
      validarContraComponente('ErrorValidacion', conforme('GET', '/productos', await pedir('get', '/api/productos?limite=500', esc.usuarios.adminA), 400));
      expect(conforme('GET', '/productos', await pedir('get', '/api/productos'), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/productos', await pedir('get', '/api/productos', esc.usuarios.cliente1), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('POST /productos', () => {
    it('201: Producto creado en la clínica del token', async () => {
      const res = await pedir('post', '/api/productos', esc.usuarios.adminA, { nombre: 'Collar', precio: 25.5, stock: 8, categoria: 'ACCESORIO' });
      const { data } = conforme('POST', '/productos', res, 201);
      expect(data).toMatchObject({ clinicaId: esc.clinicas.A.id, nombre: 'Collar', precio: 25.5, activo: true, imagenUrl: null });
      sinCamposSinDocumentar('Producto', data);
    });

    it('400 (clinicaId en el cuerpo), 403 (VETERINARIO), 409 PRODUCTO_DUPLICADO', async () => {
      const dup = producto();
      const invalido = conforme('POST', '/productos', await pedir('post', '/api/productos', esc.usuarios.adminA, { nombre: 'X', precio: 1, clinicaId: crypto.randomUUID() }), 400);
      validarContraComponente('ErrorValidacion', invalido);
      conforme('POST', '/productos', await pedir('post', '/api/productos', esc.usuarios.vetA1, { nombre: 'X', precio: 1 }), 403);
      const duplicado = await pedir('post', '/api/productos', esc.usuarios.adminA, { nombre: dup.nombre.toUpperCase(), precio: 1 });
      expect(conforme('POST', '/productos', duplicado, 409).error.code).toBe('PRODUCTO_DUPLICADO');
    });
  });

  describe('GET /productos/{id}', () => {
    it('200: Producto de la clínica (también el VETERINARIO); 404 de otra clínica; 400 id inválido; 403 CLIENTE', async () => {
      const p = producto();
      const ajeno = producto(esc.clinicas.B);
      const { data } = conforme('GET', '/productos/{id}', await pedir('get', `/api/productos/${p.id}`, esc.usuarios.adminA), 200);
      expect(data.id).toBe(p.id);
      sinCamposSinDocumentar('Producto', data);
      conforme('GET', '/productos/{id}', await pedir('get', `/api/productos/${p.id}`, esc.usuarios.vetA1), 200);
      expect(conforme('GET', '/productos/{id}', await pedir('get', `/api/productos/${ajeno.id}`, esc.usuarios.adminA), 404).error.code).toBe('PRODUCTO_NO_ENCONTRADO');
      validarContraComponente('ErrorValidacion', conforme('GET', '/productos/{id}', await pedir('get', '/api/productos/no-es-uuid', esc.usuarios.adminA), 400));
      conforme('GET', '/productos/{id}', await pedir('get', `/api/productos/${p.id}`, esc.usuarios.cliente1), 403);
    });
  });

  describe('PUT /productos/{id}', () => {
    const completo = (over = {}) => ({ nombre: 'Producto reemplazado', precio: 30, stock: 4, categoria: 'ACCESORIO', activo: true, ...over });

    it('200: reemplaza; 400 si falta un campo obligatorio; 404 de otra clínica; 409 al duplicar; 403 VETERINARIO', async () => {
      const p = producto(esc.clinicas.A, { descripcion: 'Descripción que se borrará' });
      const otro = producto(esc.clinicas.A, { nombre: 'Otro producto' });
      const ajeno = producto(esc.clinicas.B);
      const url = `/api/productos/${p.id}`;
      const { data } = conforme('PUT', '/productos/{id}', await pedir('put', url, esc.usuarios.adminA, completo()), 200);
      expect(data).toMatchObject({ nombre: 'Producto reemplazado', precio: 30, stock: 4, categoria: 'ACCESORIO', activo: true, descripcion: null });
      sinCamposSinDocumentar('Producto', data);
      const { stock, ...sinStock } = completo();
      validarContraComponente('ErrorValidacion', conforme('PUT', '/productos/{id}', await pedir('put', url, esc.usuarios.adminA, sinStock), 400));
      expect(conforme('PUT', '/productos/{id}', await pedir('put', `/api/productos/${ajeno.id}`, esc.usuarios.adminA, completo()), 404).error.code).toBe('PRODUCTO_NO_ENCONTRADO');
      expect(conforme('PUT', '/productos/{id}', await pedir('put', url, esc.usuarios.adminA, completo({ nombre: otro.nombre.toUpperCase() })), 409).error.code).toBe('PRODUCTO_DUPLICADO');
      conforme('PUT', '/productos/{id}', await pedir('put', url, esc.usuarios.vetA1, completo()), 403);
    });
  });

  describe('PATCH /productos/{id}', () => {
    it('200: Producto con los cambios; 404 PRODUCTO_NO_ENCONTRADO de otra clínica; 400 con cuerpo vacío; 409 al duplicar el nombre', async () => {
      const p = producto();
      const otro = producto(esc.clinicas.A, { nombre: 'Otro producto' });
      const ajeno = producto(esc.clinicas.B);
      const { data } = conforme('PATCH', '/productos/{id}', await pedir('patch', `/api/productos/${p.id}`, esc.usuarios.adminA, { precio: 20, activo: false }), 200);
      expect(data).toMatchObject({ precio: 20, activo: false });
      sinCamposSinDocumentar('Producto', data);
      expect(conforme('PATCH', '/productos/{id}', await pedir('patch', `/api/productos/${ajeno.id}`, esc.usuarios.adminA, { precio: 1 }), 404).error.code).toBe('PRODUCTO_NO_ENCONTRADO');
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/productos/{id}', await pedir('patch', `/api/productos/${p.id}`, esc.usuarios.adminA, {}), 400));
      expect(conforme('PATCH', '/productos/{id}', await pedir('patch', `/api/productos/${p.id}`, esc.usuarios.adminA, { nombre: otro.nombre }), 409).error.code).toBe('PRODUCTO_DUPLICADO');
      conforme('PATCH', '/productos/{id}', await pedir('patch', `/api/productos/${p.id}`, esc.usuarios.vetA1, { precio: 1 }), 403);
    });
  });

  describe('DELETE /productos/{id}', () => {
    it('204 sin cuerpo; 409 PRODUCTO_CON_PEDIDOS; 404 de otra clínica; 403 VETERINARIO', async () => {
      const libre = producto();
      const pedido = producto(esc.clinicas.A, { nombre: 'Pedido alguna vez' });
      crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: pedido, cantidad: 1 }]);
      const ajeno = producto(esc.clinicas.B);
      conforme('DELETE', '/productos/{id}', await pedir('delete', `/api/productos/${libre.id}`, esc.usuarios.adminA), 204);
      expect(conforme('DELETE', '/productos/{id}', await pedir('delete', `/api/productos/${pedido.id}`, esc.usuarios.adminA), 409).error.code).toBe('PRODUCTO_CON_PEDIDOS');
      expect(conforme('DELETE', '/productos/{id}', await pedir('delete', `/api/productos/${ajeno.id}`, esc.usuarios.adminA), 404).error.code).toBe('PRODUCTO_NO_ENCONTRADO');
      conforme('DELETE', '/productos/{id}', await pedir('delete', `/api/productos/${pedido.id}`, esc.usuarios.vetA1), 403);
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/productos/{id}', await pedir('delete', '/api/productos/no-es-uuid', esc.usuarios.adminA), 400));
    });
  });

  describe('POST /productos/{id}/imagen', () => {
    it('200: la petición multipart cumple lo documentado y el Producto trae imagenUrl', async () => {
      expect(validarPeticionMultipart('POST', '/productos/{id}/imagen', { imagen: PNG_VALIDO })).toBe(true);
      const p = producto();
      const { data } = conforme('POST', '/productos/{id}/imagen', await subirImagen(p.id, esc.usuarios.adminA), 200);
      expect(data.imagenUrl).toMatch(/imagen\?v=[0-9a-f]{8}$/);
      sinCamposSinDocumentar('Producto', data);
    });

    it('400 ARCHIVO_REQUERIDO / VALIDATION_ERROR, 413, 415, 404 y 403', async () => {
      const p = producto();
      expect(conforme('POST', '/productos/{id}/imagen', await pedir('post', `/api/productos/${p.id}/imagen`, esc.usuarios.adminA, {}), 400).error.code).toBe('ARCHIVO_REQUERIDO');
      validarContraComponente('ErrorValidacion', conforme('POST', '/productos/{id}/imagen', await subirImagen(p.id, esc.usuarios.adminA, { campo: 'foto' }), 400));
      expect(conforme('POST', '/productos/{id}/imagen', await subirImagen(p.id, esc.usuarios.adminA, { contenido: pngDeTamano(1024 * 1024 + 1) }), 413).error.code).toBe('ARCHIVO_DEMASIADO_GRANDE');
      expect(conforme('POST', '/productos/{id}/imagen', await subirImagen(p.id, esc.usuarios.adminA, { contenido: SVG }), 415).error.code).toBe('TIPO_ARCHIVO_NO_PERMITIDO');
      const ajeno = producto(esc.clinicas.B);
      expect(conforme('POST', '/productos/{id}/imagen', await subirImagen(ajeno.id, esc.usuarios.adminA), 404).error.code).toBe('PRODUCTO_NO_ENCONTRADO');
      conforme('POST', '/productos/{id}/imagen', await subirImagen(p.id, esc.usuarios.vetA1), 403);
    });
  });

  describe('DELETE /productos/{id}/imagen', () => {
    it('200: Producto sin imagen (idempotente); 404 de otra clínica; 403 VETERINARIO', async () => {
      const p = producto();
      await subirImagen(p.id, esc.usuarios.adminA);
      for (let i = 0; i < 2; i += 1) {
        const { data } = conforme('DELETE', '/productos/{id}/imagen', await pedir('delete', `/api/productos/${p.id}/imagen`, esc.usuarios.adminA), 200);
        expect(data.imagenUrl).toBeNull();
      }
      const ajeno = producto(esc.clinicas.B);
      conforme('DELETE', '/productos/{id}/imagen', await pedir('delete', `/api/productos/${ajeno.id}/imagen`, esc.usuarios.adminA), 404);
      conforme('DELETE', '/productos/{id}/imagen', await pedir('delete', `/api/productos/${p.id}/imagen`, esc.usuarios.vetA1), 403);
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/productos/{id}/imagen', await pedir('delete', '/api/productos/no-es-uuid/imagen', esc.usuarios.adminA), 400));
    });
  });

  describe('GET /public/clinicas/{clinicaId}/productos', () => {
    it('200 sin token: ProductoPublico (solo activos) con meta, sin clinicaId ni activo', async () => {
      producto(esc.clinicas.A, { nombre: 'Visible' });
      producto(esc.clinicas.A, { nombre: 'Oculto', activo: false });
      const res = await api().get(`/api/public/clinicas/${esc.clinicas.A.id}/productos`);
      const cuerpo = conforme('GET', '/public/clinicas/{clinicaId}/productos', res, 200);
      expect(cuerpo.data.map((d) => d.nombre)).toEqual(['Visible']);
      expect(cuerpo.meta.total).toBe(1);
      sinCamposSinDocumentar('ProductoPublico', cuerpo.data[0]);
    });

    it('404 CLINICA_NO_ENCONTRADA (suspendida) y 400 (id o query inválidos)', async () => {
      const suspendida = await api().get(`/api/public/clinicas/${esc.clinicas.S.id}/productos`);
      expect(conforme('GET', '/public/clinicas/{clinicaId}/productos', suspendida, 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/{clinicaId}/productos', await api().get('/api/public/clinicas/no-es-uuid/productos'), 400));
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/{clinicaId}/productos', await api().get(`/api/public/clinicas/${esc.clinicas.A.id}/productos?pagina=0`), 400));
    });
  });

  describe('GET /public/clinicas/{clinicaId}/productos/{id}/imagen', () => {
    const imagen = (clinicaId, id) => api().get(`/api/public/clinicas/${clinicaId}/productos/${id}/imagen`);

    it('200 sin token: imagen binaria validada por Content-Type, bytes y cabeceras documentadas (PNG y JPEG)', async () => {
      for (const [contenido, tipo] of [[PNG_VALIDO, 'image/png'], [JPEG_VALIDO, 'image/jpeg']]) {
        const p = producto(esc.clinicas.A, { nombre: `Con imagen ${tipo}` });
        await subirImagen(p.id, esc.usuarios.adminA, { contenido });
        const res = await imagen(esc.clinicas.A.id, p.id);
        conforme('GET', '/public/clinicas/{clinicaId}/productos/{id}/imagen', res, 200);
        expect(res.headers['content-type']).toBe(tipo);
        expect(res.headers['content-disposition']).toMatch(/^inline; filename="producto\.(png|jpg)"$/);
      }
    });

    it('404 IMAGEN_NO_ENCONTRADA (sin imagen, de otra clínica, suspendida) y 400 con un id que no es UUID', async () => {
      const sinImagen = producto();
      expect(conforme('GET', '/public/clinicas/{clinicaId}/productos/{id}/imagen', await imagen(esc.clinicas.A.id, sinImagen.id), 404).error.code).toBe('IMAGEN_NO_ENCONTRADA');
      const deB = producto(esc.clinicas.B);
      await subirImagen(deB.id, esc.usuarios.adminB);
      expect(conforme('GET', '/public/clinicas/{clinicaId}/productos/{id}/imagen', await imagen(esc.clinicas.A.id, deB.id), 404).error.code).toBe('IMAGEN_NO_ENCONTRADA');
      expect(conforme('GET', '/public/clinicas/{clinicaId}/productos/{id}/imagen', await imagen(esc.clinicas.S.id, deB.id), 404).error.code).toBe('IMAGEN_NO_ENCONTRADA');
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/{clinicaId}/productos/{id}/imagen', await imagen(esc.clinicas.A.id, 'no-es-uuid'), 400));
    });
  });

  describe('POST /pedidos', () => {
    it('201: Pedido PENDIENTE con total del servidor y vista del cliente (sin leido ni cliente)', async () => {
      const a = producto(esc.clinicas.A, { nombre: 'A', precio: 10.1, stock: 5 });
      const b = producto(esc.clinicas.A, { nombre: 'B', precio: 3, stock: 5 });
      const res = await pedir('post', '/api/pedidos', esc.usuarios.cliente1, { ...lineas([a, 3], [b, 2]), notaCliente: 'Hola', metodoPago: 'EFECTIVO' });
      const { data } = conforme('POST', '/pedidos', res, 201);
      expect(data).toMatchObject({ estado: 'PENDIENTE', total: 36.3, metodoPago: 'EFECTIVO' });
      sinCamposSinDocumentar('Pedido', data);
      sinCamposSinDocumentar('PedidoItem', data.items[0]);
      expect(data).not.toHaveProperty('cliente');
    });

    it('400 (precio enviado), 403 (ADMIN_CLINICA), 409 STOCK_INSUFICIENTE, 409 LIMITE_PEDIDOS_PENDIENTES, 422 PRODUCTO_NO_DISPONIBLE y PEDIDO_MULTICLINICA', async () => {
      const a = producto(esc.clinicas.A, { nombre: 'A', stock: 1 });
      const b = producto(esc.clinicas.B, { nombre: 'B', stock: 5 });
      validarContraComponente('ErrorValidacion', conforme('POST', '/pedidos', await pedir('post', '/api/pedidos', esc.usuarios.cliente1, { items: [{ productoId: a.id, cantidad: 1, precio: 0.01 }] }), 400));
      conforme('POST', '/pedidos', await pedir('post', '/api/pedidos', esc.usuarios.adminA, lineas([a, 1])), 403);
      const sinStock = conforme('POST', '/pedidos', await pedir('post', '/api/pedidos', esc.usuarios.cliente1, lineas([a, 2])), 409);
      expect(sinStock.error.code).toBe('STOCK_INSUFICIENTE');
      expect(sinStock.error.details).toEqual([{ productoId: a.id, nombre: 'A', solicitado: 2, disponible: 1 }]);
      expect(conforme('POST', '/pedidos', await pedir('post', '/api/pedidos', esc.usuarios.cliente1, lineas([a, 1], [b, 1])), 422).error.code).toBe('PEDIDO_MULTICLINICA');
      const fantasma = { id: crypto.randomUUID() };
      expect(conforme('POST', '/pedidos', await pedir('post', '/api/pedidos', esc.usuarios.cliente1, lineas([fantasma, 1])), 422).error.code).toBe('PRODUCTO_NO_DISPONIBLE');
      for (let i = 0; i < 5; i += 1) crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente2.id, [{ producto: a, cantidad: 1 }]);
      expect(conforme('POST', '/pedidos', await pedir('post', '/api/pedidos', esc.usuarios.cliente2, lineas([a, 1])), 409).error.code).toBe('LIMITE_PEDIDOS_PENDIENTES');
    });
  });

  describe('GET /pedidos', () => {
    it('200: vista del CLIENTE (sin contacto) y vista del PERSONAL (con leido y cliente), con meta', async () => {
      const a = producto();
      crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: a, cantidad: 2 }]);
      const cliente = conforme('GET', '/pedidos', await pedir('get', '/api/pedidos', esc.usuarios.cliente1), 200);
      expect(cliente.data[0]).not.toHaveProperty('cliente');
      sinCamposSinDocumentar('Pedido', cliente.data[0]);
      for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
        const personal = conforme('GET', '/pedidos', await pedir('get', '/api/pedidos', quien), 200);
        expect(personal.data[0]).toMatchObject({ leido: false, cliente: { email: esc.usuarios.cliente1.email } });
        sinCamposSinDocumentar('Pedido', personal.data[0]);
        sinCamposSinDocumentar('ClienteDePedido', personal.data[0].cliente);
        expect(personal.meta).toEqual({ total: 1, pagina: 1, limite: 12, paginas: 1 });
      }
    });

    it('400 (estado inválido), 401 y 403 (SUPER_ADMIN)', async () => {
      validarContraComponente('ErrorValidacion', conforme('GET', '/pedidos', await pedir('get', '/api/pedidos?estado=VOLANDO', esc.usuarios.cliente1), 400));
      conforme('GET', '/pedidos', await pedir('get', '/api/pedidos'), 401);
      conforme('GET', '/pedidos', await pedir('get', '/api/pedidos', esc.usuarios.superAdmin), 403);
    });
  });

  describe('GET /pedidos/resumen', () => {
    it('200: ResumenPedidos para el ADMIN_CLINICA; 403 para el VETERINARIO y el CLIENTE', async () => {
      crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, []);
      const { data } = conforme('GET', '/pedidos/resumen', await pedir('get', '/api/pedidos/resumen', esc.usuarios.adminA), 200);
      expect(data).toEqual({ pendientes: 1, noLeidos: 1, vencidos: 0 });
      conforme('GET', '/pedidos/resumen', await pedir('get', '/api/pedidos/resumen', esc.usuarios.vetA1), 403);
      conforme('GET', '/pedidos/resumen', await pedir('get', '/api/pedidos/resumen', esc.usuarios.cliente1), 403);
    });
  });

  describe('GET /pedidos/{id}', () => {
    it('200 al dueño y al personal de la clínica; 404 PEDIDO_NO_ENCONTRADO a otro cliente; 400 con un id inválido', async () => {
      const a = producto();
      const pedido = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: a, cantidad: 1 }]);
      for (const quien of [esc.usuarios.cliente1, esc.usuarios.adminA, esc.usuarios.vetA1]) {
        sinCamposSinDocumentar('Pedido', conforme('GET', '/pedidos/{id}', await pedir('get', `/api/pedidos/${pedido.id}`, quien), 200).data);
      }
      expect(conforme('GET', '/pedidos/{id}', await pedir('get', `/api/pedidos/${pedido.id}`, esc.usuarios.cliente2), 404).error.code).toBe('PEDIDO_NO_ENCONTRADO');
      validarContraComponente('ErrorValidacion', conforme('GET', '/pedidos/{id}', await pedir('get', '/api/pedidos/no-es-uuid', esc.usuarios.cliente1), 400));
    });
  });

  describe('PATCH /pedidos/{id}/leido', () => {
    it('200 idempotente (leido true); 404 de otra clínica; 403 VETERINARIO y CLIENTE', async () => {
      const pedido = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, []);
      for (let i = 0; i < 2; i += 1) {
        const { data } = conforme('PATCH', '/pedidos/{id}/leido', await pedir('patch', `/api/pedidos/${pedido.id}/leido`, esc.usuarios.adminA), 200);
        expect(data.leido).toBe(true);
      }
      conforme('PATCH', '/pedidos/{id}/leido', await pedir('patch', `/api/pedidos/${pedido.id}/leido`, esc.usuarios.adminB), 404);
      conforme('PATCH', '/pedidos/{id}/leido', await pedir('patch', `/api/pedidos/${pedido.id}/leido`, esc.usuarios.vetA1), 403);
      conforme('PATCH', '/pedidos/{id}/leido', await pedir('patch', `/api/pedidos/${pedido.id}/leido`, esc.usuarios.cliente1), 403);
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/pedidos/{id}/leido', await pedir('patch', '/api/pedidos/no-es-uuid/leido', esc.usuarios.adminA), 400));
    });
  });

  describe('PATCH /pedidos/{id}/estado', () => {
    const cambiar = (id, quien, body) => pedir('patch', `/api/pedidos/${id}/estado`, quien, body);

    it('200: confirmar descuenta el stock; el Pedido devuelto es el del personal', async () => {
      const a = producto(esc.clinicas.A, { stock: 5 });
      const pedido = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: a, cantidad: 2 }]);
      const { data } = conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.adminA, { estado: 'CONFIRMADO' }), 200);
      expect(data).toMatchObject({ estado: 'CONFIRMADO', leido: true });
      sinCamposSinDocumentar('Pedido', data);
      expect(db.$tabla('producto').find((p) => p.id === a.id).stock).toBe(3);
    });

    it('200: el CLIENTE cancela el suyo (vista del cliente)', async () => {
      const pedido = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, []);
      const { data } = conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.cliente1, { estado: 'CANCELADO' }), 200);
      expect(data.estado).toBe('CANCELADO');
      expect(data).not.toHaveProperty('cliente');
    });

    it('400 (RECHAZADO sin motivo), 403 (VETERINARIO y rol sin permiso), 404, 409 STOCK_INSUFICIENTE y 422 TRANSICION_INVALIDA', async () => {
      const a = producto(esc.clinicas.A, { stock: 1 });
      const pedido = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: a, cantidad: 3 }]);
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.adminA, { estado: 'RECHAZADO' }), 400));
      conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.vetA1, { estado: 'CONFIRMADO' }), 403);
      conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.cliente1, { estado: 'CONFIRMADO' }), 403);
      conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.cliente2, { estado: 'CANCELADO' }), 404);
      const sinStock = conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.adminA, { estado: 'CONFIRMADO' }), 409);
      expect(sinStock.error.code).toBe('STOCK_INSUFICIENTE');
      expect(sinStock.error.details).toEqual([{ productoId: a.id, nombre: a.nombre, solicitado: 3, disponible: 1 }]);
      expect(conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.adminA, { estado: 'ENTREGADO' }), 422).error.code).toBe('TRANSICION_INVALIDA');
    });

    it('409 CONFLICTO_ESTADO cuando el pedido cambia entre la lectura y la transacción', async () => {
      const a = producto(esc.clinicas.A, { stock: 5 });
      const pedido = crearPedido(db, esc.clinicas.A.id, esc.usuarios.cliente1.id, [{ producto: a, cantidad: 1 }]);
      jest.spyOn(db.pedido, 'updateMany').mockImplementationOnce(async () => ({ count: 0 }));
      expect(conforme('PATCH', '/pedidos/{id}/estado', await cambiar(pedido.id, esc.usuarios.adminA, { estado: 'CONFIRMADO' }), 409).error.code).toBe('CONFLICTO_ESTADO');
    });
  });
});

// =================================================================================================
// Adopción: mascotas, fotos, catálogo público y solicitudes
// =================================================================================================

describe('contrato: Adopción', () => {
  const { crearMascotaAdopcion, crearSolicitudAdopcion, crearClinicaEn } = require('../helpers/factories');

  const NUEVA = { nombre: 'Luna', especie: 'PERRO', sexo: 'HEMBRA', edadMeses: 18, tamano: 'MEDIANO', descripcion: 'Cariñosa y juguetona, busca un hogar.' };
  const mascota = (clinica = esc.clinicas.A, over = {}) => crearMascotaAdopcion(db, clinica.id, over);
  const subirFoto = (id, quien, { campo = 'foto', contenido = PNG_VALIDO } = {}) => {
    let req = api().post(`/api/adopciones/${id}/fotos`);
    if (quien) req = req.set('Authorization', bearer(quien));
    return req.attach(campo, contenido, { filename: 'f.png', contentType: 'image/png' });
  };
  const conFotos = async (id, n, quien = esc.usuarios.adminA) => {
    let ultimo;
    for (let i = 0; i < n; i += 1) ultimo = await subirFoto(id, quien);
    return ultimo;
  };
  const solicitud = (m, cliente = esc.usuarios.cliente1, over = {}) => crearSolicitudAdopcion(db, m.id, cliente.id, over);
  const MENSAJE = 'Tengo jardín y mucho tiempo para dedicarle.';

  describe('GET /adopciones', () => {
    it('200 (ADMIN_CLINICA y VETERINARIO): MascotaAdopcion con fotos, portada y solicitudes pendientes, y meta; sin la clave del archivo', async () => {
      const m = mascota();
      await conFotos(m.id, 2);
      solicitud(m);
      for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
        const res = await pedir('get', '/api/adopciones', quien);
        const cuerpo = conforme('GET', '/adopciones', res, 200);
        expect(cuerpo.data[0]).toMatchObject({ solicitudesPendientes: 1, estado: 'DISPONIBLE' });
        expect(cuerpo.data[0].fotos).toHaveLength(2);
        expect(cuerpo.meta).toEqual({ total: 1, pagina: 1, limite: 12, paginas: 1 });
        sinCamposSinDocumentar('MascotaAdopcion', cuerpo.data[0]);
        sinCamposSinDocumentar('FotoAdopcion', cuerpo.data[0].fotos[0]);
        expect(res.text).not.toContain('"clave"');
      }
    });

    it('400 con un parámetro inválido; 401 sin token; 403 para el CLIENTE', async () => {
      validarContraComponente('ErrorValidacion', conforme('GET', '/adopciones', await pedir('get', '/api/adopciones?especie=DRAGON', esc.usuarios.adminA), 400));
      expect(conforme('GET', '/adopciones', await pedir('get', '/api/adopciones'), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/adopciones', await pedir('get', '/api/adopciones', esc.usuarios.cliente1), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('POST /adopciones', () => {
    it('201: MascotaAdopcion DISPONIBLE de la clínica del token', async () => {
      const { data } = conforme('POST', '/adopciones', await pedir('post', '/api/adopciones', esc.usuarios.vetA1, NUEVA), 201);
      expect(data).toMatchObject({ clinicaId: esc.clinicas.A.id, estado: 'DISPONIBLE', fotos: [], portadaUrl: null });
      sinCamposSinDocumentar('MascotaAdopcion', data);
    });

    it('400 (estado en el cuerpo), 403 (CLIENTE)', async () => {
      validarContraComponente('ErrorValidacion', conforme('POST', '/adopciones', await pedir('post', '/api/adopciones', esc.usuarios.adminA, { ...NUEVA, estado: 'ADOPTADA' }), 400));
      conforme('POST', '/adopciones', await pedir('post', '/api/adopciones', esc.usuarios.cliente1, NUEVA), 403);
    });
  });

  describe('GET /adopciones/{id}', () => {
    it('200 con la ficha; 404 MASCOTA_ADOPCION_NO_ENCONTRADA de otra clínica; 400 con id inválido', async () => {
      const m = mascota();
      const ajena = mascota(esc.clinicas.B);
      sinCamposSinDocumentar('MascotaAdopcion', conforme('GET', '/adopciones/{id}', await pedir('get', `/api/adopciones/${m.id}`, esc.usuarios.vetA1), 200).data);
      expect(conforme('GET', '/adopciones/{id}', await pedir('get', `/api/adopciones/${ajena.id}`, esc.usuarios.adminA), 404).error.code).toBe('MASCOTA_ADOPCION_NO_ENCONTRADA');
      validarContraComponente('ErrorValidacion', conforme('GET', '/adopciones/{id}', await pedir('get', '/api/adopciones/no-es-uuid', esc.usuarios.adminA), 400));
    });
  });

  describe('PATCH /adopciones/{id}', () => {
    it('200 con los cambios; 409 MASCOTA_NO_DISPONIBLE si ya está ADOPTADA; 400 con cuerpo vacío; 404 y 403', async () => {
      const m = mascota();
      const adoptada = mascota(esc.clinicas.A, { estado: 'ADOPTADA' });
      const ajena = mascota(esc.clinicas.B);
      const { data } = conforme('PATCH', '/adopciones/{id}', await pedir('patch', `/api/adopciones/${m.id}`, esc.usuarios.adminA, { estado: 'EN_PROCESO', vacunado: true }), 200);
      expect(data).toMatchObject({ estado: 'EN_PROCESO', vacunado: true });
      sinCamposSinDocumentar('MascotaAdopcion', data);
      expect(conforme('PATCH', '/adopciones/{id}', await pedir('patch', `/api/adopciones/${adoptada.id}`, esc.usuarios.adminA, { estado: 'DISPONIBLE' }), 409).error.code).toBe('MASCOTA_NO_DISPONIBLE');
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/adopciones/{id}', await pedir('patch', `/api/adopciones/${m.id}`, esc.usuarios.adminA, {}), 400));
      conforme('PATCH', '/adopciones/{id}', await pedir('patch', `/api/adopciones/${ajena.id}`, esc.usuarios.adminA, { vacunado: true }), 404);
      conforme('PATCH', '/adopciones/{id}', await pedir('patch', `/api/adopciones/${m.id}`, esc.usuarios.cliente1, { vacunado: true }), 403);
    });
  });

  describe('DELETE /adopciones/{id}', () => {
    it('204 sin cuerpo; 409 MASCOTA_CON_SOLICITUDES; 404 de otra clínica; 403 CLIENTE; 400 id inválido', async () => {
      const libre = mascota();
      const conSolicitud = mascota();
      solicitud(conSolicitud);
      const ajena = mascota(esc.clinicas.B);
      conforme('DELETE', '/adopciones/{id}', await pedir('delete', `/api/adopciones/${libre.id}`, esc.usuarios.adminA), 204);
      expect(conforme('DELETE', '/adopciones/{id}', await pedir('delete', `/api/adopciones/${conSolicitud.id}`, esc.usuarios.adminA), 409).error.code).toBe('MASCOTA_CON_SOLICITUDES');
      conforme('DELETE', '/adopciones/{id}', await pedir('delete', `/api/adopciones/${ajena.id}`, esc.usuarios.adminA), 404);
      conforme('DELETE', '/adopciones/{id}', await pedir('delete', `/api/adopciones/${conSolicitud.id}`, esc.usuarios.cliente1), 403);
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/adopciones/{id}', await pedir('delete', '/api/adopciones/no-es-uuid', esc.usuarios.adminA), 400));
    });
  });

  describe('POST /adopciones/{id}/fotos', () => {
    it('200: la petición multipart cumple lo documentado y la galería trae la foto', async () => {
      expect(validarPeticionMultipart('POST', '/adopciones/{id}/fotos', { foto: PNG_VALIDO })).toBe(true);
      const m = mascota();
      const { data } = conforme('POST', '/adopciones/{id}/fotos', await subirFoto(m.id, esc.usuarios.vetA1), 200);
      expect(data.fotos).toHaveLength(1);
      expect(data.portadaUrl).toBe(data.fotos[0].url);
      sinCamposSinDocumentar('MascotaAdopcion', data);
    });

    it('400 ARCHIVO_REQUERIDO / VALIDATION_ERROR, 409 LIMITE_FOTOS, 413, 415, 404 y 403', async () => {
      const m = mascota();
      expect(conforme('POST', '/adopciones/{id}/fotos', await pedir('post', `/api/adopciones/${m.id}/fotos`, esc.usuarios.adminA, {}), 400).error.code).toBe('ARCHIVO_REQUERIDO');
      validarContraComponente('ErrorValidacion', conforme('POST', '/adopciones/{id}/fotos', await subirFoto(m.id, esc.usuarios.adminA, { campo: 'imagen' }), 400));
      expect(conforme('POST', '/adopciones/{id}/fotos', await subirFoto(m.id, esc.usuarios.adminA, { contenido: pngDeTamano(1024 * 1024 + 1) }), 413).error.code).toBe('ARCHIVO_DEMASIADO_GRANDE');
      expect(conforme('POST', '/adopciones/{id}/fotos', await subirFoto(m.id, esc.usuarios.adminA, { contenido: SVG }), 415).error.code).toBe('TIPO_ARCHIVO_NO_PERMITIDO');
      await conFotos(m.id, 4);
      expect(conforme('POST', '/adopciones/{id}/fotos', await subirFoto(m.id, esc.usuarios.adminA), 409).error.code).toBe('LIMITE_FOTOS');
      const ajena = mascota(esc.clinicas.B);
      expect(conforme('POST', '/adopciones/{id}/fotos', await subirFoto(ajena.id, esc.usuarios.adminA), 404).error.code).toBe('MASCOTA_ADOPCION_NO_ENCONTRADA');
      conforme('POST', '/adopciones/{id}/fotos', await subirFoto(m.id, esc.usuarios.cliente1), 403);
    });
  });

  describe('PUT /adopciones/{id}/fotos/orden', () => {
    it('200: galería reordenada con la nueva portada; 400 si la lista no es el conjunto actual; 404; 403', async () => {
      const m = mascota();
      await conFotos(m.id, 3);
      const ids = db.$tabla('fotoAdopcion').filter((f) => f.mascotaAdopcionId === m.id).sort((a, b) => a.orden - b.orden).map((f) => f.id);
      const { data } = conforme('PUT', '/adopciones/{id}/fotos/orden', await pedir('put', `/api/adopciones/${m.id}/fotos/orden`, esc.usuarios.vetA1, { fotoIds: [ids[2], ids[0], ids[1]] }), 200);
      expect(data.fotos.map((f) => f.id)).toEqual([ids[2], ids[0], ids[1]]);
      sinCamposSinDocumentar('MascotaAdopcion', data);
      const malo = conforme('PUT', '/adopciones/{id}/fotos/orden', await pedir('put', `/api/adopciones/${m.id}/fotos/orden`, esc.usuarios.adminA, { fotoIds: [ids[0]] }), 400);
      validarContraComponente('ErrorValidacion', malo);
      expect(campos(malo)).toEqual(['fotoIds']);
      const ajena = mascota(esc.clinicas.B);
      conforme('PUT', '/adopciones/{id}/fotos/orden', await pedir('put', `/api/adopciones/${ajena.id}/fotos/orden`, esc.usuarios.adminA, { fotoIds: [ids[0]] }), 404);
      conforme('PUT', '/adopciones/{id}/fotos/orden', await pedir('put', `/api/adopciones/${m.id}/fotos/orden`, esc.usuarios.cliente1, { fotoIds: [ids[0]] }), 403);
    });
  });

  describe('DELETE /adopciones/{id}/fotos/{fotoId}', () => {
    it('200: la galería renumerada; 404 FOTO_NO_ENCONTRADA / MASCOTA_ADOPCION_NO_ENCONTRADA; 403; 400', async () => {
      const m = mascota();
      await conFotos(m.id, 2);
      const [f0, f1] = db.$tabla('fotoAdopcion').filter((f) => f.mascotaAdopcionId === m.id).sort((a, b) => a.orden - b.orden);
      const { data } = conforme('DELETE', '/adopciones/{id}/fotos/{fotoId}', await pedir('delete', `/api/adopciones/${m.id}/fotos/${f0.id}`, esc.usuarios.adminA), 200);
      expect(data.fotos).toEqual([expect.objectContaining({ id: f1.id, orden: 0 })]);
      sinCamposSinDocumentar('MascotaAdopcion', data);
      expect(conforme('DELETE', '/adopciones/{id}/fotos/{fotoId}', await pedir('delete', `/api/adopciones/${m.id}/fotos/${crypto.randomUUID()}`, esc.usuarios.adminA), 404).error.code).toBe('FOTO_NO_ENCONTRADA');
      const ajena = mascota(esc.clinicas.B);
      expect(conforme('DELETE', '/adopciones/{id}/fotos/{fotoId}', await pedir('delete', `/api/adopciones/${ajena.id}/fotos/${f1.id}`, esc.usuarios.adminA), 404).error.code).toBe('MASCOTA_ADOPCION_NO_ENCONTRADA');
      conforme('DELETE', '/adopciones/{id}/fotos/{fotoId}', await pedir('delete', `/api/adopciones/${m.id}/fotos/${f1.id}`, esc.usuarios.cliente1), 403);
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/adopciones/{id}/fotos/{fotoId}', await pedir('delete', `/api/adopciones/${m.id}/fotos/no-es-uuid`, esc.usuarios.adminA), 400));
    });
  });

  describe('GET /public/adopciones', () => {
    it('200 sin token: TarjetaAdopcion solo de las abiertas de clínicas activas, con meta; sin datos internos', async () => {
      const m = mascota(esc.clinicas.A, { nombre: 'Visible' });
      await conFotos(m.id, 1);
      mascota(esc.clinicas.A, { nombre: 'Adoptada', estado: 'ADOPTADA' });
      mascota(esc.clinicas.S, { nombre: 'De suspendida' });
      solicitud(m);
      const cuerpo = conforme('GET', '/public/adopciones', await api().get('/api/public/adopciones'), 200);
      expect(cuerpo.data.map((d) => d.nombre)).toEqual(['Visible']);
      expect(cuerpo.meta.total).toBe(1);
      sinCamposSinDocumentar('TarjetaAdopcion', cuerpo.data[0]);
      sinCamposSinDocumentar('ClinicaDeAdopcion', cuerpo.data[0].clinica);
    });

    it('200 con ubicación: distanciaKm y orden por cercanía; 400 con lat sin lng', async () => {
      const lima = crearClinicaEn(db, -12.1219, -77.0297, { nombre: 'Lima' });
      mascota(lima, { nombre: 'Cercana' });
      const cuerpo = conforme('GET', '/public/adopciones', await api().get('/api/public/adopciones?lat=-12.12&lng=-77.03'), 200);
      expect(cuerpo.data[0].distanciaKm).toBeGreaterThanOrEqual(0);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/adopciones', await api().get('/api/public/adopciones?lat=-12.12'), 400));
    });
  });

  describe('GET /public/adopciones/{id}', () => {
    it('200 sin token: DetalleAdopcion con la clínica y su teléfono; 404 si está ADOPTADA; 400 con id inválido', async () => {
      const m = mascota(esc.clinicas.A, { estadoSalud: 'Sana' });
      const adoptada = mascota(esc.clinicas.A, { estado: 'ADOPTADA' });
      const { data } = conforme('GET', '/public/adopciones/{id}', await api().get(`/api/public/adopciones/${m.id}`), 200);
      sinCamposSinDocumentar('DetalleAdopcion', data);
      sinCamposSinDocumentar('ClinicaDeAdopcionDetalle', data.clinica);
      expect(conforme('GET', '/public/adopciones/{id}', await api().get(`/api/public/adopciones/${adoptada.id}`), 404).error.code).toBe('MASCOTA_ADOPCION_NO_ENCONTRADA');
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/adopciones/{id}', await api().get('/api/public/adopciones/no-es-uuid'), 400));
    });
  });

  describe('GET /public/adopciones/{id}/fotos/{fotoId}', () => {
    it('200 sin token: imagen binaria validada por Content-Type, bytes y cabeceras documentadas (PNG y JPEG)', async () => {
      for (const [contenido, tipo] of [[PNG_VALIDO, 'image/png'], [JPEG_VALIDO, 'image/jpeg']]) {
        const m = mascota();
        await subirFoto(m.id, esc.usuarios.adminA, { contenido });
        const [f] = db.$tabla('fotoAdopcion').filter((x) => x.mascotaAdopcionId === m.id);
        const res = await api().get(`/api/public/adopciones/${m.id}/fotos/${f.id}`);
        conforme('GET', '/public/adopciones/{id}/fotos/{fotoId}', res, 200);
        expect(res.headers['content-type']).toBe(tipo);
        expect(res.headers['content-disposition']).toMatch(/^inline; filename="foto\.(png|jpg)"$/);
      }
    });

    it('404 FOTO_NO_ENCONTRADA y 400 con un fotoId que no es UUID', async () => {
      const m = mascota();
      expect(conforme('GET', '/public/adopciones/{id}/fotos/{fotoId}', await api().get(`/api/public/adopciones/${m.id}/fotos/${crypto.randomUUID()}`), 404).error.code).toBe('FOTO_NO_ENCONTRADA');
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/adopciones/{id}/fotos/{fotoId}', await api().get(`/api/public/adopciones/${m.id}/fotos/no-es-uuid`), 400));
    });
  });

  describe('POST /adopciones/{id}/solicitudes', () => {
    it('201: SolicitudAdopcion PENDIENTE en la vista del cliente (sin leida ni cliente)', async () => {
      const m = mascota();
      const res = await pedir('post', `/api/adopciones/${m.id}/solicitudes`, esc.usuarios.cliente1, { mensaje: MENSAJE, telefonoContacto: '+51 999 111 222' });
      const { data } = conforme('POST', '/adopciones/{id}/solicitudes', res, 201);
      expect(data).toMatchObject({ estado: 'PENDIENTE', telefonoContacto: '+51 999 111 222' });
      expect(data).not.toHaveProperty('cliente');
      sinCamposSinDocumentar('SolicitudAdopcion', data);
      sinCamposSinDocumentar('MascotaDeSolicitud', data.mascota);
    });

    it('400 (estado en el cuerpo), 403 (ADMIN_CLINICA), 404, 409 SOLICITUD_ADOPCION_DUPLICADA / MASCOTA_NO_DISPONIBLE / LIMITE_SOLICITUDES_PENDIENTES', async () => {
      const m = mascota();
      const ruta = `/api/adopciones/${m.id}/solicitudes`;
      validarContraComponente('ErrorValidacion', conforme('POST', '/adopciones/{id}/solicitudes', await pedir('post', ruta, esc.usuarios.cliente1, { mensaje: MENSAJE, estado: 'APROBADA' }), 400));
      conforme('POST', '/adopciones/{id}/solicitudes', await pedir('post', ruta, esc.usuarios.adminA, { mensaje: MENSAJE }), 403);
      conforme('POST', '/adopciones/{id}/solicitudes', await pedir('post', `/api/adopciones/${crypto.randomUUID()}/solicitudes`, esc.usuarios.cliente1, { mensaje: MENSAJE }), 404);
      conforme('POST', '/adopciones/{id}/solicitudes', await pedir('post', ruta, esc.usuarios.cliente1, { mensaje: MENSAJE }), 201);
      expect(conforme('POST', '/adopciones/{id}/solicitudes', await pedir('post', ruta, esc.usuarios.cliente1, { mensaje: MENSAJE }), 409).error.code).toBe('SOLICITUD_ADOPCION_DUPLICADA');
      const adoptada = mascota(esc.clinicas.A, { estado: 'ADOPTADA' });
      expect(conforme('POST', '/adopciones/{id}/solicitudes', await pedir('post', `/api/adopciones/${adoptada.id}/solicitudes`, esc.usuarios.cliente2, { mensaje: MENSAJE }), 409).error.code).toBe('MASCOTA_NO_DISPONIBLE');
      for (let i = 0; i < 5; i += 1) solicitud(mascota(), esc.usuarios.cliente2);
      expect(conforme('POST', '/adopciones/{id}/solicitudes', await pedir('post', ruta, esc.usuarios.cliente2, { mensaje: MENSAJE }), 409).error.code).toBe('LIMITE_SOLICITUDES_PENDIENTES');
    });
  });

  describe('GET /solicitudes-adopcion', () => {
    it('200: vista del CLIENTE (sin contacto) y vista del PERSONAL (con leida, enConflicto y cliente), con meta', async () => {
      solicitud(mascota());
      const cliente = conforme('GET', '/solicitudes-adopcion', await pedir('get', '/api/solicitudes-adopcion', esc.usuarios.cliente1), 200);
      expect(cliente.data[0]).not.toHaveProperty('cliente');
      sinCamposSinDocumentar('SolicitudAdopcion', cliente.data[0]);
      for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
        const personal = conforme('GET', '/solicitudes-adopcion', await pedir('get', '/api/solicitudes-adopcion', quien), 200);
        expect(personal.data[0]).toMatchObject({ leida: false, enConflicto: false, cliente: { email: esc.usuarios.cliente1.email } });
        sinCamposSinDocumentar('SolicitudAdopcion', personal.data[0]);
        sinCamposSinDocumentar('ClienteDeSolicitudAdopcion', personal.data[0].cliente);
        expect(personal.meta).toEqual({ total: 1, pagina: 1, limite: 12, paginas: 1 });
      }
    });

    it('400 (estado inválido), 401 y 403 (SUPER_ADMIN)', async () => {
      validarContraComponente('ErrorValidacion', conforme('GET', '/solicitudes-adopcion', await pedir('get', '/api/solicitudes-adopcion?estado=X', esc.usuarios.cliente1), 400));
      conforme('GET', '/solicitudes-adopcion', await pedir('get', '/api/solicitudes-adopcion'), 401);
      conforme('GET', '/solicitudes-adopcion', await pedir('get', '/api/solicitudes-adopcion', esc.usuarios.superAdmin), 403);
    });
  });

  describe('GET /solicitudes-adopcion/resumen', () => {
    it('200: ResumenSolicitudesAdopcion para el personal; 403 para el CLIENTE', async () => {
      solicitud(mascota());
      for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
        const { data } = conforme('GET', '/solicitudes-adopcion/resumen', await pedir('get', '/api/solicitudes-adopcion/resumen', quien), 200);
        expect(data).toEqual({ pendientes: 1, noLeidas: 1, vencidas: 0 });
      }
      conforme('GET', '/solicitudes-adopcion/resumen', await pedir('get', '/api/solicitudes-adopcion/resumen', esc.usuarios.cliente1), 403);
    });
  });

  describe('PATCH /solicitudes-adopcion/{id}/leida', () => {
    it('200 idempotente (leida true); 404 de otra clínica; 403 CLIENTE; 400 con id inválido', async () => {
      const s = solicitud(mascota());
      for (let i = 0; i < 2; i += 1) {
        const { data } = conforme('PATCH', '/solicitudes-adopcion/{id}/leida', await pedir('patch', `/api/solicitudes-adopcion/${s.id}/leida`, esc.usuarios.vetA1), 200);
        expect(data.leida).toBe(true);
      }
      expect(conforme('PATCH', '/solicitudes-adopcion/{id}/leida', await pedir('patch', `/api/solicitudes-adopcion/${s.id}/leida`, esc.usuarios.adminB), 404).error.code).toBe('SOLICITUD_ADOPCION_NO_ENCONTRADA');
      conforme('PATCH', '/solicitudes-adopcion/{id}/leida', await pedir('patch', `/api/solicitudes-adopcion/${s.id}/leida`, esc.usuarios.cliente1), 403);
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/solicitudes-adopcion/{id}/leida', await pedir('patch', '/api/solicitudes-adopcion/no-es-uuid/leida', esc.usuarios.adminA), 400));
    });
  });

  describe('PATCH /solicitudes-adopcion/{id}/estado', () => {
    const cambiar = (id, quien, body) => pedir('patch', `/api/solicitudes-adopcion/${id}/estado`, quien, body);

    it('200: aprobar deja la mascota ADOPTADA y la otra solicitud «en conflicto» (sin rechazarla)', async () => {
      const m = mascota();
      const s1 = solicitud(m, esc.usuarios.cliente1);
      const s2 = solicitud(m, esc.usuarios.cliente2);
      const { data } = conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s1.id, esc.usuarios.adminA, { estado: 'APROBADA' }), 200);
      expect(data).toMatchObject({ estado: 'APROBADA', leida: true, mascota: { estado: 'ADOPTADA' } });
      sinCamposSinDocumentar('SolicitudAdopcion', data);
      const bandeja = conforme('GET', '/solicitudes-adopcion', await pedir('get', '/api/solicitudes-adopcion', esc.usuarios.adminA), 200);
      expect(bandeja.data.find((x) => x.id === s2.id)).toMatchObject({ estado: 'PENDIENTE', enConflicto: true });
    });

    it('200: rechazar con motivo y cancelar (cliente)', async () => {
      const m = mascota();
      const s1 = solicitud(m, esc.usuarios.cliente1);
      const s2 = solicitud(m, esc.usuarios.cliente2);
      const rechazada = conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s1.id, esc.usuarios.vetA1, { estado: 'RECHAZADA', motivoRechazo: 'Ya hay otra familia en proceso' }), 200);
      expect(rechazada.data).toMatchObject({ estado: 'RECHAZADA', motivoRechazo: 'Ya hay otra familia en proceso' });
      const cancelada = conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s2.id, esc.usuarios.cliente2, { estado: 'CANCELADA' }), 200);
      expect(cancelada.data.estado).toBe('CANCELADA');
      expect(cancelada.data).not.toHaveProperty('cliente');
    });

    it('400 (RECHAZADA sin motivo), 403, 404, 409 MASCOTA_NO_DISPONIBLE, 409 CONFLICTO_ESTADO y 422 TRANSICION_INVALIDA', async () => {
      const m = mascota();
      const s1 = solicitud(m, esc.usuarios.cliente1);
      const s2 = solicitud(m, esc.usuarios.cliente2);
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s1.id, esc.usuarios.adminA, { estado: 'RECHAZADA' }), 400));
      conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s1.id, esc.usuarios.cliente1, { estado: 'APROBADA' }), 403);
      conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s1.id, esc.usuarios.adminB, { estado: 'APROBADA' }), 404);
      conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s1.id, esc.usuarios.adminA, { estado: 'APROBADA' }), 200);
      expect(conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s2.id, esc.usuarios.adminA, { estado: 'APROBADA' }), 409).error.code).toBe('MASCOTA_NO_DISPONIBLE');
      expect(conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s1.id, esc.usuarios.adminA, { estado: 'APROBADA' }), 422).error.code).toBe('TRANSICION_INVALIDA');
      const m2 = mascota();
      const s3 = solicitud(m2, esc.usuarios.cliente1);
      jest.spyOn(db.solicitudAdopcion, 'updateMany').mockImplementationOnce(async () => ({ count: 0 }));
      expect(conforme('PATCH', '/solicitudes-adopcion/{id}/estado', await cambiar(s3.id, esc.usuarios.adminA, { estado: 'APROBADA' }), 409).error.code).toBe('CONFLICTO_ESTADO');
    });
  });
});

// =================================================================================================
// Favoritos (mejora C4)
// =================================================================================================

describe('contrato: Favoritos', () => {
  const { crearFavoritoClinica } = require('../helpers/factories');

  describe('GET /favoritos', () => {
    it('200: lista de ClinicaPublica solo del cliente; 401 sin token; 403 para el personal y el super admin', async () => {
      crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.A.id);
      crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.B.id);
      crearFavoritoClinica(db, esc.usuarios.cliente2.id, esc.clinicas.A.id);
      const cuerpo = conforme('GET', '/favoritos', await pedir('get', '/api/favoritos', esc.usuarios.cliente1), 200);
      expect(cuerpo.data).toHaveLength(2);
      for (const clinica of cuerpo.data) sinCamposSinDocumentar('ClinicaPublica', clinica);
      expect(conforme('GET', '/favoritos', await pedir('get', '/api/favoritos'), 401).error.code).toBe('TOKEN_INVALIDO');
      for (const quien of ['adminA', 'vetA1', 'superAdmin']) {
        expect(conforme('GET', '/favoritos', await pedir('get', '/api/favoritos', esc.usuarios[quien]), 403).error.code).toBe('ROL_NO_PERMITIDO');
      }
    });
  });

  describe('POST /favoritos/{clinicaId}', () => {
    it('200: devuelve la ClinicaPublica (idempotente); 404 si está suspendida; 400 con un id inválido; 401; 403', async () => {
      const ruta = '/api/favoritos/' + esc.clinicas.A.id;
      const cuerpo = conforme('POST', '/favoritos/{clinicaId}', await pedir('post', ruta, esc.usuarios.cliente1), 200);
      sinCamposSinDocumentar('ClinicaPublica', cuerpo.data);
      conforme('POST', '/favoritos/{clinicaId}', await pedir('post', ruta, esc.usuarios.cliente1), 200);
      expect(db.$tabla('favoritoClinica')).toHaveLength(1);
      expect(conforme('POST', '/favoritos/{clinicaId}', await pedir('post', '/api/favoritos/' + esc.clinicas.S.id, esc.usuarios.cliente1), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
      validarContraComponente('ErrorValidacion', conforme('POST', '/favoritos/{clinicaId}', await pedir('post', '/api/favoritos/no-es-uuid', esc.usuarios.cliente1), 400));
      expect(conforme('POST', '/favoritos/{clinicaId}', await pedir('post', ruta), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('POST', '/favoritos/{clinicaId}', await pedir('post', ruta, esc.usuarios.adminA), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('DELETE /favoritos/{clinicaId}', () => {
    it('204 sin cuerpo (idempotente); 400 con un id inválido; 401; 403', async () => {
      crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.A.id);
      const ruta = '/api/favoritos/' + esc.clinicas.A.id;
      conforme('DELETE', '/favoritos/{clinicaId}', await pedir('delete', ruta, esc.usuarios.cliente1), 204);
      conforme('DELETE', '/favoritos/{clinicaId}', await pedir('delete', ruta, esc.usuarios.cliente1), 204);
      expect(db.$tabla('favoritoClinica')).toHaveLength(0);
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/favoritos/{clinicaId}', await pedir('delete', '/api/favoritos/xyz', esc.usuarios.cliente1), 400));
      expect(conforme('DELETE', '/favoritos/{clinicaId}', await pedir('delete', ruta), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('DELETE', '/favoritos/{clinicaId}', await pedir('delete', ruta, esc.usuarios.vetA1), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });
});

// =================================================================================================
// Disponibilidad del veterinario (Fase B de PLAN_HORARIOS_RECOMENDACIONES)
// =================================================================================================

describe('contrato: Disponibilidad', () => {
  const { crearHorario, crearCita } = require('../helpers/factories');
  const RUTA = (id) => `/api/disponibilidad/veterinarios/${id}`;
  const BODY = {
    semana: [
      { diaSemana: 1, inicio: '09:00', fin: '13:00' },
      { diaSemana: 1, inicio: '15:00', fin: '19:00' },
    ],
    excepciones: [
      { fecha: '2030-02-05', libre: true },
      { fecha: '2030-02-06', bloques: [{ inicio: '10:00', fin: '12:00' }] },
    ],
  };

  describe('GET /disponibilidad/veterinarios/{id}', () => {
    it('200: sin horario (definido false) y con horario; 400, 401, 403 (rol y HORARIO_AJENO) y 404', async () => {
      const v1 = esc.usuarios.vetA1;
      const vacio = conforme('GET', '/disponibilidad/veterinarios/{id}', await pedir('get', RUTA(v1.id), esc.usuarios.adminA), 200);
      expect(vacio.data.definido).toBe(false);

      crearHorario(db, esc.clinicas.A.id, v1.id, { diaSemana: 1, inicioMin: 540, finMin: 780 });
      crearHorario(db, esc.clinicas.A.id, v1.id, { fecha: '2030-03-01', libre: true });
      const lleno = conforme('GET', '/disponibilidad/veterinarios/{id}', await pedir('get', RUTA(v1.id), v1), 200);
      expect(lleno.data.definido).toBe(true);

      validarContraComponente('ErrorValidacion', conforme('GET', '/disponibilidad/veterinarios/{id}', await pedir('get', RUTA('xyz'), esc.usuarios.adminA), 400));
      expect(conforme('GET', '/disponibilidad/veterinarios/{id}', await pedir('get', RUTA(v1.id)), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/disponibilidad/veterinarios/{id}', await pedir('get', RUTA(v1.id), esc.usuarios.cliente1), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('GET', '/disponibilidad/veterinarios/{id}', await pedir('get', RUTA(esc.usuarios.vetA2.id), v1), 403).error.code).toBe('HORARIO_AJENO');
      expect(conforme('GET', '/disponibilidad/veterinarios/{id}', await pedir('get', RUTA(esc.usuarios.vetB1.id), esc.usuarios.adminA), 404).error.code).toBe('VETERINARIO_NO_ENCONTRADO');
    });
  });

  describe('PUT /disponibilidad/veterinarios/{id}', () => {
    it('200 con el horario guardado; 400 (solapes, campo extra), 401, 403 y 404', async () => {
      const v1 = esc.usuarios.vetA1;
      const guardado = conforme('PUT', '/disponibilidad/veterinarios/{id}', await pedir('put', RUTA(v1.id), esc.usuarios.adminA, BODY), 200);
      expect(guardado.data.excepciones).toHaveLength(2);
      conforme('PUT', '/disponibilidad/veterinarios/{id}', await pedir('put', RUTA(v1.id), v1, { semana: [], excepciones: [] }), 200);

      const solapado = { semana: [{ diaSemana: 1, inicio: '09:00', fin: '13:00' }, { diaSemana: 1, inicio: '12:00', fin: '14:00' }], excepciones: [] };
      validarContraComponente('ErrorValidacion', conforme('PUT', '/disponibilidad/veterinarios/{id}', await pedir('put', RUTA(v1.id), v1, solapado), 400));
      validarContraComponente('ErrorValidacion', conforme('PUT', '/disponibilidad/veterinarios/{id}', await pedir('put', RUTA(v1.id), v1, { ...BODY, clinicaId: esc.clinicas.B.id }), 400));
      expect(conforme('PUT', '/disponibilidad/veterinarios/{id}', await pedir('put', RUTA(v1.id), undefined, BODY), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('PUT', '/disponibilidad/veterinarios/{id}', await pedir('put', RUTA(v1.id), esc.usuarios.cliente1, BODY), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PUT', '/disponibilidad/veterinarios/{id}', await pedir('put', RUTA(esc.usuarios.vetA2.id), v1, BODY), 403).error.code).toBe('HORARIO_AJENO');
      expect(conforme('PUT', '/disponibilidad/veterinarios/{id}', await pedir('put', RUTA(esc.usuarios.vetB1.id), esc.usuarios.adminA, BODY), 404).error.code).toBe('VETERINARIO_NO_ENCONTRADO');
    });

    it('400 por una excepción con fecha pasada (el error lo lanza el servicio, con details por campo)', async () => {
      const res = await pedir('put', RUTA(esc.usuarios.vetA1.id), esc.usuarios.adminA, { semana: [], excepciones: [{ fecha: '2030-01-01', libre: true }] });
      const cuerpo = conforme('PUT', '/disponibilidad/veterinarios/{id}', res, 400);
      validarContraComponente('ErrorValidacion', cuerpo);
      expect(campos(cuerpo)).toEqual(['excepciones.0.fecha']);
    });
  });

  describe('GET /public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', () => {
    const RUTA_PUBLICA = (clinicaId, id, fecha = '2030-01-15') => `/api/public/clinicas/${clinicaId}/veterinarios/${id}/disponibilidad?fecha=${fecha}`;

    it('200 sin restricción y con restricción y tramos ocupados; 400, 404 de clínica y de veterinario', async () => {
      const v1 = esc.usuarios.vetA1;
      const A = esc.clinicas.A.id;
      const libre = conforme('GET', '/public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', await pedir('get', RUTA_PUBLICA(A, v1.id)), 200);
      expect(libre.data.restringido).toBe(false);

      crearHorario(db, A, v1.id, { diaSemana: 2, inicioMin: 540, finMin: 780 });
      crearCita(db, {
        clinicaId: A,
        servicioId: esc.servicios.consultaA.id,
        veterinarioId: v1.id,
        mascotaId: esc.mascotas.firulais.id,
        fechaHora: '2030-01-15T15:00:00.000Z', // 10:00 en Lima
        estado: 'CONFIRMADA',
      });
      const con = conforme('GET', '/public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', await pedir('get', RUTA_PUBLICA(A, v1.id)), 200);
      expect(con.data).toMatchObject({ restringido: true, bloques: [{ inicio: '09:00', fin: '13:00' }], ocupados: [{ inicio: '10:00', fin: '10:30' }] });

      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', await pedir('get', RUTA_PUBLICA(A, v1.id, '2030-02-31')), 400));
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', await pedir('get', RUTA_PUBLICA('xyz', v1.id)), 400));
      expect(conforme('GET', '/public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', await pedir('get', RUTA_PUBLICA(esc.clinicas.S.id, v1.id)), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
      expect(conforme('GET', '/public/clinicas/{clinicaId}/veterinarios/{id}/disponibilidad', await pedir('get', RUTA_PUBLICA(A, esc.usuarios.vetAInactivo.id)), 404).error.code).toBe('VETERINARIO_NO_ENCONTRADO');
    });
  });

  it('POST /citas: 422 FUERA_DE_HORARIO es un código documentado de esa operación', async () => {
    crearHorario(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { diaSemana: 2, inicioMin: 540, finMin: 780 });
    const cuerpo = {
      clinicaId: esc.clinicas.A.id,
      veterinarioId: esc.usuarios.vetA1.id,
      mascotaId: esc.mascotas.firulais.id,
      servicioId: esc.servicios.consultaA.id,
      fechaHora: '2030-01-15T22:00:00.000Z', // 17:00 en Lima: fuera del horario
    };
    const res = await pedir('post', '/api/citas', esc.usuarios.cliente1, cuerpo);
    expect(conforme('POST', '/citas', res, 422).error.code).toBe('FUERA_DE_HORARIO');
  });
});

// =================================================================================================
// Recomendaciones por especie (Fase C de PLAN_HORARIOS_RECOMENDACIONES)
// =================================================================================================

describe('contrato: Recomendaciones', () => {
  const { crearRecomendacion } = require('../helpers/factories');
  const VALIDA = { especie: 'GATO', categoria: 'LIMPIEZA', titulo: 'Limpieza del arenero', contenido: 'Retira los residuos del arenero a diario.' };
  const deVet1 = (over = {}) => crearRecomendacion(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, over);
  const deVet2 = (over = {}) => crearRecomendacion(db, esc.clinicas.A.id, esc.usuarios.vetA2.id, over);

  describe('GET /recomendaciones', () => {
    it('200: lista paginada con meta; 400, 401 y 403', async () => {
      deVet1();
      deVet2({ titulo: 'De la compañera', especie: 'GATO' });
      const cuerpo = conforme('GET', '/recomendaciones', await pedir('get', '/api/recomendaciones', esc.usuarios.vetA1), 200);
      expect(cuerpo.data).toHaveLength(2);
      expect(cuerpo.meta.total).toBe(2);
      conforme('GET', '/recomendaciones', await pedir('get', '/api/recomendaciones?mias=true&activa=true&especie=PERRO', esc.usuarios.adminA), 200);

      validarContraComponente('ErrorValidacion', conforme('GET', '/recomendaciones', await pedir('get', '/api/recomendaciones?especie=DRAGON', esc.usuarios.vetA1), 400));
      expect(conforme('GET', '/recomendaciones', await pedir('get', '/api/recomendaciones'), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/recomendaciones', await pedir('get', '/api/recomendaciones', esc.usuarios.cliente1), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('POST /recomendaciones', () => {
    it('201 con la recomendación; 400 (HTML y campo extra), 401 y 403', async () => {
      const cuerpo = conforme('POST', '/recomendaciones', await pedir('post', '/api/recomendaciones', esc.usuarios.vetA1, VALIDA), 201);
      expect(cuerpo.data.esMia).toBe(true);

      validarContraComponente('ErrorValidacion', conforme('POST', '/recomendaciones', await pedir('post', '/api/recomendaciones', esc.usuarios.vetA1, { ...VALIDA, titulo: '<b>x</b> título' }), 400));
      validarContraComponente('ErrorValidacion', conforme('POST', '/recomendaciones', await pedir('post', '/api/recomendaciones', esc.usuarios.vetA1, { ...VALIDA, autorId: esc.usuarios.vetA2.id }), 400));
      expect(conforme('POST', '/recomendaciones', await pedir('post', '/api/recomendaciones', undefined, VALIDA), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('POST', '/recomendaciones', await pedir('post', '/api/recomendaciones', esc.usuarios.cliente1, VALIDA), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('PATCH /recomendaciones/{id}', () => {
    it('200 para el autor y el administrador; 400, 401, 403 (rol y RECOMENDACION_AJENA) y 404', async () => {
      const mia = deVet1();
      const ajena = deVet2();
      conforme('PATCH', '/recomendaciones/{id}', await pedir('patch', `/api/recomendaciones/${mia.id}`, esc.usuarios.vetA1, { activa: false }), 200);
      conforme('PATCH', '/recomendaciones/{id}', await pedir('patch', `/api/recomendaciones/${ajena.id}`, esc.usuarios.adminA, { titulo: 'Corregido' }), 200);

      validarContraComponente('ErrorValidacion', conforme('PATCH', '/recomendaciones/{id}', await pedir('patch', `/api/recomendaciones/${mia.id}`, esc.usuarios.vetA1, {}), 400));
      expect(conforme('PATCH', '/recomendaciones/{id}', await pedir('patch', `/api/recomendaciones/${mia.id}`, undefined, { activa: true }), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('PATCH', '/recomendaciones/{id}', await pedir('patch', `/api/recomendaciones/${mia.id}`, esc.usuarios.cliente1, { activa: true }), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PATCH', '/recomendaciones/{id}', await pedir('patch', `/api/recomendaciones/${ajena.id}`, esc.usuarios.vetA1, { activa: true }), 403).error.code).toBe('RECOMENDACION_AJENA');
      expect(conforme('PATCH', '/recomendaciones/{id}', await pedir('patch', `/api/recomendaciones/${mia.id}`, esc.usuarios.adminB, { activa: true }), 404).error.code).toBe('RECOMENDACION_NO_ENCONTRADA');
    });
  });

  describe('DELETE /recomendaciones/{id}', () => {
    it('204 para el autor y el administrador; 400, 401, 403 y 404', async () => {
      const mia = deVet1();
      const ajena = deVet2();
      conforme('DELETE', '/recomendaciones/{id}', await pedir('delete', `/api/recomendaciones/${mia.id}`, esc.usuarios.vetA1), 204);
      expect(conforme('DELETE', '/recomendaciones/{id}', await pedir('delete', `/api/recomendaciones/${ajena.id}`, esc.usuarios.vetA1), 403).error.code).toBe('RECOMENDACION_AJENA');
      expect(conforme('DELETE', '/recomendaciones/{id}', await pedir('delete', `/api/recomendaciones/${mia.id}`, esc.usuarios.adminA), 404).error.code).toBe('RECOMENDACION_NO_ENCONTRADA');
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/recomendaciones/{id}', await pedir('delete', '/api/recomendaciones/xyz', esc.usuarios.adminA), 400));
      expect(conforme('DELETE', '/recomendaciones/{id}', await pedir('delete', `/api/recomendaciones/${ajena.id}`), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('DELETE', '/recomendaciones/{id}', await pedir('delete', `/api/recomendaciones/${ajena.id}`, esc.usuarios.superAdmin), 403).error.code).toBe('ROL_NO_PERMITIDO');
      conforme('DELETE', '/recomendaciones/{id}', await pedir('delete', `/api/recomendaciones/${ajena.id}`, esc.usuarios.adminA), 204);
    });
  });

  describe('GET /public/clinicas/{clinicaId}/recomendaciones', () => {
    it('200 solo con las activas y sin autor; 400 y 404', async () => {
      deVet1({ titulo: 'Visible' });
      deVet2({ titulo: 'Oculta', activa: false });
      const cuerpo = conforme('GET', '/public/clinicas/{clinicaId}/recomendaciones', await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/recomendaciones`), 200);
      expect(cuerpo.data.map((r) => r.titulo)).toEqual(['Visible']);
      conforme('GET', '/public/clinicas/{clinicaId}/recomendaciones', await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/recomendaciones?especie=PERRO&categoria=CUIDADO&limite=5`), 200);

      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/{clinicaId}/recomendaciones', await pedir('get', '/api/public/clinicas/xyz/recomendaciones'), 400));
      expect(conforme('GET', '/public/clinicas/{clinicaId}/recomendaciones', await pedir('get', `/api/public/clinicas/${esc.clinicas.S.id}/recomendaciones`), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });
  });
});

// =================================================================================================
// Errores del servidor y rutas fuera del spec
// =================================================================================================

describe('contrato: errores del servidor', () => {
  it('500 ERROR_INTERNO ante un fallo inesperado (respuesta común por $ref, sin stack)', async () => {
    silenciarConsola();
    db.$failNext('servicio', 'findMany', new Error('boom'));

    const res = await pedir('get', '/api/servicios', esc.usuarios.adminA);

    expect(conforme('GET', '/servicios', res, 500).error.code).toBe('ERROR_INTERNO');
    expect(res.text).not.toContain('boom');
  });

  it('503 BASE_DE_DATOS_NO_DISPONIBLE si Prisma no puede conectar', async () => {
    silenciarConsola();
    db.$failNext('servicio', 'findMany', errorInicializacion('no se puede conectar'));

    const res = await pedir('get', '/api/servicios', esc.usuarios.adminA);

    expect(conforme('GET', '/servicios', res, 503).error.code).toBe('BASE_DE_DATOS_NO_DISPONIBLE');
  });
});

describe('contrato: rutas que NO están en el spec', () => {
  it('GET /api/nope -> 404 RUTA_NO_ENCONTRADA con el sobre de error `Error` (código del catálogo global)', async () => {
    const res = await pedir('get', '/api/nope');

    expect(res.status).toBe(404);
    validarContraComponente('Error', res.body);
    expect(res.body.error.code).toBe('RUTA_NO_ENCONTRADA');
    // No es una operación documentada: validarRespuesta lo dice explícitamente.
    expect(() => validarRespuesta('GET', '/nope', res)).toThrow(ErrorContrato);
    expect(() => validarRespuesta('GET', '/nope', res)).toThrow(/la ruta no existe en el spec/);
  });

  it('DELETE /api/citas/{id} (método sin implementar en una ruta documentada) -> 404 RUTA_NO_ENCONTRADA, sobre `Error`', async () => {
    const cita = citaDirecta();

    const res = await pedir('delete', `/api/citas/${cita.id}`, esc.usuarios.adminA);

    expect(res.status).toBe(404);
    validarContraComponente('Error', res.body);
    expect(res.body.error.code).toBe('RUTA_NO_ENCONTRADA');
    expect(() => validarRespuesta('DELETE', '/citas/{id}', res)).toThrow(/el método no está documentado/);
  });

  it('el catálogo global incluye RUTA_NO_ENCONTRADA aunque ninguna operación lo liste', () => {
    expect(spec.components.schemas.Error.properties.error.properties.code.enum).toContain('RUTA_NO_ENCONTRADA');
  });
});

// =================================================================================================
// El propio validador: casos negativos (demuestran que el contrato SÍ detecta deriva)
// =================================================================================================

describe('el validador de contrato detecta deriva', () => {
  const listaServicios = async () => pedir('get', '/api/servicios', esc.usuarios.adminA);
  const perfil = async () => pedir('get', '/api/auth/me', esc.usuarios.adminA);

  it('línea base: las respuestas reales sin alterar SÍ cumplen el contrato', async () => {
    expect(validarRespuesta('GET', '/servicios', await listaServicios())).toBe(true);
    expect(validarRespuesta('GET', '/auth/me', await perfil())).toBe(true);
  });

  describe('cuerpo que no cumple el schema documentado', () => {
    it('un campo con tipo incorrecto (duracionMin como texto) falla y el mensaje indica método, ruta, status y campo', async () => {
      const real = await listaServicios();
      const body = structuredClone(real.body);
      body.data[0].duracionMin = '30';

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { body }))).toThrow(ErrorContrato);
      expect(() => validarRespuesta('GET', '/servicios', simular(real, { body }))).toThrow(
        /GET \/servicios -> HTTP 200: el cuerpo NO cumple el schema documentado[\s\S]*\/data\/0\/duracionMin: must be integer/
      );
    });

    it('un campo requerido ausente (precio) falla', async () => {
      const real = await listaServicios();
      const body = structuredClone(real.body);
      delete body.data[1].precio;

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { body }))).toThrow(/\/data\/1: must have required property 'precio'/);
    });

    it('un valor fuera de un enum (nombreIcono) falla y lista los valores permitidos', async () => {
      const real = await listaServicios();
      const body = structuredClone(real.body);
      body.data[0].nombreIcono = 'Unicornio';

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { body }))).toThrow(/\/data\/0\/nombreIcono: must be equal to one of the allowed values \[permitidos: Stethoscope/);
    });

    it('un campo EXTRA en un esquema cerrado (password en Usuario, additionalProperties:false) falla', async () => {
      const real = await perfil();
      const body = structuredClone(real.body);
      body.data.password = '$2a$10$hashfiltrado';

      expect(() => validarRespuesta('GET', '/auth/me', simular(real, { body }))).toThrow(/\/data: must NOT have additional properties \[campo no permitido: password\]/);
    });

    it('`success` con un valor incorrecto en el sobre falla', async () => {
      const real = await listaServicios();
      const body = { ...real.body, success: false };

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { body }))).toThrow(/\/success/);
    });

    it('una respuesta sin cuerpo cuando el spec documenta JSON falla', async () => {
      const real = await listaServicios();

      expect(() => validarRespuesta('GET', '/servicios', { status: 200, body: {}, text: '', headers: real.headers })).toThrow(
        /el spec documenta un cuerpo JSON pero la respuesta no trae cuerpo/
      );
    });

    it('una respuesta que no es JSON (Content-Type text/html) falla', async () => {
      const real = await listaServicios();

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { headers: { 'content-type': 'text/html; charset=utf-8' } }))).toThrow(
        /documenta application\/json pero la respuesta es "text\/html; charset=utf-8"/
      );
    });
  });

  describe('status no documentado', () => {
    it('un status que el spec no lista para la operación falla y enumera los documentados', async () => {
      const real = await listaServicios();

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { status: 202 }))).toThrow(ErrorContrato);
      expect(() => validarRespuesta('GET', '/servicios', simular(real, { status: 202 }))).toThrow(
        /GET \/servicios -> HTTP 202: ese status NO está documentado[\s\S]*Status documentados: 200, 400, 401, 403, 500, 503/
      );
    });

    it('un error real de otra operación (404) no vale para una operación que no lo documenta', async () => {
      const noExiste = await pedir('get', `/api/servicios/${crypto.randomUUID()}`, esc.usuarios.adminA);
      expect(noExiste.status).toBe(404);

      // GET /servicios/{id} sí documenta el 404 ...
      expect(validarRespuesta('GET', '/servicios/{id}', noExiste)).toBe(true);
      // ... pero el listado y el health no.
      expect(() => validarRespuesta('GET', '/servicios', noExiste)).toThrow(/HTTP 404: ese status NO está documentado/);
      expect(() => validarRespuesta('GET', '/health', noExiste)).toThrow(/HTTP 404: ese status NO está documentado/);
    });
  });

  describe('error.code no documentado', () => {
    const noAutenticado = () => pedir('get', '/api/servicios');

    it('un código que existe en el catálogo pero NO en los ejemplos de esa respuesta falla', async () => {
      const real = await noAutenticado();
      const body = structuredClone(real.body);
      body.error.code = 'SERVICIO_DUPLICADO'; // es del catálogo (pasa el enum de Error), pero no es un 401 documentado

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { body }))).toThrow(
        /error\.code "SERVICIO_DUPLICADO" NO está documentado para esta respuesta\. Códigos documentados: TOKEN_INVALIDO, USUARIO_INACTIVO/
      );
    });

    it('un código inventado falla (no está en el enum del catálogo)', async () => {
      const real = await noAutenticado();
      const body = structuredClone(real.body);
      body.error.code = 'CODIGO_INVENTADO';

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { body }))).toThrow(/\/error\/code: must be equal to one of the allowed values/);
    });

    it('un error sin `error.code` falla', async () => {
      const real = await noAutenticado();
      const body = { success: false, message: real.body.message, error: {} };

      expect(() => validarRespuesta('GET', '/servicios', simular(real, { body }))).toThrow(/\/error: must have required property 'code'/);
    });
  });

  describe('respuesta binaria (image/*) y petición multipart', () => {
    const logoReal = async () => {
      const clave = await obtenerAlmacen().guardar({ contenido: PNG_VALIDO, mime: 'image/png', carpeta: 'logos' });
      await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { logoClave: clave } });
      return api().get(`/api/public/clinicas/${esc.clinicas.A.id}/logo`);
    };
    const RUTA = '/public/clinicas/{clinicaId}/logo';
    const falsa = (real, { status = real.status, body = real.body, headers = real.headers } = {}) => ({ status, body, headers, text: '' });

    it('línea base: el logo real cumple el contrato binario', async () => {
      expect(validarRespuesta('GET', RUTA, await logoReal())).toBe(true);
    });

    it('un Content-Type que el spec no documenta (image/gif, text/html, ausente) falla', async () => {
      const real = await logoReal();

      expect(() => validarRespuesta('GET', RUTA, falsa(real, { headers: { ...real.headers, 'content-type': 'image/gif' } }))).toThrow(
        /documenta image\/png, image\/jpeg, image\/webp pero la respuesta es "image\/gif"/
      );
      expect(() => validarRespuesta('GET', RUTA, falsa(real, { headers: { ...real.headers, 'content-type': 'text/html' } }))).toThrow(
        ErrorContrato
      );
      expect(() => validarRespuesta('GET', RUTA, falsa(real, { headers: { ...real.headers, 'content-type': undefined } }))).toThrow(
        /\(sin Content-Type\)/
      );
    });

    it('acepta el Content-Type con parámetros (image/png; foo=bar)', async () => {
      const real = await logoReal();

      expect(validarRespuesta('GET', RUTA, falsa(real, { headers: { ...real.headers, 'content-type': 'image/png; foo=bar' } }))).toBe(true);
    });

    it('un cuerpo vacío o que no es binario falla', async () => {
      const real = await logoReal();

      expect(() => validarRespuesta('GET', RUTA, falsa(real, { body: Buffer.alloc(0) }))).toThrow(/no trae bytes/);
      expect(() => validarRespuesta('GET', RUTA, falsa(real, { body: {} }))).toThrow(/no trae bytes/);
    });

    it('si falta una cabecera documentada (nosniff) o vale otra cosa, falla', async () => {
      const real = await logoReal();
      const sinNosniff = { ...real.headers };
      delete sinNosniff['x-content-type-options'];

      expect(() => validarRespuesta('GET', RUTA, falsa(real, { headers: sinNosniff }))).toThrow(/falta la cabecera "X-Content-Type-Options"/);
      expect(() =>
        validarRespuesta('GET', RUTA, falsa(real, { headers: { ...real.headers, 'x-content-type-options': 'sniff' } }))
      ).toThrow(/la cabecera "X-Content-Type-Options" vale "sniff" y el spec solo admite: nosniff/);
    });

    it('un status no documentado para la operación binaria sigue fallando', async () => {
      const real = await logoReal();

      expect(() => validarRespuesta('GET', RUTA, falsa(real, { status: 409 }))).toThrow(/HTTP 409: ese status NO está documentado/);
    });

    it('el 404 de la ruta binaria se valida como JSON (no como imagen)', async () => {
      const res = await api().get(`/api/public/clinicas/${esc.clinicas.A.id}/logo`);

      expect(res.status).toBe(404);
      expect(validarRespuesta('GET', RUTA, res)).toBe(true);
    });

    it('petición multipart: campo obligatorio, binario y sin campos de más', () => {
      expect(validarPeticionMultipart('POST', '/clinicas/mia/logo', { logo: PNG_VALIDO })).toBe(true);
      expect(() => validarPeticionMultipart('POST', '/clinicas/mia/logo', {})).toThrow(/falta el campo obligatorio "logo"/);
      expect(() => validarPeticionMultipart('POST', '/clinicas/mia/logo', { logo: 'texto' })).toThrow(/debe ser un archivo/);
      expect(() => validarPeticionMultipart('POST', '/clinicas/mia/logo', { logo: PNG_VALIDO, clinicaId: 'x' })).toThrow(
        /el campo "clinicaId" no está documentado/
      );
    });

    it('petición multipart: una operación sin cuerpo multipart documentado falla', () => {
      expect(() => validarPeticionMultipart('POST', '/servicios', { logo: PNG_VALIDO })).toThrow(/no documenta un cuerpo multipart/);
    });

    it('petición multipart: un campo de texto debe ser texto', () => {
      const derivado = structuredClone(spec);
      derivado.components.schemas.ClinicaLogoSubida.properties.pie = { type: 'string' };

      const { validarPeticionMultipart: validar } = crearValidador(derivado);

      expect(validar('POST', '/clinicas/mia/logo', { logo: PNG_VALIDO, pie: 'hola' })).toBe(true);
      expect(() => validar('POST', '/clinicas/mia/logo', { logo: PNG_VALIDO, pie: PNG_VALIDO })).toThrow(/debe ser texto/);
    });
  });

  describe('204 sin cuerpo', () => {
    const borrar = () => pedir('delete', `/api/servicios/${esc.servicios.vacunaAInactiva.id}`, esc.usuarios.adminA);

    it('un 204 real cumple el contrato (sin cuerpo y sin `content` en el spec)', async () => {
      expect(validarRespuesta('DELETE', '/servicios/{id}', await borrar())).toBe(true);
    });

    it('un 204 con cuerpo falla', async () => {
      const real = await borrar();

      expect(() => validarRespuesta('DELETE', '/servicios/{id}', simular(real, { body: { success: true } }))).toThrow(
        /HTTP 204: el spec no declara cuerpo para este status, pero la respuesta trae uno/
      );
    });

    it('un spec que declara `content` para un 204 falla (aunque la respuesta venga vacía)', async () => {
      const real = await borrar();
      const derivado = structuredClone(spec);
      derivado.paths['/servicios/{id}'].delete.responses['204'].content = {
        'application/json': { schema: { $ref: '#/components/schemas/RespuestaExito' } },
      };

      expect(() => crearValidador(derivado).validarRespuesta('DELETE', '/servicios/{id}', real)).toThrow(
        /HTTP 204: el spec declara "content" para un 204/
      );
    });
  });

  describe('deriva del lado del SPEC con respuestas reales intactas', () => {
    it('si el spec documenta duracionMin como texto, la respuesta real del código deja de cumplirlo', async () => {
      const real = await listaServicios();
      const derivado = structuredClone(spec);
      derivado.components.schemas.Servicio.properties.duracionMin = { type: 'string' };

      expect(() => crearValidador(derivado).validarRespuesta('GET', '/servicios', real)).toThrow(/\/data\/0\/duracionMin: must be string/);
    });

    it('si el spec quita un código del catálogo (TOKEN_INVALIDO), el 401 real deja de cumplirlo', async () => {
      const real = await pedir('get', '/api/servicios');
      const derivado = structuredClone(spec);
      const enumCodigos = derivado.components.schemas.Error.properties.error.properties.code.enum;
      enumCodigos.splice(enumCodigos.indexOf('TOKEN_INVALIDO'), 1);

      expect(() => crearValidador(derivado).validarRespuesta('GET', '/servicios', real)).toThrow(/\/error\/code: must be equal to one of the allowed values/);
    });

    it('si el spec quita un ejemplo de la respuesta 401, el código real deja de estar documentado', async () => {
      const real = await pedir('get', '/api/servicios');
      const derivado = structuredClone(spec);
      delete derivado.components.responses.Unauthorized.content['application/json'].examples.TOKEN_INVALIDO;

      expect(() => crearValidador(derivado).validarRespuesta('GET', '/servicios', real)).toThrow(/error\.code "TOKEN_INVALIDO" NO está documentado/);
    });

    it('si el spec elimina un status (409) de una operación, la respuesta real 409 deja de estar documentada', async () => {
      const real = await pedir('post', '/api/servicios', esc.usuarios.adminA, { nombre: 'consulta general', nombreIcono: 'Stethoscope' });
      expect(real.status).toBe(409);
      const derivado = structuredClone(spec);
      delete derivado.paths['/servicios'].post.responses['409'];

      expect(() => crearValidador(derivado).validarRespuesta('POST', '/servicios', real)).toThrow(/HTTP 409: ese status NO está documentado/);
    });
  });

  // Simula un cambio en el CÓDIGO (sin tocar src: el servicio se sustituye en memoria con un spy) para
  // comprobar que la respuesta real de la app deja de cumplir el contrato. Equivale a las mutaciones
  // "quitar Number() en serializeServicio" o "devolver el password" de tests/README.md.
  describe('deriva del lado del CÓDIGO (servicio alterado con un spy)', () => {
    it('precio devuelto como texto (se quita Number() al serializar el Decimal) -> falla el contrato de GET /servicios', async () => {
      const real = await listaServicios();
      const conPrecioTexto = real.body.data.map((s) => ({ ...s, precio: s.precio === null ? null : String(s.precio) }));
      jest.spyOn(servicioService, 'listar').mockResolvedValue(conPrecioTexto);

      const res = await listaServicios();

      expect(res.status).toBe(200);
      expect(() => validarRespuesta('GET', '/servicios', res)).toThrow(/\/data\/0\/precio: must be number/);
    });

    it('/auth/me que devuelve el password del usuario -> falla el contrato', async () => {
      const real = await perfil();
      jest.spyOn(authService, 'me').mockResolvedValue({ ...real.body.data, password: '$2a$10$hashfiltrado' });

      const res = await perfil();

      expect(res.status).toBe(200);
      expect(() => validarRespuesta('GET', '/auth/me', res)).toThrow(/campo no permitido: password/);
    });

    it('listado de citas sin `meta` -> falla el contrato', async () => {
      jest.spyOn(citaService, 'listar').mockResolvedValue({ citas: [], meta: undefined });

      const res = await pedir('get', '/api/citas', esc.usuarios.adminA);

      expect(res.status).toBe(200);
      expect(() => validarRespuesta('GET', '/citas', res)).toThrow(/must have required property 'meta'/);
    });

    it('un código de error nuevo que nadie documentó -> falla el contrato (y también lo detectaría el catálogo)', async () => {
      jest.spyOn(servicioService, 'crear').mockRejectedValue(new AppError(409, 'SERVICIO_REPETIDO', 'Nombre repetido'));

      const res = await pedir('post', '/api/servicios', esc.usuarios.adminA, { nombre: 'Rayos X', nombreIcono: 'Scan' });

      expect(res.status).toBe(409);
      expect(() => validarRespuesta('POST', '/servicios', res)).toThrow(/\/error\/code: must be equal to one of the allowed values/);
    });

    it('un código documentado pero con OTRO status (SERVICIO_DUPLICADO como 404) -> falla el contrato', async () => {
      jest.spyOn(servicioService, 'crear').mockRejectedValue(new AppError(404, 'SERVICIO_DUPLICADO', 'Nombre repetido'));

      const res = await pedir('post', '/api/servicios', esc.usuarios.adminA, { nombre: 'Rayos X', nombreIcono: 'Scan' });

      expect(res.status).toBe(404);
      expect(() => validarRespuesta('POST', '/servicios', res)).toThrow(/HTTP 404: ese status NO está documentado/);
    });

    it('un código de otra operación (SERVICIO_DUPLICADO como 409 en el login, que no documenta 409) -> falla el contrato', async () => {
      const res = await pedir('post', '/api/auth/login', undefined, { email: EMAILS.adminA, password: PASSWORD });
      expect(res.status).toBe(200);

      jest.spyOn(authService, 'login').mockRejectedValue(new AppError(409, 'SERVICIO_DUPLICADO', 'x'));
      const derivada = await pedir('post', '/api/auth/login', undefined, { email: EMAILS.adminA, password: PASSWORD });

      expect(derivada.status).toBe(409);
      expect(() => validarRespuesta('POST', '/auth/login', derivada)).toThrow(/HTTP 409: ese status NO está documentado/);
    });

    describe('solicitudes y pacientes', () => {
      it('GET /pacientes que devuelve el correo completo o el teléfono (campo extra) -> falla el contrato', async () => {
        citaDirecta();
        const real = await pedir('get', '/api/pacientes', esc.usuarios.adminA);
        expect(validarRespuesta('GET', '/pacientes', real)).toBe(true);
        jest.spyOn(require('../../src/modules/pacientes/paciente.service'), 'listar').mockResolvedValue(
          real.body.data.map((p) => ({ ...p, email: EMAILS.cliente1, telefono: '+51 999 111 222' }))
        );

        const res = await pedir('get', '/api/pacientes', esc.usuarios.adminA);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/pacientes', res)).toThrow(/campo no permitido: (email|telefono)/);
      });

      it('GET /pacientes/buscar que devuelve el email del cliente -> falla el contrato', async () => {
        const real = await pedir('get', `/api/pacientes/buscar?email=${EMAILS.cliente1}`, esc.usuarios.adminA);
        expect(validarRespuesta('GET', '/pacientes/buscar', real)).toBe(true);
        jest.spyOn(require('../../src/modules/pacientes/paciente.service'), 'buscarPorEmail').mockResolvedValue({ ...real.body.data, email: EMAILS.cliente1 });

        const res = await pedir('get', `/api/pacientes/buscar?email=${EMAILS.cliente1}`, esc.usuarios.adminA);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/pacientes/buscar', res)).toThrow(/campo no permitido: email/);
      });

      it('la bandeja sin el bloque cliente, o con el correo completo en él -> falla el contrato', async () => {
        citaDirecta();
        const real = await pedir('get', '/api/citas/solicitudes', esc.usuarios.adminA);
        expect(validarRespuesta('GET', '/citas/solicitudes', real)).toBe(true);
        const [item] = real.body.data;
        const { cliente, ...sinCliente } = item;
        const servicio = jest.spyOn(citaService, 'listarSolicitudes');

        servicio.mockResolvedValueOnce({ solicitudes: [sinCliente], meta: real.body.meta });
        const sin = await pedir('get', '/api/citas/solicitudes', esc.usuarios.adminA);
        expect(() => validarRespuesta('GET', '/citas/solicitudes', sin)).toThrow(/must have required property 'cliente'/);

        servicio.mockResolvedValueOnce({ solicitudes: [{ ...item, cliente: { ...cliente, email: EMAILS.cliente1 } }], meta: real.body.meta });
        const completo = await pedir('get', '/api/citas/solicitudes', esc.usuarios.adminA);
        expect(() => validarRespuesta('GET', '/citas/solicitudes', completo)).toThrow(/campo no permitido: email/);
      });

      it('SOLICITUD_DUPLICADA como 422 (el spec lo documenta como 409) o SOLICITUD_VENCIDA como 409 -> falla el contrato', async () => {
        jest.spyOn(citaService, 'crear').mockRejectedValueOnce(new AppError(422, 'SOLICITUD_DUPLICADA', 'x'));
        const duplicada = await pedir('post', '/api/citas', esc.usuarios.cliente1, cuerpoCita());
        expect(duplicada.status).toBe(422);
        expect(() => validarRespuesta('POST', '/citas', duplicada)).toThrow(/error.code "SOLICITUD_DUPLICADA" NO está documentado/);

        jest.spyOn(citaService, 'cambiarEstado').mockRejectedValueOnce(new AppError(409, 'SOLICITUD_VENCIDA', 'x'));
        const vencida = await pedir('patch', `/api/citas/${crypto.randomUUID()}/estado`, esc.usuarios.adminA, { estado: 'CONFIRMADA' });
        expect(vencida.status).toBe(409);
        expect(() => validarRespuesta('PATCH', '/citas/{id}/estado', vencida)).toThrow(/SOLICITUD_VENCIDA/);
      });

      it('una Cita sin el campo nuevo origen -> falla el contrato (los 4 campos nuevos son obligatorios)', async () => {
        const cita = citaDirecta();
        const real = await pedir('get', `/api/citas/${cita.id}`, esc.usuarios.adminA);
        const { origen, ...sinOrigen } = real.body.data;
        jest.spyOn(citaService, 'obtener').mockResolvedValueOnce(sinOrigen);

        const res = await pedir('get', `/api/citas/${cita.id}`, esc.usuarios.adminA);

        expect(() => validarRespuesta('GET', '/citas/{id}', res)).toThrow(/must have required property 'origen'/);
      });
    });

    // --- FASE 2: mascotas y clínicas. Sus schemas de respuesta llevan additionalProperties:false, así que
    // un campo nuevo (o el `password`) que el código devuelva sin documentar ya lo detecta Ajv por sí solo.

    describe('mascotas y clínicas (schemas cerrados)', () => {
      const LIMA = 'lat=-12.1219&lng=-77.0297';

      it('línea base: las respuestas reales de las entidades nuevas SÍ cumplen el contrato', async () => {
        const mascotas = await pedir('get', '/api/mascotas', esc.usuarios.cliente1);
        const mia = await pedir('get', '/api/clinicas/mia', esc.usuarios.adminA);
        const slug = await pedir('get', `/api/public/clinicas/${esc.clinicas.A.slug}`);
        const veterinarios = await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/veterinarios`);
        const cercanas = await pedir('get', `/api/public/clinicas/cercanas?${LIMA}`);

        expect(validarRespuesta('GET', '/mascotas', mascotas)).toBe(true);
        expect(validarRespuesta('GET', '/clinicas/mia', mia)).toBe(true);
        expect(validarRespuesta('GET', '/public/clinicas/{slug}', slug)).toBe(true);
        expect(validarRespuesta('GET', '/public/clinicas/{clinicaId}/veterinarios', veterinarios)).toBe(true);
        expect(validarRespuesta('GET', '/public/clinicas/cercanas', cercanas)).toBe(true);
      });

      it('GET /mascotas que devuelve un campo extra (el correo del dueño) -> falla el contrato', async () => {
        const real = await pedir('get', '/api/mascotas', esc.usuarios.cliente1);
        jest.spyOn(mascotaService, 'listar').mockResolvedValue(real.body.data.map((m) => ({ ...m, duenoEmail: EMAILS.cliente1 })));

        const res = await pedir('get', '/api/mascotas', esc.usuarios.cliente1);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/mascotas', res)).toThrow(/\/data\/0: must NOT have additional properties \[campo no permitido: duenoEmail\]/);
      });

      it('GET /mascotas/{id} con `fechaNacimiento` como ISO completo (no `YYYY-MM-DD`) -> falla el contrato', async () => {
        const real = await pedir('get', `/api/mascotas/${esc.mascotas.firulais.id}`, esc.usuarios.cliente1);
        jest.spyOn(mascotaService, 'obtener').mockResolvedValue({ ...real.body.data, fechaNacimiento: '2021-03-15T00:00:00.000Z' });

        const res = await pedir('get', `/api/mascotas/${esc.mascotas.firulais.id}`, esc.usuarios.cliente1);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/mascotas/{id}', res)).toThrow(/\/data\/fechaNacimiento: must match pattern/);
      });

      it('POST /mascotas sin `usuarioId` en la respuesta -> falla el contrato (campo requerido)', async () => {
        const real = await pedir('post', '/api/mascotas', esc.usuarios.cliente1, { nombre: 'Luna', especie: 'Gato' });
        const { usuarioId, ...sinDueno } = real.body.data;
        jest.spyOn(mascotaService, 'crear').mockResolvedValue(sinDueno);

        const res = await pedir('post', '/api/mascotas', esc.usuarios.cliente1, { nombre: 'Luna 2', especie: 'Gato' });

        expect(res.status).toBe(201);
        expect(() => validarRespuesta('POST', '/mascotas', res)).toThrow(/\/data: must have required property 'usuarioId'/);
      });

      it('código nuevo sin documentar en DELETE /mascotas/{id} (MASCOTA_CON_CITAS como 404) -> falla el contrato', async () => {
        jest.spyOn(mascotaService, 'eliminar').mockRejectedValue(new AppError(404, 'MASCOTA_CON_CITAS', 'x'));

        const res = await pedir('delete', `/api/mascotas/${esc.mascotas.firulais.id}`, esc.usuarios.cliente1);

        expect(res.status).toBe(404);
        expect(() => validarRespuesta('DELETE', '/mascotas/{id}', res)).toThrow(/error\.code "MASCOTA_CON_CITAS" NO está documentado para esta respuesta/);
      });

      it('POST /clinicas cuyo `admin` devuelve el hash de la contraseña -> falla el contrato (ClinicaCreada y Usuario cerrados)', async () => {
        const real = await pedir('post', '/api/clinicas', esc.usuarios.superAdmin, {
          nombre: 'Clínica Misti', direccion: 'Av. Ejército 710, Arequipa', latitud: -16.4, longitud: -71.5,
          adminNombre: 'Lucero', adminEmail: 'lucero@vetsaas.test', adminPassword: 'Demo1234',
        });
        expect(real.status).toBe(201);
        jest.spyOn(clinicaService, 'crear').mockResolvedValue({ ...real.body.data, admin: { ...real.body.data.admin, password: '$2a$10$hashfiltrado' } });

        const res = await pedir('post', '/api/clinicas', esc.usuarios.superAdmin, {
          nombre: 'Clínica Misti 2', direccion: 'Av. Ejército 710, Arequipa', latitud: -16.4, longitud: -71.5,
          adminNombre: 'Lucero', adminEmail: 'lucero2@vetsaas.test', adminPassword: 'Demo1234',
        });

        expect(res.status).toBe(201);
        expect(() => validarRespuesta('POST', '/clinicas', res)).toThrow(/\/data\/admin: must NOT have additional properties \[campo no permitido: password\]/);
      });

      it('GET /public/clinicas/{slug} que filtra `estado` y las coordenadas (campos solo privados) -> falla el contrato', async () => {
        const real = await pedir('get', `/api/public/clinicas/${esc.clinicas.A.slug}`);
        jest.spyOn(clinicaService, 'obtenerPorSlug').mockResolvedValue({ ...real.body.data, estado: 'ACTIVA', latitud: -12.1219 });

        const res = await pedir('get', `/api/public/clinicas/${esc.clinicas.A.slug}`);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/public/clinicas/{slug}', res)).toThrow(/must NOT have additional properties \[campo no permitido: (estado|latitud)\]/);
      });

      it('GET /public/clinicas/{clinicaId}/veterinarios que añade el correo -> falla el contrato', async () => {
        const real = await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/veterinarios`);
        jest.spyOn(clinicaService, 'listarVeterinarios').mockResolvedValue(real.body.data.map((v) => ({ ...v, email: EMAILS.vetA1 })));

        const res = await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/veterinarios`);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/public/clinicas/{clinicaId}/veterinarios', res)).toThrow(/\/data\/0: must NOT have additional properties \[campo no permitido: email\]/);
      });

      it('GET /clinicas/mia con `latitud` como texto (se olvidó Number() al serializar el Decimal) -> falla el contrato', async () => {
        const real = await pedir('get', '/api/clinicas/mia', esc.usuarios.adminA);
        jest.spyOn(clinicaService, 'obtenerMia').mockResolvedValue({ ...real.body.data, latitud: '-12.1219' });

        const res = await pedir('get', '/api/clinicas/mia', esc.usuarios.adminA);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/clinicas/mia', res)).toThrow(/\/data\/latitud: must be number/);
      });

      it('GET /public/clinicas/cercanas con `distanciaKm` como texto o sin `meta.limite` -> falla el contrato', async () => {
        const real = await pedir('get', `/api/public/clinicas/cercanas?${LIMA}`);
        const { data, meta } = real.body;

        jest.spyOn(clinicaService, 'buscarCercanas').mockResolvedValueOnce({ data: data.map((c) => ({ ...c, distanciaKm: '0.00' })), meta });
        const texto = await pedir('get', `/api/public/clinicas/cercanas?${LIMA}`);
        expect(() => validarRespuesta('GET', '/public/clinicas/cercanas', texto)).toThrow(/\/data\/0\/distanciaKm: must be number/);

        const { limite, ...sinLimite } = meta;
        jest.spyOn(clinicaService, 'buscarCercanas').mockResolvedValueOnce({ data, meta: sinLimite });
        const incompleta = await pedir('get', `/api/public/clinicas/cercanas?${LIMA}`);
        expect(() => validarRespuesta('GET', '/public/clinicas/cercanas', incompleta)).toThrow(/\/meta: must have required property 'limite'/);
      });

      it('GET /clinicas sin `meta.total` -> falla el contrato', async () => {
        jest.spyOn(clinicaService, 'listar').mockResolvedValue({ data: [], meta: {} });

        const res = await pedir('get', '/api/clinicas', esc.usuarios.superAdmin);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/clinicas', res)).toThrow(/\/meta: must have required property 'total'/);
      });

      it('SLUG_DUPLICADO devuelto con status 422 en POST /clinicas -> falla el contrato (el spec lo documenta como 409)', async () => {
        jest.spyOn(clinicaService, 'crear').mockRejectedValue(new AppError(422, 'SLUG_DUPLICADO', 'x'));

        const res = await pedir('post', '/api/clinicas', esc.usuarios.superAdmin, {
          nombre: 'Clínica Misti', direccion: 'Av. Ejército 710, Arequipa', latitud: -16.4, longitud: -71.5,
          adminNombre: 'Lucero', adminEmail: 'lucero@vetsaas.test', adminPassword: 'Demo1234',
        });

        expect(res.status).toBe(422);
        expect(() => validarRespuesta('POST', '/clinicas', res)).toThrow(/error\.code "SLUG_DUPLICADO" NO está documentado para esta respuesta\. Códigos documentados: SLUG_RESERVADO/);
      });

      it('el guardián `sinCamposSinDocumentar` detecta un campo extra y los schemas de las entidades nuevas están cerrados', async () => {
        const real = await pedir('get', '/api/mascotas', esc.usuarios.cliente1);
        const mascota = { ...real.body.data[0], duenoEmail: EMAILS.cliente1 };
        expect(() => sinCamposSinDocumentar('Mascota', mascota)).toThrow(); // el guardián lo ve aunque Ajv no lo viera
        expect(spec.components.schemas.Mascota.additionalProperties).toBe(false);
        for (const nombre of ['Mascota', 'Clinica', 'ClinicaPublica', 'ClinicaCercana', 'ClinicaCreada', 'VeterinarioPublico']) {
          expect(spec.components.schemas[nombre].additionalProperties).toBe(false);
        }
      });
    });

    // --- Veterinarios, historia clínica y cambio de contraseña. Sus schemas (Veterinario, HistoriaClinica,
    // EntradaHistorial, Usuario) son CERRADOS (additionalProperties:false): un campo extra, un `password` o un campo
    // requerido que falte lo detecta Ajv por sí solo; `sinCamposSinDocumentar` es el seguro adicional.

    describe('veterinarios, historia clínica y cambio de contraseña (schemas cerrados)', () => {
      const MS_HORA = 60 * 60 * 1000;
      const cuerpoHistoria = { diagnostico: 'Gastroenteritis leve', receta: 'Dieta blanda' };
      /** Lanza la petición y comprueba que su respuesta real incumple el contrato (el error de Ajv/contrato encaja con `patron`). */
      const derivaEn = async (metodo, rutaSpec, lanzar, patron) => {
        const res = await lanzar();
        expect(() => validarRespuesta(metodo, rutaSpec, res)).toThrow(patron);
      };
      const pedirVeterinarios = () => pedir('get', '/api/veterinarios', esc.usuarios.adminA);
      const pedirVeterinario = () => pedir('get', `/api/veterinarios/${esc.usuarios.vetA1.id}`, esc.usuarios.adminA);

      /** Cita COMPLETADA de Firulais (vetA1) con su historia, lista para leerla y para el historial. */
      function citaConHistoria() {
        const cita = citaDirecta({ estado: 'COMPLETADA' });
        crearHistoria(db, cita.id, { diagnostico: 'Diagnóstico de prueba', receta: 'Receta de prueba' });
        return cita;
      }
      const pedirHistoria = (cita) => pedir('get', `/api/citas/${cita.id}/historia`, esc.usuarios.vetA1);
      const pedirHistorial = () => pedir('get', `/api/mascotas/${esc.mascotas.firulais.id}/historial`, esc.usuarios.cliente1);

      it('línea base: las respuestas reales de las operaciones nuevas SÍ cumplen el contrato', async () => {
        const cita = citaConHistoria();
        const reales = [
          ['GET', '/veterinarios', await pedirVeterinarios()],
          ['GET', '/veterinarios/{id}', await pedirVeterinario()],
          ['GET', '/citas/{id}/historia', await pedirHistoria(cita)],
          ['GET', '/mascotas/{id}/historial', await pedirHistorial()],
          ['PATCH', '/auth/password', await pedir('patch', '/api/auth/password', esc.usuarios.cliente1, { passwordActual: PASSWORD, passwordNueva: 'NuevaClave2030' })],
        ];

        for (const [metodo, ruta, res] of reales) {
          expect(res.status).toBe(200);
          expect(validarRespuesta(metodo, ruta, res)).toBe(true);
        }
      });

      it('GET /veterinarios que devuelve el `password` (hash) de un veterinario -> falla el contrato (Veterinario cerrado)', async () => {
        const real = await pedirVeterinarios();
        jest.spyOn(veterinarioService, 'listar').mockResolvedValue(real.body.data.map((v) => ({ ...v, password: '$2a$10$hashfiltrado' })));

        const res = await pedirVeterinarios();

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/veterinarios', res)).toThrow(/\/data\/0: must NOT have additional properties \[campo no permitido: password\]/);
      });

      it('POST /veterinarios que devuelve el `password` en la respuesta 201 -> falla el contrato', async () => {
        const body = { nombre: 'Dra. Rosa Quispe', email: 'rosa@vet.test', password: 'ClaveInicial2030' };
        const real = await pedir('post', '/api/veterinarios', esc.usuarios.adminA, body);
        expect(real.status).toBe(201);
        jest.spyOn(veterinarioService, 'crear').mockResolvedValue({ ...real.body.data, password: body.password });

        const res = await pedir('post', '/api/veterinarios', esc.usuarios.adminA, { ...body, email: 'rosa2@vet.test' });

        expect(res.status).toBe(201);
        expect(() => validarRespuesta('POST', '/veterinarios', res)).toThrow(/\/data: must NOT have additional properties \[campo no permitido: password\]/);
      });

      it('GET /veterinarios/{id} con campos de más (`clinica`), sin `telefono` o con otro `rol` -> falla el contrato', async () => {
        const real = await pedirVeterinario();
        const { data } = real.body;

        jest.spyOn(veterinarioService, 'obtener').mockResolvedValueOnce({ ...data, clinica: { id: esc.clinicas.A.id } });
        await derivaEn('GET', '/veterinarios/{id}', () => pedirVeterinario(), /campo no permitido: clinica/);

        const { telefono, ...sinTelefono } = data;
        jest.spyOn(veterinarioService, 'obtener').mockResolvedValueOnce(sinTelefono);
        await derivaEn('GET', '/veterinarios/{id}', () => pedirVeterinario(), /\/data: must have required property 'telefono'/);

        jest.spyOn(veterinarioService, 'obtener').mockResolvedValueOnce({ ...data, rol: 'ADMIN_CLINICA' });
        await derivaEn('GET', '/veterinarios/{id}', () => pedirVeterinario(), /\/data\/rol: must be equal to one of the allowed values \[permitidos: VETERINARIO\]/);
      });

      it('PUT /veterinarios/{id} con `activo` como texto y `updatedAt` que no es una fecha -> falla el contrato', async () => {
        const real = await pedirVeterinario();
        const cuerpo = { nombre: 'Vet A1', email: EMAILS.vetA1 };
        const reemplazar = () => pedir('put', `/api/veterinarios/${esc.usuarios.vetA1.id}`, esc.usuarios.adminA, cuerpo);

        jest.spyOn(veterinarioService, 'actualizar').mockResolvedValueOnce({ ...real.body.data, activo: 'true' });
        await derivaEn('PUT', '/veterinarios/{id}', () => reemplazar(), /\/data\/activo: must be boolean/);

        jest.spyOn(veterinarioService, 'actualizar').mockResolvedValueOnce({ ...real.body.data, updatedAt: 'ayer' });
        await derivaEn('PUT', '/veterinarios/{id}', () => reemplazar(), /\/data\/updatedAt: must match format "date-time"/);
      });

      it('GET /veterinarios sin `meta` en el sobre -> falla el contrato (el validador exige `meta.total`)', async () => {
        const real = await pedirVeterinarios();
        const { meta, ...sinMeta } = real.body;

        expect(() => validarRespuesta('GET', '/veterinarios', simular(real, { body: sinMeta }))).toThrow(/must have required property 'meta'/);
        expect(() => validarRespuesta('GET', '/veterinarios', simular(real, { body: { ...real.body, meta: {} } }))).toThrow(/\/meta: must have required property 'total'/);
      });

      it('VETERINARIO_CON_CITAS_PENDIENTES con status 422 (el spec lo documenta como 409) o en otra operación -> falla el contrato', async () => {
        jest.spyOn(veterinarioService, 'cambiarEstado').mockRejectedValue(new AppError(422, 'VETERINARIO_CON_CITAS_PENDIENTES', 'x', { citasPendientes: 1 }));
        const cambiar = () => pedir('patch', `/api/veterinarios/${esc.usuarios.vetA1.id}/estado`, esc.usuarios.adminA, { activo: false });

        const res = await cambiar();

        expect(res.status).toBe(422);
        expect(() => validarRespuesta('PATCH', '/veterinarios/{id}/estado', res)).toThrow(/HTTP 422: ese status NO está documentado/);

        jest.spyOn(veterinarioService, 'obtener').mockRejectedValue(new AppError(409, 'VETERINARIO_CON_CITAS_PENDIENTES', 'x', { citasPendientes: 1 }));
        const enOtra = await pedirVeterinario();
        expect(enOtra.status).toBe(409);
        expect(() => validarRespuesta('GET', '/veterinarios/{id}', enOtra)).toThrow(/HTTP 409: ese status NO está documentado/);
      });

      it('un código nuevo sin documentar en POST /veterinarios (VETERINARIO_DUPLICADO como 409) -> falla el contrato', async () => {
        jest.spyOn(veterinarioService, 'crear').mockRejectedValue(new AppError(409, 'VETERINARIO_DUPLICADO', 'x'));

        const res = await pedir('post', '/api/veterinarios', esc.usuarios.adminA, { nombre: 'Dra. Rosa Quispe', email: 'rosa@vet.test', password: 'ClaveInicial2030' });

        expect(res.status).toBe(409);
        expect(() => validarRespuesta('POST', '/veterinarios', res)).toThrow(/\/error\/code: must be equal to one of the allowed values/);
      });

      it('PATCH /auth/password que devuelve el `password` del usuario o sin `clinica` -> falla el contrato (Usuario cerrado)', async () => {
        const cambiar = () => pedir('patch', '/api/auth/password', esc.usuarios.adminA, { passwordActual: PASSWORD, passwordNueva: 'NuevaClave2030' });
        const perfilReal = (await perfil()).body.data;

        jest.spyOn(authService, 'cambiarPassword').mockResolvedValueOnce({ ...perfilReal, password: '$2a$10$hashfiltrado' });
        await derivaEn('PATCH', '/auth/password', () => cambiar(), /campo no permitido: password/);

        const { clinica, ...sinClinica } = perfilReal;
        jest.spyOn(authService, 'cambiarPassword').mockResolvedValueOnce(sinClinica);
        await derivaEn('PATCH', '/auth/password', () => cambiar(), /\/data: must have required property 'clinica'/);
      });

      it('PATCH /auth/password: una contraseña incorrecta devuelta como 401 (el spec la documenta como 400) -> falla; el 400 real cumple el contrato', async () => {
        const cambiar = (passwordActual) => pedir('patch', '/api/auth/password', esc.usuarios.adminA, { passwordActual, passwordNueva: 'NuevaClave2030' });

        const real = await cambiar('Incorrecta99');
        expect(real.status).toBe(400);
        expect(validarRespuesta('PATCH', '/auth/password', real)).toBe(true);
        // El mismo cuerpo con otro código de error no documentado para el 400 falla.
        const otroCodigo = { ...real.body, error: { ...real.body.error, code: 'CREDENCIALES_INVALIDAS' } };
        expect(() => validarRespuesta('PATCH', '/auth/password', simular(real, { body: otroCodigo }))).toThrow(/error\.code "CREDENCIALES_INVALIDAS" NO está documentado para esta respuesta/);
        expect(() => validarRespuesta('PATCH', '/auth/password', simular(real, { status: 401 }))).toThrow(/error\.code "VALIDATION_ERROR" NO está documentado/);
      });

      it('GET /citas/{id}/historia sin `editableHasta` -> falla el contrato (campo requerido)', async () => {
        const cita = citaConHistoria();
        const { data } = (await pedirHistoria(cita)).body;
        const { editableHasta, ...sinPlazo } = data;
        jest.spyOn(historiaService, 'obtener').mockResolvedValue(sinPlazo);

        const res = await pedirHistoria(cita);

        expect(res.status).toBe(200);
        expect(() => validarRespuesta('GET', '/citas/{id}/historia', res)).toThrow(/\/data: must have required property 'editableHasta'/);
      });

      it('GET /citas/{id}/historia con un campo de más (`clinicaId`), `receta` indefinida o `createdAt` que no es fecha -> falla el contrato', async () => {
        const cita = citaConHistoria();
        const { data } = (await pedirHistoria(cita)).body;

        jest.spyOn(historiaService, 'obtener').mockResolvedValueOnce({ ...data, clinicaId: esc.clinicas.A.id });
        await derivaEn('GET', '/citas/{id}/historia', () => pedirHistoria(cita), /campo no permitido: clinicaId/);

        const { receta, ...sinReceta } = data;
        jest.spyOn(historiaService, 'obtener').mockResolvedValueOnce(sinReceta);
        await derivaEn('GET', '/citas/{id}/historia', () => pedirHistoria(cita), /\/data: must have required property 'receta'/);

        jest.spyOn(historiaService, 'obtener').mockResolvedValueOnce({ ...data, createdAt: '14/01/2030' });
        await derivaEn('GET', '/citas/{id}/historia', () => pedirHistoria(cita), /\/data\/createdAt: must match format "date-time"/);
      });

      it('el guardián `sinCamposSinDocumentar` ve los campos de más de una historia', async () => {
        const cita = citaConHistoria();
        const { data } = (await pedirHistoria(cita)).body;

        expect(() => sinCamposSinDocumentar('HistoriaClinica', data)).not.toThrow();
        expect(() => sinCamposSinDocumentar('HistoriaClinica', { ...data, clinicaId: esc.clinicas.A.id })).toThrow();
      });

      it('POST /citas/{id}/historia: HISTORIA_NO_EDITABLE (que solo existe en el PUT) o HISTORIA_YA_EXISTE como 422 -> falla el contrato', async () => {
        const cita = citaDirecta({ estado: 'EN_CURSO' });
        const registrar = () => pedir('post', `/api/citas/${cita.id}/historia`, esc.usuarios.vetA1, cuerpoHistoria);

        jest.spyOn(historiaService, 'crear').mockRejectedValueOnce(new AppError(422, 'HISTORIA_NO_EDITABLE', 'x'));
        const noEditable = await registrar();
        expect(noEditable.status).toBe(422);
        expect(() => validarRespuesta('POST', '/citas/{id}/historia', noEditable)).toThrow(/error\.code "HISTORIA_NO_EDITABLE" NO está documentado para esta respuesta/);

        jest.spyOn(historiaService, 'crear').mockRejectedValueOnce(new AppError(422, 'HISTORIA_YA_EXISTE', 'x'));
        const yaExiste = await registrar();
        expect(() => validarRespuesta('POST', '/citas/{id}/historia', yaExiste)).toThrow(/error\.code "HISTORIA_YA_EXISTE" NO está documentado para esta respuesta/);
      });

      it('PUT /citas/{id}/historia: HISTORIA_NO_EDITABLE como 409 (el spec lo documenta como 422) -> falla el contrato', async () => {
        jest.spyOn(historiaService, 'actualizar').mockRejectedValue(new AppError(409, 'HISTORIA_NO_EDITABLE', 'x'));

        const res = await pedir('put', `/api/citas/${crypto.randomUUID()}/historia`, esc.usuarios.vetA1, cuerpoHistoria);

        expect(res.status).toBe(409);
        expect(() => validarRespuesta('PUT', '/citas/{id}/historia', res)).toThrow(/HTTP 409: ese status NO está documentado/);
      });

      it('GET /mascotas/{id}/historial con una entrada sin `cita.veterinario`, con `precio` de más en el servicio o sin `editableHasta` -> falla el contrato', async () => {
        citaConHistoria();
        const real = await pedirHistorial();
        const [entrada] = real.body.data;

        const sinVeterinario = structuredClone(entrada);
        delete sinVeterinario.cita.veterinario;
        jest.spyOn(historiaService, 'historialMascota').mockResolvedValueOnce([sinVeterinario]);
        await derivaEn('GET', '/mascotas/{id}/historial', () => pedirHistorial(), /\/data\/0\/cita: must have required property 'veterinario'/);

        const conPrecio = structuredClone(entrada);
        conPrecio.cita.servicio.precio = 60;
        jest.spyOn(historiaService, 'historialMascota').mockResolvedValueOnce([conPrecio]);
        await derivaEn('GET', '/mascotas/{id}/historial', () => pedirHistorial(), /\/data\/0\/cita\/servicio: must NOT have additional properties \[campo no permitido: precio\]/);

        const { editableHasta, ...sinPlazo } = entrada;
        jest.spyOn(historiaService, 'historialMascota').mockResolvedValueOnce([sinPlazo]);
        await derivaEn('GET', '/mascotas/{id}/historial', () => pedirHistorial(), /\/data\/0: must have required property 'editableHasta'/);
      });

      it('GET /mascotas/{id}/historial con un estado de cita fuera del enum, sin `meta` o sin `meta.total` -> falla el contrato', async () => {
        citaConHistoria();
        const real = await pedirHistorial();
        const [entrada] = real.body.data;

        const estadoInvalido = { ...entrada, cita: { ...entrada.cita, estado: 'FINALIZADA' } };
        expect(() => validarRespuesta('GET', '/mascotas/{id}/historial', simular(real, { body: { ...real.body, data: [estadoInvalido] } }))).toThrow(/\/data\/0\/cita\/estado: must be equal to one of the allowed values/);

        const { meta, ...sinMeta } = real.body;
        expect(() => validarRespuesta('GET', '/mascotas/{id}/historial', simular(real, { body: sinMeta }))).toThrow(/must have required property 'meta'/);
        expect(() => validarRespuesta('GET', '/mascotas/{id}/historial', simular(real, { body: { ...real.body, meta: {} } }))).toThrow(/\/meta: must have required property 'total'/);
      });

      it('el guardián `sinCamposSinDocumentar` cubre Veterinario, HistoriaClinica y EntradaHistorial, y sus schemas están cerrados', async () => {
        const vet = (await pedirVeterinario()).body.data;
        expect(() => sinCamposSinDocumentar('Veterinario', vet)).not.toThrow();
        expect(() => sinCamposSinDocumentar('Veterinario', { ...vet, password: '$2a$10$hashfiltrado' })).toThrow();

        citaConHistoria();
        const entrada = (await pedirHistorial()).body.data[0];
        expect(() => sinCamposSinDocumentar('EntradaHistorial', entrada)).not.toThrow();
        expect(() => sinCamposSinDocumentar('EntradaHistorial', { ...entrada, clinicaId: esc.clinicas.A.id })).toThrow();

        for (const nombre of ['Veterinario', 'VeterinarioCrear', 'VeterinarioActualizar', 'VeterinarioEstado', 'CambiarPassword', 'HistoriaClinica', 'HistoriaClinicaGuardar', 'EntradaHistorial']) {
          expect([nombre, spec.components.schemas[nombre].additionalProperties]).toEqual([nombre, false]);
        }
        // El `password` no es un campo del Veterinario documentado ni de la respuesta de cambio de contraseña (Usuario).
        expect(Object.keys(spec.components.schemas.Veterinario.properties)).not.toContain('password');
        expect(Object.keys(spec.components.schemas.Usuario.properties)).not.toContain('password');
        // Y la historia solo se expone con los 8 campos del serializador; la cita del historial con 6.
        expect(Object.keys(spec.components.schemas.HistoriaClinica.properties).sort()).toEqual(['citaId', 'createdAt', 'diagnostico', 'editableHasta', 'id', 'observaciones', 'receta', 'updatedAt']);
        expect(Object.keys(spec.components.schemas.EntradaHistorial.properties.cita.properties).sort()).toEqual(['clinica', 'estado', 'fechaHora', 'id', 'servicio', 'veterinario']);
      });

      it('deriva del lado del SPEC: si el spec quita `editableHasta` o añade un requerido, la respuesta real deja de cumplirlo', async () => {
        const cita = citaConHistoria();
        const real = await pedirHistoria(cita);
        const derivado = structuredClone(spec);
        delete derivado.components.schemas.HistoriaClinica.properties.editableHasta;
        expect(() => crearValidador(derivado).validarRespuesta('GET', '/citas/{id}/historia', real)).toThrow(/campo no permitido: editableHasta/);

        const conRequerido = structuredClone(spec);
        conRequerido.components.schemas.Veterinario.required.push('especialidad');
        conRequerido.components.schemas.Veterinario.properties.especialidad = { type: 'string' };
        const listado = await pedirVeterinarios();
        expect(() => crearValidador(conRequerido).validarRespuesta('GET', '/veterinarios', listado)).toThrow(/must have required property 'especialidad'/);
      });

      it('el reloj movido +72 h cambia el plazo documentado: `editableHasta` sigue siendo createdAt + 72 h al leer la historia más tarde', async () => {
        const cita = citaConHistoria();
        moverReloj(new Date(AHORA.getTime() + 100 * MS_HORA)); // los tokens se firman DESPUÉS de mover el reloj

        const { data } = conforme('GET', '/citas/{id}/historia', await pedirHistoria(cita), 200);

        expect(data.editableHasta).toBe(new Date(AHORA.getTime() + 72 * MS_HORA).toISOString());
        expect(new Date(data.editableHasta).getTime()).toBeLessThan(Date.now());
      });
    });
  });

  describe('ruta, método y componentes', () => {
    it('una ruta inexistente en el spec falla y lista las rutas documentadas', () => {
      expect(() => validarRespuesta('GET', '/no-existe', { status: 200, body: {}, text: '' })).toThrow(
        /GET \/no-existe: la ruta no existe en el spec\. Rutas documentadas: \/health/
      );
    });

    it('un método no documentado de una ruta existente falla y lista los documentados', () => {
      expect(() => validarRespuesta('PATCH', '/servicios', { status: 200, body: {}, text: '' })).toThrow(
        /PATCH \/servicios: el método no está documentado\. Métodos documentados en esa ruta: GET, POST/
      );
    });

    it('el método se acepta en minúsculas', async () => {
      expect(validarRespuesta('get', '/servicios', await listaServicios())).toBe(true);
    });

    it('validarContraComponente: un componente inexistente falla y lista los disponibles', () => {
      expect(() => validarContraComponente('NoExiste', {})).toThrow(/El componente "NoExiste" no existe en components\.schemas\. Disponibles: .*Servicio/);
    });

    it('validarContraComponente: ErrorValidacion exige `details` y el código VALIDATION_ERROR', () => {
      const valido = { success: false, message: 'm', error: { code: 'VALIDATION_ERROR', details: [{ campo: 'a', mensaje: 'b' }] } };
      expect(validarContraComponente('ErrorValidacion', valido)).toBe(true);

      const sinDetalles = { success: false, message: 'm', error: { code: 'VALIDATION_ERROR' } };
      expect(() => validarContraComponente('ErrorValidacion', sinDetalles)).toThrow(/\/error: must have required property 'details'/);

      const otroCodigo = { success: false, message: 'm', error: { code: 'TOKEN_INVALIDO', details: [] } };
      expect(() => validarContraComponente('ErrorValidacion', otroCodigo)).toThrow(/\/error\/code: must be equal to one of the allowed values \[permitidos: VALIDATION_ERROR\]/);

      // El sobre general Error, en cambio, sí admite TOKEN_INVALIDO sin details.
      expect(validarContraComponente('Error', { success: false, message: 'm', error: { code: 'TOKEN_INVALIDO' } })).toBe(true);
    });

    it('validarContraComponente: Usuario rechaza un password', () => {
      const usuario = { id: crypto.randomUUID(), nombre: 'A', email: 'a@b.co', telefono: null, rol: 'CLIENTE', clinicaId: null, activo: true, clinica: null };
      expect(validarContraComponente('Usuario', usuario)).toBe(true);
      expect(() => validarContraComponente('Usuario', { ...usuario, password: 'x' })).toThrow(/campo no permitido: password/);
    });
  });

  it('los validadores se compilan una sola vez y se reutilizan (caché)', async () => {
    const real = await listaServicios();
    const { validarRespuesta: validar } = crearValidador(spec);
    const compilar = jest.spyOn(Ajv.prototype, 'compile');

    validar('GET', '/servicios', real); // primera vez: compila el schema de la respuesta 200
    expect(compilar).toHaveBeenCalledTimes(1);

    validar('GET', '/servicios', real);
    validar('GET', '/servicios', real);
    expect(compilar).toHaveBeenCalledTimes(1); // las siguientes reutilizan el validador compilado
  });
});

// =================================================================================================
// Listados públicos generales (toda la plataforma) y detalle público de un producto
// =================================================================================================

describe('contrato: catálogo público general', () => {
  const { crearProducto: crearProductoGeneral, crearRecomendacion: crearRecomendacionGeneral } = require('../helpers/factories');

  describe('GET /public/clinicas', () => {
    it('200 sin token: ClinicaPublica de las clínicas activas, con meta; 400 con una query inválida', async () => {
      const cuerpo = conforme('GET', '/public/clinicas', await api().get('/api/public/clinicas'), 200);
      expect(cuerpo.data.map((c) => c.slug)).toEqual(['clinica-norte', 'clinica-sur']);
      sinCamposSinDocumentar('ClinicaPublica', cuerpo.data[0]);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas', await api().get('/api/public/clinicas?limite=500'), 400));
    });
  });

  describe('GET /public/recomendaciones', () => {
    it('200 sin token: RecomendacionGeneral (con la clínica, sin autor); 400 con una query inválida', async () => {
      crearRecomendacionGeneral(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { titulo: 'Paseos diarios' });
      const cuerpo = conforme('GET', '/public/recomendaciones', await api().get('/api/public/recomendaciones'), 200);
      expect(cuerpo.data.map((r) => r.titulo)).toEqual(['Paseos diarios']);
      expect(cuerpo.data[0].clinica.slug).toBe('clinica-norte');
      sinCamposSinDocumentar('RecomendacionGeneral', cuerpo.data[0]);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/recomendaciones', await api().get('/api/public/recomendaciones?especie=DRAGON'), 400));
    });
  });

  describe('GET /public/productos', () => {
    it('200 sin token: ProductoGeneral (con la clínica) solo de productos activos; 400 con una query inválida', async () => {
      crearProductoGeneral(db, esc.clinicas.B.id, { nombre: 'Visible' });
      crearProductoGeneral(db, esc.clinicas.B.id, { nombre: 'Oculto', activo: false });
      const cuerpo = conforme('GET', '/public/productos', await api().get('/api/public/productos'), 200);
      expect(cuerpo.data.map((p) => p.nombre)).toEqual(['Visible']);
      sinCamposSinDocumentar('ProductoGeneral', cuerpo.data[0]);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/productos', await api().get('/api/public/productos?pagina=0'), 400));
    });
  });

  describe('GET /public/productos/{id}', () => {
    it('200 ProductoGeneral; 404 PRODUCTO_NO_ENCONTRADO (oculto) y 400 con un id inválido', async () => {
      const visible = crearProductoGeneral(db, esc.clinicas.A.id, { nombre: 'Collar' });
      const oculto = crearProductoGeneral(db, esc.clinicas.A.id, { nombre: 'Oculto', activo: false });
      const cuerpo = conforme('GET', '/public/productos/{id}', await api().get(`/api/public/productos/${visible.id}`), 200);
      expect(cuerpo.data.clinica.slug).toBe('clinica-norte');
      sinCamposSinDocumentar('ProductoGeneral', cuerpo.data);
      expect(conforme('GET', '/public/productos/{id}', await api().get(`/api/public/productos/${oculto.id}`), 404).error.code).toBe('PRODUCTO_NO_ENCONTRADO');
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/productos/{id}', await api().get('/api/public/productos/no-es-uuid'), 400));
    });
  });
});

// =================================================================================================
// Ficha informativa, contenido del inicio, reseñas con popularidad y cuentas de la plataforma
// =================================================================================================

describe('contrato: Ficha informativa', () => {
  const { crearFichaInformativa } = require('../helpers/factories');
  const COMPLETA = { descripcion: 'Clínica familiar.', sitioWeb: 'https://clinica.example.pe', facebook: null, instagram: null, horarioTexto: 'Lunes a sábado' };

  describe('GET /public/clinicas/{clinicaId}/ficha-informativa', () => {
    it('200 con los cinco campos; 400 y 404 (suspendida)', async () => {
      crearFichaInformativa(db, esc.clinicas.A.id);
      const cuerpo = conforme('GET', '/public/clinicas/{clinicaId}/ficha-informativa', await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/ficha-informativa`), 200);
      expect(Object.keys(cuerpo.data)).toHaveLength(5);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/{clinicaId}/ficha-informativa', await pedir('get', '/api/public/clinicas/x/ficha-informativa'), 400));
      expect(conforme('GET', '/public/clinicas/{clinicaId}/ficha-informativa', await pedir('get', `/api/public/clinicas/${esc.clinicas.S.id}/ficha-informativa`), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });
  });

  describe('GET /clinicas/{id}/ficha-informativa', () => {
    it('200 también de una suspendida; 400, 401, 403 y 404', async () => {
      conforme('GET', '/clinicas/{id}/ficha-informativa', await pedir('get', `/api/clinicas/${esc.clinicas.S.id}/ficha-informativa`, esc.usuarios.superAdmin), 200);
      validarContraComponente('ErrorValidacion', conforme('GET', '/clinicas/{id}/ficha-informativa', await pedir('get', '/api/clinicas/x/ficha-informativa', esc.usuarios.superAdmin), 400));
      expect(conforme('GET', '/clinicas/{id}/ficha-informativa', await pedir('get', `/api/clinicas/${esc.clinicas.A.id}/ficha-informativa`), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/clinicas/{id}/ficha-informativa', await pedir('get', `/api/clinicas/${esc.clinicas.A.id}/ficha-informativa`, esc.usuarios.adminA), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('GET', '/clinicas/{id}/ficha-informativa', await pedir('get', '/api/clinicas/0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b/ficha-informativa', esc.usuarios.superAdmin), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });
  });

  describe('PUT /clinicas/{id}/ficha-informativa', () => {
    it('200 con la ficha guardada; 400 (HTML), 401, 403 y 404', async () => {
      const ruta = `/api/clinicas/${esc.clinicas.A.id}/ficha-informativa`;
      expect(conforme('PUT', '/clinicas/{id}/ficha-informativa', await pedir('put', ruta, esc.usuarios.superAdmin, COMPLETA), 200).data).toEqual(COMPLETA);
      validarContraComponente('ErrorValidacion', conforme('PUT', '/clinicas/{id}/ficha-informativa', await pedir('put', ruta, esc.usuarios.superAdmin, { descripcion: '<b>x</b>' }), 400));
      expect(conforme('PUT', '/clinicas/{id}/ficha-informativa', await pedir('put', ruta, undefined, COMPLETA), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('PUT', '/clinicas/{id}/ficha-informativa', await pedir('put', ruta, esc.usuarios.adminA, COMPLETA), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PUT', '/clinicas/{id}/ficha-informativa', await pedir('put', '/api/clinicas/0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b/ficha-informativa', esc.usuarios.superAdmin, COMPLETA), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });
  });
});

describe('contrato: Inicio (banners y clínicas destacadas)', () => {
  const { crearBanner, crearClinicaDestacada } = require('../helpers/factories');
  const editor = () => crearUsuario(db, 'EDITOR_CONTENIDO', { email: 'editor.contrato@vet.test' });

  describe('GET /public/banners', () => {
    it('200 con los activos, sin token', async () => {
      crearBanner(db, { titulo: 'Visible' });
      crearBanner(db, { titulo: 'Oculto', activo: false });
      const cuerpo = conforme('GET', '/public/banners', await pedir('get', '/api/public/banners'), 200);
      expect(cuerpo.data.map((b) => b.titulo)).toEqual(['Visible']);
      sinCamposSinDocumentar('Banner', cuerpo.data[0]);
    });
  });

  describe('GET /public/clinicas/destacadas', () => {
    it('200 con ClinicaPublica; 400 con un límite fuera de rango', async () => {
      crearClinicaDestacada(db, esc.clinicas.B.id, 0);
      const cuerpo = conforme('GET', '/public/clinicas/destacadas', await pedir('get', '/api/public/clinicas/destacadas'), 200);
      expect(cuerpo.data.map((c) => c.slug)).toEqual(['clinica-sur']);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/destacadas', await pedir('get', '/api/public/clinicas/destacadas?limite=99'), 400));
    });
  });

  describe('GET /banners', () => {
    it('200 todos; 401 y 403', async () => {
      crearBanner(db, { activo: false });
      conforme('GET', '/banners', await pedir('get', '/api/banners', editor()), 200);
      expect(conforme('GET', '/banners', await pedir('get', '/api/banners'), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/banners', await pedir('get', '/api/banners', esc.usuarios.adminA), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('POST /banners', () => {
    it('201 con el banner; 400 (enlace peligroso), 401 y 403', async () => {
      const cuerpo = conforme('POST', '/banners', await pedir('post', '/api/banners', esc.usuarios.superAdmin, { titulo: 'Vacunación', enlace: '/clinicas', estilo: 'ACENTO' }), 201);
      sinCamposSinDocumentar('Banner', cuerpo.data);
      validarContraComponente('ErrorValidacion', conforme('POST', '/banners', await pedir('post', '/api/banners', esc.usuarios.superAdmin, { titulo: 'Vacunación', enlace: 'javascript:alert(1)' }), 400));
      expect(conforme('POST', '/banners', await pedir('post', '/api/banners', undefined, { titulo: 'Vacunación' }), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('POST', '/banners', await pedir('post', '/api/banners', esc.usuarios.cliente1, { titulo: 'Vacunación' }), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('PATCH /banners/{id}', () => {
    it('200; 400, 401, 403 y 404 BANNER_NO_ENCONTRADO', async () => {
      const b = crearBanner(db);
      conforme('PATCH', '/banners/{id}', await pedir('patch', `/api/banners/${b.id}`, editor(), { activo: false }), 200);
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/banners/{id}', await pedir('patch', `/api/banners/${b.id}`, esc.usuarios.superAdmin, {}), 400));
      expect(conforme('PATCH', '/banners/{id}', await pedir('patch', `/api/banners/${b.id}`, undefined, { activo: true }), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('PATCH', '/banners/{id}', await pedir('patch', `/api/banners/${b.id}`, esc.usuarios.adminA, { activo: true }), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PATCH', '/banners/{id}', await pedir('patch', '/api/banners/0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', esc.usuarios.superAdmin, { activo: true }), 404).error.code).toBe('BANNER_NO_ENCONTRADO');
    });
  });

  describe('DELETE /banners/{id}', () => {
    it('204; 400, 401, 403 y 404', async () => {
      const b = crearBanner(db);
      expect(conforme('DELETE', '/banners/{id}', await pedir('delete', `/api/banners/${b.id}`, esc.usuarios.superAdmin), 204)).toEqual({});
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/banners/{id}', await pedir('delete', '/api/banners/x', esc.usuarios.superAdmin), 400));
      expect(conforme('DELETE', '/banners/{id}', await pedir('delete', `/api/banners/${b.id}`), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('DELETE', '/banners/{id}', await pedir('delete', `/api/banners/${b.id}`, esc.usuarios.vetA1), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('DELETE', '/banners/{id}', await pedir('delete', `/api/banners/${b.id}`, esc.usuarios.superAdmin), 404).error.code).toBe('BANNER_NO_ENCONTRADO');
    });
  });

  describe('GET /destacados/clinicas', () => {
    it('200 con la lista manual; 401 y 403', async () => {
      crearClinicaDestacada(db, esc.clinicas.A.id, 0);
      const cuerpo = conforme('GET', '/destacados/clinicas', await pedir('get', '/api/destacados/clinicas', editor()), 200);
      expect(cuerpo.data).toHaveLength(1);
      expect(conforme('GET', '/destacados/clinicas', await pedir('get', '/api/destacados/clinicas'), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/destacados/clinicas', await pedir('get', '/api/destacados/clinicas', esc.usuarios.adminA), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('PUT /destacados/clinicas', () => {
    it('200 con la lista guardada; 400 (repetidas), 401, 403 y 422 (clínica suspendida)', async () => {
      const cuerpo = conforme('PUT', '/destacados/clinicas', await pedir('put', '/api/destacados/clinicas', esc.usuarios.superAdmin, { clinicaIds: [esc.clinicas.B.id, esc.clinicas.A.id] }), 200);
      expect(cuerpo.data.map((d) => d.clinica.slug)).toEqual(['clinica-sur', 'clinica-norte']);
      validarContraComponente('ErrorValidacion', conforme('PUT', '/destacados/clinicas', await pedir('put', '/api/destacados/clinicas', esc.usuarios.superAdmin, { clinicaIds: [esc.clinicas.A.id, esc.clinicas.A.id] }), 400));
      expect(conforme('PUT', '/destacados/clinicas', await pedir('put', '/api/destacados/clinicas', undefined, { clinicaIds: [] }), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('PUT', '/destacados/clinicas', await pedir('put', '/api/destacados/clinicas', esc.usuarios.cliente1, { clinicaIds: [] }), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PUT', '/destacados/clinicas', await pedir('put', '/api/destacados/clinicas', editor(), { clinicaIds: [esc.clinicas.S.id] }), 422).error.code).toBe('CLINICA_NO_DISPONIBLE');
    });
  });
});

describe('contrato: Reseñas', () => {
  const { crearResena } = require('../helpers/factories');
  const citaCompletada = (estado = 'COMPLETADA') =>
    citaDirecta({ estado, fechaHora: enDias(-2, 10, 0), mascotaId: esc.mascotas.firulais.id });
  const resena = (c, over = {}) => crearResena(db, { clinicaId: c.clinicaId, clienteId: esc.usuarios.cliente1.id, citaId: c.id, ...over });

  describe('POST /resenas', () => {
    it('201 con la reseña; 400, 401, 403, 404, 409 y 422', async () => {
      const c = citaCompletada();
      const cuerpo = conforme('POST', '/resenas', await pedir('post', '/api/resenas', esc.usuarios.cliente1, { citaId: c.id, calificacion: 5, comentario: 'Genial' }), 201);
      sinCamposSinDocumentar('ResenaPropia', cuerpo.data);
      validarContraComponente('ErrorValidacion', conforme('POST', '/resenas', await pedir('post', '/api/resenas', esc.usuarios.cliente1, { citaId: c.id, calificacion: 9 }), 400));
      expect(conforme('POST', '/resenas', await pedir('post', '/api/resenas', undefined, { citaId: c.id, calificacion: 5 }), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('POST', '/resenas', await pedir('post', '/api/resenas', esc.usuarios.adminA, { citaId: c.id, calificacion: 5 }), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('POST', '/resenas', await pedir('post', '/api/resenas', esc.usuarios.cliente1, { citaId: '0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b', calificacion: 5 }), 404).error.code).toBe('CITA_NO_ENCONTRADA');
      expect(conforme('POST', '/resenas', await pedir('post', '/api/resenas', esc.usuarios.cliente1, { citaId: c.id, calificacion: 4 }), 409).error.code).toBe('RESENA_DUPLICADA');
      const pendiente = citaCompletada('PENDIENTE');
      expect(conforme('POST', '/resenas', await pedir('post', '/api/resenas', esc.usuarios.cliente1, { citaId: pendiente.id, calificacion: 4 }), 422).error.code).toBe('CITA_NO_COMPLETADA');
    });
  });

  describe('GET /resenas/mias', () => {
    it('200 con las del cliente; 401 y 403', async () => {
      resena(citaCompletada());
      expect(conforme('GET', '/resenas/mias', await pedir('get', '/api/resenas/mias', esc.usuarios.cliente1), 200).data).toHaveLength(1);
      expect(conforme('GET', '/resenas/mias', await pedir('get', '/api/resenas/mias'), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/resenas/mias', await pedir('get', '/api/resenas/mias', esc.usuarios.vetA1), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('PATCH /resenas/{id}', () => {
    it('200; 400, 401, 403 y 404', async () => {
      const r = resena(citaCompletada());
      conforme('PATCH', '/resenas/{id}', await pedir('patch', `/api/resenas/${r.id}`, esc.usuarios.cliente1, { calificacion: 3 }), 200);
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/resenas/{id}', await pedir('patch', `/api/resenas/${r.id}`, esc.usuarios.cliente1, {}), 400));
      expect(conforme('PATCH', '/resenas/{id}', await pedir('patch', `/api/resenas/${r.id}`, undefined, { calificacion: 3 }), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('PATCH', '/resenas/{id}', await pedir('patch', `/api/resenas/${r.id}`, esc.usuarios.adminA, { calificacion: 3 }), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PATCH', '/resenas/{id}', await pedir('patch', `/api/resenas/${r.id}`, esc.usuarios.cliente2, { calificacion: 3 }), 404).error.code).toBe('RESENA_NO_ENCONTRADA');
    });
  });

  describe('DELETE /resenas/{id}', () => {
    it('204; 400, 401, 403 y 404', async () => {
      const r = resena(citaCompletada());
      expect(conforme('DELETE', '/resenas/{id}', await pedir('delete', `/api/resenas/${r.id}`, esc.usuarios.cliente1), 204)).toEqual({});
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/resenas/{id}', await pedir('delete', '/api/resenas/x', esc.usuarios.cliente1), 400));
      expect(conforme('DELETE', '/resenas/{id}', await pedir('delete', `/api/resenas/${r.id}`), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('DELETE', '/resenas/{id}', await pedir('delete', `/api/resenas/${r.id}`, esc.usuarios.adminA), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('DELETE', '/resenas/{id}', await pedir('delete', `/api/resenas/${r.id}`, esc.usuarios.cliente1), 404).error.code).toBe('RESENA_NO_ENCONTRADA');
    });
  });

  describe('GET /public/clinicas/{clinicaId}/resenas', () => {
    it('200 con resumen y reseñas con meta; 400 y 404', async () => {
      resena(citaCompletada(), { comentario: 'Bien' });
      const cuerpo = conforme('GET', '/public/clinicas/{clinicaId}/resenas', await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/resenas`), 200);
      expect(cuerpo.data.resumen.total).toBe(1);
      sinCamposSinDocumentar('ResenasClinica', cuerpo.data);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/{clinicaId}/resenas', await pedir('get', `/api/public/clinicas/${esc.clinicas.A.id}/resenas?limite=99`), 400));
      expect(conforme('GET', '/public/clinicas/{clinicaId}/resenas', await pedir('get', `/api/public/clinicas/${esc.clinicas.S.id}/resenas`), 404).error.code).toBe('CLINICA_NO_ENCONTRADA');
    });
  });

  describe('GET /public/clinicas/populares', () => {
    it('200 con el ranking; 400 con un límite fuera de rango', async () => {
      resena(citaCompletada());
      const cuerpo = conforme('GET', '/public/clinicas/populares', await pedir('get', '/api/public/clinicas/populares'), 200);
      expect(cuerpo.data[0]).toMatchObject({ promedio: 5, total: 1 });
      sinCamposSinDocumentar('ClinicaPopular', cuerpo.data[0]);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/clinicas/populares', await pedir('get', '/api/public/clinicas/populares?limite=0'), 400));
    });
  });
});

describe('contrato: Plataforma (cuentas e invitaciones)', () => {
  const { crearInvitacion } = require('../helpers/factories');
  const sa = () => esc.usuarios.superAdmin;
  const NUEVA = { nombre: 'Luis Herrera', email: 'luis@clinipet.test', rol: 'EDITOR_CONTENIDO' };

  describe('GET /plataforma/usuarios', () => {
    it('200 con cuentas e invitaciones; 401 y 403', async () => {
      crearInvitacion(db, sa().id);
      const cuerpo = conforme('GET', '/plataforma/usuarios', await pedir('get', '/api/plataforma/usuarios', sa()), 200);
      expect(cuerpo.data.invitaciones).toHaveLength(1);
      sinCamposSinDocumentar('PlataformaUsuarios', cuerpo.data);
      expect(conforme('GET', '/plataforma/usuarios', await pedir('get', '/api/plataforma/usuarios'), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('GET', '/plataforma/usuarios', await pedir('get', '/api/plataforma/usuarios', esc.usuarios.adminA), 403).error.code).toBe('ROL_NO_PERMITIDO');
    });
  });

  describe('POST /plataforma/invitaciones', () => {
    it('201 con la invitación y su token; 400, 401, 403 y 409', async () => {
      const cuerpo = conforme('POST', '/plataforma/invitaciones', await pedir('post', '/api/plataforma/invitaciones', sa(), NUEVA), 201);
      expect(cuerpo.data.token).toHaveLength(43);
      validarContraComponente('ErrorValidacion', conforme('POST', '/plataforma/invitaciones', await pedir('post', '/api/plataforma/invitaciones', sa(), { ...NUEVA, rol: 'CLIENTE' }), 400));
      expect(conforme('POST', '/plataforma/invitaciones', await pedir('post', '/api/plataforma/invitaciones', undefined, NUEVA), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('POST', '/plataforma/invitaciones', await pedir('post', '/api/plataforma/invitaciones', esc.usuarios.adminA, NUEVA), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('POST', '/plataforma/invitaciones', await pedir('post', '/api/plataforma/invitaciones', sa(), NUEVA), 409).error.code).toBe('INVITACION_PENDIENTE');
      expect(conforme('POST', '/plataforma/invitaciones', await pedir('post', '/api/plataforma/invitaciones', sa(), { ...NUEVA, email: sa().email }), 409).error.code).toBe('EMAIL_DUPLICADO');
    });
  });

  describe('DELETE /plataforma/invitaciones/{id}', () => {
    it('204; 400, 401, 403 y 404', async () => {
      const { fila } = crearInvitacion(db, sa().id);
      expect(conforme('DELETE', '/plataforma/invitaciones/{id}', await pedir('delete', `/api/plataforma/invitaciones/${fila.id}`, sa()), 204)).toEqual({});
      validarContraComponente('ErrorValidacion', conforme('DELETE', '/plataforma/invitaciones/{id}', await pedir('delete', '/api/plataforma/invitaciones/x', sa()), 400));
      expect(conforme('DELETE', '/plataforma/invitaciones/{id}', await pedir('delete', `/api/plataforma/invitaciones/${fila.id}`), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('DELETE', '/plataforma/invitaciones/{id}', await pedir('delete', `/api/plataforma/invitaciones/${fila.id}`, esc.usuarios.cliente1), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('DELETE', '/plataforma/invitaciones/{id}', await pedir('delete', `/api/plataforma/invitaciones/${fila.id}`, sa()), 404).error.code).toBe('INVITACION_NO_ENCONTRADA');
    });
  });

  describe('PATCH /plataforma/usuarios/{id}/estado', () => {
    it('200; 400, 401, 403, 404 y 422 (la propia cuenta)', async () => {
      const editora = crearUsuario(db, 'EDITOR_CONTENIDO', { email: 'editora.contrato@vet.test' });
      const ruta = `/api/plataforma/usuarios/${editora.id}/estado`;
      expect(conforme('PATCH', '/plataforma/usuarios/{id}/estado', await pedir('patch', ruta, sa(), { activo: false }), 200).data.activo).toBe(false);
      validarContraComponente('ErrorValidacion', conforme('PATCH', '/plataforma/usuarios/{id}/estado', await pedir('patch', ruta, sa(), { activo: 'no' }), 400));
      expect(conforme('PATCH', '/plataforma/usuarios/{id}/estado', await pedir('patch', ruta, undefined, { activo: true }), 401).error.code).toBe('TOKEN_INVALIDO');
      expect(conforme('PATCH', '/plataforma/usuarios/{id}/estado', await pedir('patch', ruta, esc.usuarios.adminA, { activo: true }), 403).error.code).toBe('ROL_NO_PERMITIDO');
      expect(conforme('PATCH', '/plataforma/usuarios/{id}/estado', await pedir('patch', `/api/plataforma/usuarios/${esc.usuarios.cliente1.id}/estado`, sa(), { activo: false }), 404).error.code).toBe('USUARIO_NO_ENCONTRADO');
      expect(conforme('PATCH', '/plataforma/usuarios/{id}/estado', await pedir('patch', `/api/plataforma/usuarios/${sa().id}/estado`, sa(), { activo: false }), 422).error.code).toBe('AUTOACCION_NO_PERMITIDA');
    });
  });

  describe('GET /public/invitaciones/{token}', () => {
    it('200 con a quién va dirigida; 400, 404 y 410', async () => {
      const { token } = crearInvitacion(db, sa().id);
      const cuerpo = conforme('GET', '/public/invitaciones/{token}', await pedir('get', `/api/public/invitaciones/${token}`), 200);
      sinCamposSinDocumentar('InvitacionConsulta', cuerpo.data);
      validarContraComponente('ErrorValidacion', conforme('GET', '/public/invitaciones/{token}', await pedir('get', '/api/public/invitaciones/corto'), 400));
      expect(conforme('GET', '/public/invitaciones/{token}', await pedir('get', `/api/public/invitaciones/${'A'.repeat(43)}`), 404).error.code).toBe('INVITACION_NO_ENCONTRADA');
      const vencida = crearInvitacion(db, sa().id, { expiraEn: new Date(Date.now() - 1000) });
      expect(conforme('GET', '/public/invitaciones/{token}', await pedir('get', `/api/public/invitaciones/${vencida.token}`), 410).error.code).toBe('INVITACION_EXPIRADA');
    });
  });

  describe('POST /public/invitaciones/{token}/aceptar', () => {
    it('201 con la cuenta creada; 400, 404, 409 y 410', async () => {
      const { token } = crearInvitacion(db, sa().id, { email: 'nueva@clinipet.test' });
      const cuerpo = conforme('POST', '/public/invitaciones/{token}/aceptar', await pedir('post', `/api/public/invitaciones/${token}/aceptar`, undefined, { password: PASSWORD }), 201);
      expect(cuerpo.data.usuario).toMatchObject({ email: 'nueva@clinipet.test', clinicaId: null });
      validarContraComponente('ErrorValidacion', conforme('POST', '/public/invitaciones/{token}/aceptar', await pedir('post', `/api/public/invitaciones/${token}/aceptar`, undefined, { password: 'corta' }), 400));
      expect(conforme('POST', '/public/invitaciones/{token}/aceptar', await pedir('post', `/api/public/invitaciones/${token}/aceptar`, undefined, { password: PASSWORD }), 404).error.code).toBe('INVITACION_NO_ENCONTRADA');
      const duplicada = crearInvitacion(db, sa().id, { email: esc.usuarios.cliente1.email });
      expect(conforme('POST', '/public/invitaciones/{token}/aceptar', await pedir('post', `/api/public/invitaciones/${duplicada.token}/aceptar`, undefined, { password: PASSWORD }), 409).error.code).toBe('EMAIL_DUPLICADO');
      const vencida = crearInvitacion(db, sa().id, { expiraEn: new Date(Date.now() - 1000) });
      expect(conforme('POST', '/public/invitaciones/{token}/aceptar', await pedir('post', `/api/public/invitaciones/${vencida.token}/aceptar`, undefined, { password: PASSWORD }), 410).error.code).toBe('INVITACION_EXPIRADA');
    });
  });
});
