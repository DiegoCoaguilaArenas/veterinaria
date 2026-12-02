jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del módulo AUTH (register, login, /me) sobre la app completa (Express + middlewares +
// rutas + servicio) con el Prisma falso en memoria. Se verifica el contrato HTTP (status, code), el
// ESTADO de la BD falsa tras cada petición y las reglas de seguridad: el registro público solo crea
// CLIENTE, el login no delata qué emails existen, y el token solo identifica (rol/clínica salen de la BD).

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { tokenDe, bearer, tokenExpirado } = require('../helpers/auth');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const { crearUsuario, PASSWORD } = require('../helpers/factories');
const { errorPrisma, errorInicializacion } = require('../helpers/fakePrisma');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

// --- utilidades locales -------------------------------------------------------------------

const JWT_SECRET = () => process.env.JWT_SECRET;
const verificar = (token) => jwt.verify(token, JWT_SECRET(), { algorithms: ['HS256'] });
const campos = (error) => error.details.map((d) => d.campo);
const base64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const usuarios = () => db.$tabla('usuario');
const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});

/** Los campos de la clínica que expone la API (ver USUARIO_SELECT del servicio). */
const vistaClinica = (id) => {
  const c = db.$tabla('clinica').find((fila) => fila.id === id);
  return {
    id: c.id,
    nombre: c.nombre,
    slug: c.slug,
    logoUrl: c.logoUrl,
    colorPrimario: c.colorPrimario,
    colorSecundario: c.colorSecundario,
    estado: c.estado,
  };
};

/** Lo que /login y /me deben devolver de un usuario del escenario (sin password). */
const vistaUsuario = (u) => ({
  id: u.id,
  nombre: u.nombre,
  email: u.email,
  telefono: u.telefono,
  rol: u.rol,
  clinicaId: u.clinicaId,
  activo: u.activo,
  clinica: u.clinicaId ? vistaClinica(u.clinicaId) : null,
});

const CLAVES_USUARIO = ['activo', 'clinica', 'clinicaId', 'email', 'id', 'nombre', 'rol', 'telefono'];

// =============================================================================================
// POST /api/auth/register
// =============================================================================================
describe('POST /api/auth/register', () => {
  const registrar = (body) => api().post('/api/auth/register').send(body);
  const VALIDO = { nombre: 'Nueva Persona', email: 'nueva@mail.com', password: 'Segura1234' };

  describe('caso feliz', () => {
    it('201: crea un CLIENTE global, normaliza el email, devuelve token y NO filtra el password', async () => {
      const antes = usuarios();

      const res = await registrar({
        nombre: '  Nueva Persona  ',
        email: '  NUEVA@Mail.COM ',
        password: 'Segura1234',
        telefono: ' 987654321 ',
      });

      const data = esperarExito(res, 201);
      noFiltraPassword(res);
      expect(Object.keys(data).sort()).toEqual(['token', 'usuario']);
      expect(typeof data.token).toBe('string');
      expect(data.usuario).toEqual({
        id: expect.any(String),
        nombre: 'Nueva Persona',
        email: 'nueva@mail.com',
        telefono: '987654321',
        rol: 'CLIENTE',
        clinicaId: null,
        activo: true,
        clinica: null,
      });
      expect(Object.keys(data.usuario).sort()).toEqual(CLAVES_USUARIO);

      // Estado de la BD: exactamente una fila nueva, sin tocar las demás.
      const despues = usuarios();
      expect(despues).toHaveLength(antes.length + 1);
      expect(despues.filter((u) => u.id !== data.usuario.id)).toEqual(antes);
      const fila = despues.find((u) => u.id === data.usuario.id);
      expect(fila).toMatchObject({
        email: 'nueva@mail.com',
        nombre: 'Nueva Persona',
        telefono: '987654321',
        rol: 'CLIENTE',
        clinicaId: null,
        activo: true,
      });
    });

    it('el password se guarda hasheado con bcrypt (nunca en claro)', async () => {
      const res = await registrar(VALIDO);
      const { usuario } = esperarExito(res, 201);

      const fila = usuarios().find((u) => u.id === usuario.id);
      expect(fila.password).not.toBe(VALIDO.password);
      expect(fila.password).toMatch(/^\$2[aby]\$10\$/); // bcrypt, coste 10
      expect(bcrypt.compareSync(VALIDO.password, fila.password)).toBe(true);
      expect(bcrypt.compareSync('OtraClave999', fila.password)).toBe(false);
      expect(JSON.stringify(db.$tabla('usuario').filter((u) => u.id !== usuario.id))).not.toContain(VALIDO.password);
    });

    it('sin teléfono: telefono queda en null (en la respuesta y en la BD)', async () => {
      const { usuario } = esperarExito(await registrar(VALIDO), 201);

      expect(usuario.telefono).toBeNull();
      expect(usuarios().find((u) => u.id === usuario.id).telefono).toBeNull();
    });

    it('el token lleva { sub, rol:CLIENTE, clinicaId:null } con la caducidad configurada y abre sesión en /me', async () => {
      const { token, usuario } = esperarExito(await registrar(VALIDO), 201);

      const payload = verificar(token);
      expect(payload).toMatchObject({ sub: usuario.id, rol: 'CLIENTE', clinicaId: null });
      expect(Object.keys(payload).sort()).toEqual(['clinicaId', 'exp', 'iat', 'rol', 'sub']);
      expect(payload.exp - payload.iat).toBe(3600); // JWT_EXPIRES_IN = 1h en tests/setup/env.js

      const me = esperarExito(await api().get('/api/auth/me').set('Authorization', `Bearer ${token}`));
      expect(me).toMatchObject({ id: usuario.id, email: 'nueva@mail.com', rol: 'CLIENTE', clinicaId: null });
    });

    it('flujo completo: registrarse -> iniciar sesión con la misma contraseña -> /me', async () => {
      const { usuario } = esperarExito(await registrar(VALIDO), 201);

      const login = esperarExito(
        await api().post('/api/auth/login').send({ email: 'NUEVA@mail.com', password: VALIDO.password })
      );
      expect(login.usuario.id).toBe(usuario.id);

      const me = esperarExito(await api().get('/api/auth/me').set('Authorization', `Bearer ${login.token}`));
      expect(me.id).toBe(usuario.id);
    });

    it.each([
      ['password de 8 caracteres (mínimo)', { password: 'Abcdefg1' }],
      ['password de 72 caracteres (máximo, límite de bcrypt)', { password: 'a'.repeat(72) }],
      ['nombre de 2 caracteres (mínimo)', { nombre: 'Al' }],
      ['nombre de 100 caracteres (máximo)', { nombre: 'N'.repeat(100) }],
      ['teléfono de 6 caracteres (mínimo)', { telefono: '123456' }],
      ['teléfono de 30 caracteres (máximo)', { telefono: '9'.repeat(30) }],
    ])('límite válido: %s -> 201', async (_nombre, cambio) => {
      const res = await registrar({ ...VALIDO, ...cambio });
      esperarExito(res, 201);
      expect(usuarios().some((u) => u.email === VALIDO.email)).toBe(true);
    });
  });

  describe('el registro público solo crea CLIENTES (campos prohibidos)', () => {
    it.each([
      ['rol SUPER_ADMIN', { rol: 'SUPER_ADMIN' }, 'rol'],
      ['rol ADMIN_CLINICA', { rol: 'ADMIN_CLINICA' }, 'rol'],
      ['rol CLIENTE (ni siquiera el propio)', { rol: 'CLIENTE' }, 'rol'],
      ['clinicaId de una clínica real', () => ({ clinicaId: esc.clinicas.A.id }), 'clinicaId'],
      ['activo', { activo: false }, 'activo'],
      ['id impuesto por el cliente', () => ({ id: crypto.randomUUID() }), 'id'],
    ])('body con %s -> 400 VALIDATION_ERROR y no se crea ninguna fila', async (_nombre, extra, campo) => {
      const antes = usuarios();

      const res = await registrar({ ...VALIDO, ...(typeof extra === 'function' ? extra() : extra) });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(res.body).not.toHaveProperty('data'); // y no hay token
      expect(usuarios()).toEqual(antes);
    });
  });

  describe('email duplicado', () => {
    it.each([
      ['el mismo email de un cliente', EMAILS.cliente1],
      ['otra capitalización', 'CLIENTE1@VET.TEST'],
      ['capitalización mixta con espacios', '  Cliente1@Vet.Test  '],
      ['el email de personal de clínica (el email es único global)', EMAILS.adminA],
      ['el email de un usuario inactivo', EMAILS.clienteInactivo],
    ])('%s -> 409 EMAIL_DUPLICADO y la BD queda intacta', async (_nombre, email) => {
      const antes = usuarios();
      const crear = jest.spyOn(db.usuario, 'create');
      const hashear = jest.spyOn(bcrypt, 'hash');

      const res = await registrar({ ...VALIDO, email });

      esperarError(res, 409, 'EMAIL_DUPLICADO');
      expect(res.body).not.toHaveProperty('data');
      expect(usuarios()).toEqual(antes); // ni fila nueva ni el password del existente cambiado
      // El chequeo previo corta antes de gastar un bcrypt (coste 10) o de intentar el INSERT.
      expect(hashear).not.toHaveBeenCalled();
      expect(crear).not.toHaveBeenCalled();
    });

    it('carrera: P2002 al crear (inyectado) -> 409 EMAIL_DUPLICADO, no 500 ni DUPLICADO genérico', async () => {
      const antes = usuarios();
      db.$failNext('usuario', 'create', errorPrisma('P2002', { target: ['email'] }));

      const res = await registrar(VALIDO);

      esperarError(res, 409, 'EMAIL_DUPLICADO');
      expect(usuarios()).toEqual(antes);
    });

    it('carrera real: dos registros simultáneos con el mismo email -> uno 201 y otro 409, una sola fila', async () => {
      const [a, b] = await Promise.all([registrar(VALIDO), registrar(VALIDO)]);

      expect([a.status, b.status].sort()).toEqual([201, 409]);
      const perdedora = a.status === 409 ? a : b;
      esperarError(perdedora, 409, 'EMAIL_DUPLICADO');
      expect(usuarios().filter((u) => u.email === VALIDO.email)).toHaveLength(1);
    });
  });

  describe('validación del body (400 VALIDATION_ERROR, sin crear nada)', () => {
    it.each([
      ['password de 7 caracteres', { password: 'Abcdef1' }, 'password'],
      ['password de 73 caracteres (bcrypt solo mira 72)', { password: 'a'.repeat(73) }, 'password'],
      ['password vacío', { password: '' }, 'password'],
      ['password que no es texto', { password: 12345678 }, 'password'],
      ['password ausente', { password: undefined }, 'password'],
      ['email sin arroba', { email: 'sin-arroba' }, 'email'],
      ['email sin dominio', { email: 'a@' }, 'email'],
      ['email con espacios internos', { email: 'a b@mail.com' }, 'email'],
      ['email vacío', { email: '' }, 'email'],
      ['email de más de 254 caracteres', { email: `${'a'.repeat(250)}@mail.com` }, 'email'],
      ['email que no es texto', { email: 123 }, 'email'],
      ['email ausente', { email: undefined }, 'email'],
      ['nombre de 1 carácter', { nombre: 'A' }, 'nombre'],
      ['nombre solo con espacios', { nombre: '     ' }, 'nombre'],
      ['nombre de 101 caracteres', { nombre: 'N'.repeat(101) }, 'nombre'],
      ['nombre que no es texto', { nombre: 42 }, 'nombre'],
      ['nombre ausente', { nombre: undefined }, 'nombre'],
      ['teléfono de 5 caracteres', { telefono: '12345' }, 'telefono'],
      ['teléfono de 31 caracteres', { telefono: '9'.repeat(31) }, 'telefono'],
      ['teléfono null (solo se admite omitirlo)', { telefono: null }, 'telefono'],
      ['teléfono numérico', { telefono: 987654321 }, 'telefono'],
    ])('%s', async (_nombre, cambio, campo) => {
      const antes = usuarios();

      const res = await registrar({ ...VALIDO, ...cambio });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(usuarios()).toEqual(antes);
    });

    it('body vacío: reúne los errores de todos los campos obligatorios en una sola respuesta', async () => {
      const res = await registrar({});

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toEqual(expect.arrayContaining(['nombre', 'email', 'password']));
      expect(error.details.every((d) => typeof d.mensaje === 'string' && d.mensaje.length > 0)).toBe(true);
    });

    it('petición sin cuerpo -> 400 VALIDATION_ERROR', async () => {
      esperarError(await api().post('/api/auth/register'), 400, 'VALIDATION_ERROR');
    });

    it('body que es un arreglo -> 400 VALIDATION_ERROR', async () => {
      esperarError(await registrar([VALIDO]), 400, 'VALIDATION_ERROR');
    });

    it('la validación ocurre antes de tocar la BD (no se consulta ni se crea nada)', async () => {
      const buscar = jest.spyOn(db.usuario, 'findUnique');
      const crear = jest.spyOn(db.usuario, 'create');

      await registrar({ ...VALIDO, password: 'corta' });

      expect(buscar).not.toHaveBeenCalled();
      expect(crear).not.toHaveBeenCalled();
    });
  });

  describe('fallos de infraestructura', () => {
    it('error inesperado al crear (no P2002) -> 500 ERROR_INTERNO sin filtrar detalles y sin fila', async () => {
      silenciarConsola();
      const antes = usuarios();
      db.$failNext('usuario', 'create', new Error('disco lleno: password=Segura1234'));

      const res = await registrar(VALIDO);

      const error = esperarError(res, 500, 'ERROR_INTERNO');
      expect(error.details).toBeUndefined();
      expect(res.text).not.toContain('disco lleno');
      expect(usuarios()).toEqual(antes);
    });

    it('error de otro código Prisma al crear (P2003) no se confunde con email duplicado', async () => {
      db.$failNext('usuario', 'create', errorPrisma('P2003'));

      const res = await registrar(VALIDO);

      esperarError(res, 409, 'EN_USO'); // lo traduce el errorHandler; el servicio solo atrapa P2002
    });

    it('fallo al comprobar si el email existe -> 500 y no se crea nada', async () => {
      silenciarConsola();
      const antes = usuarios();
      db.$failNext('usuario', 'findUnique', new Error('boom'));

      esperarError(await registrar(VALIDO), 500, 'ERROR_INTERNO');
      expect(usuarios()).toEqual(antes);
    });

    it('BD inalcanzable -> 503 BASE_DE_DATOS_NO_DISPONIBLE', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'findUnique', errorInicializacion());

      esperarError(await registrar(VALIDO), 503, 'BASE_DE_DATOS_NO_DISPONIBLE');
    });
  });

  it('GET /api/auth/register no existe -> 404 RUTA_NO_ENCONTRADA', async () => {
    esperarError(await api().get('/api/auth/register'), 404, 'RUTA_NO_ENCONTRADA');
  });
});

// =============================================================================================
// POST /api/auth/login
// =============================================================================================
describe('POST /api/auth/login', () => {
  const login = (email, password = PASSWORD) => api().post('/api/auth/login').send({ email, password });

  describe('caso feliz', () => {
    it.each(['superAdmin', 'adminA', 'adminB', 'vetA1', 'vetB1', 'cliente1', 'cliente2'])(
      '200 para %s: token con payload { sub, rol, clinicaId }, usuario sin password',
      async (clave) => {
        const u = esc.usuarios[clave];
        const antes = usuarios();

        const res = await login(u.email);

        const data = esperarExito(res);
        noFiltraPassword(res);
        expect(Object.keys(data).sort()).toEqual(['token', 'usuario']);
        expect(data.usuario).toEqual(vistaUsuario(u));
        expect(Object.keys(data.usuario).sort()).toEqual(CLAVES_USUARIO);

        const payload = verificar(data.token);
        expect(payload).toMatchObject({ sub: u.id, rol: u.rol, clinicaId: u.clinicaId });
        // Solo esas tres claims (+ iat/exp): ni password ni nada sensible dentro del token.
        expect(Object.keys(payload).sort()).toEqual(['clinicaId', 'exp', 'iat', 'rol', 'sub']);
        expect(payload.exp - payload.iat).toBe(3600);

        expect(usuarios()).toEqual(antes); // iniciar sesión no modifica la BD
      }
    );

    it('admin de clínica: la respuesta incluye la clínica con los campos de marca blanca', async () => {
      const { usuario } = esperarExito(await login(EMAILS.adminA));

      expect(usuario.clinica).toEqual({
        id: esc.clinicas.A.id,
        nombre: 'Clínica Norte',
        slug: 'clinica-norte',
        logoUrl: null,
        colorPrimario: '#0F766E',
        colorSecundario: '#F59E0B',
        estado: 'ACTIVA',
      });
    });

    it('SUPER_ADMIN y CLIENTE: clinicaId y clinica son null', async () => {
      for (const clave of ['superAdmin', 'cliente1']) {
        const { usuario } = esperarExito(await login(EMAILS[clave]));
        expect(usuario.clinicaId).toBeNull();
        expect(usuario.clinica).toBeNull();
      }
    });

    it('normaliza el email (espacios y mayúsculas) antes de buscarlo', async () => {
      const { usuario } = esperarExito(await login('  ADMIN.A@Vet.TEST  '));
      expect(usuario.id).toBe(esc.usuarios.adminA.id);
      expect(usuario.email).toBe(EMAILS.adminA);
    });

    it('el token del login abre sesión en /me y en las rutas protegidas del propio rol', async () => {
      const { token, usuario } = esperarExito(await login(EMAILS.adminA));
      const cabecera = { Authorization: `Bearer ${token}` };

      const me = esperarExito(await api().get('/api/auth/me').set(cabecera));
      expect(me.id).toBe(usuario.id);

      const servicios = esperarExito(await api().get('/api/servicios').set(cabecera));
      expect(servicios.map((s) => s.nombre)).toEqual(['Cirugía', 'Consulta general', 'Vacunación']);
    });

    it('dos logins seguidos del mismo usuario son válidos (no hay sesión única)', async () => {
      const a = esperarExito(await login(EMAILS.vetA1));
      const b = esperarExito(await login(EMAILS.vetA1));
      for (const { token } of [a, b]) {
        esperarExito(await api().get('/api/auth/me').set('Authorization', `Bearer ${token}`));
      }
    });
  });

  describe('credenciales incorrectas (no delatan si el email existe)', () => {
    it('password incorrecta y email inexistente -> ambos 401 CREDENCIALES_INVALIDAS con el MISMO mensaje', async () => {
      const passwordMala = await login(EMAILS.adminA, 'Incorrecta999');
      const emailInexistente = await login('nadie@vet.test', PASSWORD);

      esperarError(passwordMala, 401, 'CREDENCIALES_INVALIDAS');
      esperarError(emailInexistente, 401, 'CREDENCIALES_INVALIDAS');
      expect(passwordMala.body.message).toBe(emailInexistente.body.message);
      expect(passwordMala.body).toEqual(emailInexistente.body); // cuerpos idénticos, sin pistas
      noFiltraPassword(passwordMala);
    });

    it.each([
      ['otra capitalización de la password', 'demo1234'],
      ['la password con un espacio al final (no se recorta)', 'Demo1234 '],
      ['un prefijo de la password', 'Demo123'],
    ])('%s -> 401 CREDENCIALES_INVALIDAS y sin token', async (_nombre, password) => {
      const res = await login(EMAILS.cliente1, password);
      esperarError(res, 401, 'CREDENCIALES_INVALIDAS');
      expect(res.body).not.toHaveProperty('data');
    });

    it('con email inexistente igualmente se ejecuta bcrypt.compare (contra un hash de relleno) para igualar tiempos', async () => {
      const comparar = jest.spyOn(bcrypt, 'compare');

      await login('nadie@vet.test', PASSWORD);

      expect(comparar).toHaveBeenCalledTimes(1);
      const [claveEnviada, hash] = comparar.mock.calls[0];
      expect(claveEnviada).toBe(PASSWORD);
      expect(hash).toMatch(/^\$2[aby]\$10\$/); // hash de relleno con el coste real (10)
      expect(usuarios().some((u) => u.password === hash)).toBe(false);
    });

    it('con email existente se compara contra el hash del usuario', async () => {
      const comparar = jest.spyOn(bcrypt, 'compare');

      await login(EMAILS.cliente1, 'Incorrecta999');

      expect(comparar).toHaveBeenCalledTimes(1);
      expect(comparar.mock.calls[0][1]).toBe(esc.usuarios.cliente1.password);
    });
  });

  describe('estado de la cuenta (solo se revela con la contraseña correcta)', () => {
    it.each([
      ['cliente inactivo', 'clienteInactivo'],
      ['veterinario inactivo de una clínica activa', 'vetAInactivo'],
    ])('%s con password correcta -> 403 USUARIO_INACTIVO y sin token', async (_nombre, clave) => {
      const res = await login(EMAILS[clave]);

      esperarError(res, 403, 'USUARIO_INACTIVO');
      expect(res.body).not.toHaveProperty('data');
    });

    it('admin de una clínica suspendida con password correcta -> 403 CLINICA_SUSPENDIDA y sin token', async () => {
      const res = await login(EMAILS.adminS);

      esperarError(res, 403, 'CLINICA_SUSPENDIDA');
      expect(res.body).not.toHaveProperty('data');
    });

    it('veterinario de una clínica suspendida también -> 403 CLINICA_SUSPENDIDA', async () => {
      const vetS = crearUsuario(db, 'VETERINARIO', { clinicaId: esc.clinicas.S.id, email: 'vet.s@vet.test' });

      esperarError(await login(vetS.email), 403, 'CLINICA_SUSPENDIDA');
    });

    it('usuario inactivo de una clínica suspendida: gana USUARIO_INACTIVO (se comprueba primero)', async () => {
      const u = crearUsuario(db, 'VETERINARIO', {
        clinicaId: esc.clinicas.S.id,
        email: 'vet.s.inactivo@vet.test',
        activo: false,
      });

      esperarError(await login(u.email), 403, 'USUARIO_INACTIVO');
    });

    it.each([
      ['cliente inactivo', 'clienteInactivo'],
      ['veterinario inactivo', 'vetAInactivo'],
      ['admin de clínica suspendida', 'adminS'],
    ])('%s con password INCORRECTA -> 401 CREDENCIALES_INVALIDAS (no se revela su estado)', async (_nombre, clave) => {
      const res = await login(EMAILS[clave], 'Incorrecta999');

      esperarError(res, 401, 'CREDENCIALES_INVALIDAS');
      expect(res.body.message).toBe((await login('nadie@vet.test', 'Incorrecta999')).body.message);
    });

    it('la reactivación del usuario en la BD vuelve a permitir el login', async () => {
      esperarError(await login(EMAILS.clienteInactivo), 403, 'USUARIO_INACTIVO');

      await db.usuario.updateMany({ where: { id: esc.usuarios.clienteInactivo.id }, data: { activo: true } });

      esperarExito(await login(EMAILS.clienteInactivo));
    });
  });

  describe('validación del body (400 VALIDATION_ERROR, sin consultar la BD)', () => {
    it.each([
      ['password ausente', { email: EMAILS.cliente1 }, 'password'],
      ['email ausente', { password: PASSWORD }, 'email'],
      ['password vacío', { email: EMAILS.cliente1, password: '' }, 'password'],
      ['password de 73 caracteres', { email: EMAILS.cliente1, password: 'a'.repeat(73) }, 'password'],
      ['password que no es texto', { email: EMAILS.cliente1, password: 12345678 }, 'password'],
      ['email con formato inválido', { email: 'no-es-email', password: PASSWORD }, 'email'],
      ['email vacío', { email: '', password: PASSWORD }, 'email'],
      ['email que no es texto', { email: { $ne: null }, password: PASSWORD }, 'email'],
      ['campo extra (rol)', { email: EMAILS.cliente1, password: PASSWORD, rol: 'SUPER_ADMIN' }, 'rol'],
      ['campo extra (clinicaId)', { email: EMAILS.cliente1, password: PASSWORD, clinicaId: 'x' }, 'clinicaId'],
    ])('%s', async (_nombre, body, campo) => {
      const buscar = jest.spyOn(db.usuario, 'findUnique');
      const comparar = jest.spyOn(bcrypt, 'compare');

      const res = await api().post('/api/auth/login').send(body);

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(buscar).not.toHaveBeenCalled();
      expect(comparar).not.toHaveBeenCalled();
    });

    it('body vacío -> 400 con errores de email y password', async () => {
      const error = esperarError(await api().post('/api/auth/login').send({}), 400, 'VALIDATION_ERROR');
      expect(campos(error)).toEqual(expect.arrayContaining(['email', 'password']));
    });

    it('petición sin cuerpo -> 400 VALIDATION_ERROR', async () => {
      esperarError(await api().post('/api/auth/login'), 400, 'VALIDATION_ERROR');
    });

    it('body que es un arreglo -> 400 VALIDATION_ERROR', async () => {
      esperarError(await api().post('/api/auth/login').send([EMAILS.cliente1, PASSWORD]), 400, 'VALIDATION_ERROR');
    });

    it('password de 72 caracteres (límite) pasa la validación: llega a 401 por ser incorrecta, no a 400', async () => {
      esperarError(await login(EMAILS.cliente1, 'a'.repeat(72)), 401, 'CREDENCIALES_INVALIDAS');
    });
  });

  describe('fallos de infraestructura', () => {
    it('error inesperado al buscar el usuario -> 500 ERROR_INTERNO sin detalles', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'findUnique', new Error('conexión rota'));

      const res = await login(EMAILS.cliente1);

      const error = esperarError(res, 500, 'ERROR_INTERNO');
      expect(error.details).toBeUndefined();
      expect(res.text).not.toContain('conexión rota');
    });

    it('BD inalcanzable -> 503 BASE_DE_DATOS_NO_DISPONIBLE', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'findUnique', errorInicializacion());

      esperarError(await login(EMAILS.cliente1), 503, 'BASE_DE_DATOS_NO_DISPONIBLE');
    });
  });

  it('GET /api/auth/login no existe -> 404 RUTA_NO_ENCONTRADA', async () => {
    esperarError(await api().get('/api/auth/login'), 404, 'RUTA_NO_ENCONTRADA');
  });
});

// =============================================================================================
// GET /api/auth/me
// =============================================================================================
describe('GET /api/auth/me', () => {
  const me = (authorization) => {
    const req = api().get('/api/auth/me');
    return authorization === undefined ? req : req.set('Authorization', authorization);
  };

  describe('caso feliz', () => {
    it.each(['superAdmin', 'adminA', 'adminB', 'vetA1', 'vetB1', 'cliente1'])(
      '200 para %s: perfil con rol y clínica tal como están en la BD, sin password',
      async (clave) => {
        const u = esc.usuarios[clave];

        const res = await me(bearer(u));

        const data = esperarExito(res);
        noFiltraPassword(res);
        expect(data).toEqual(vistaUsuario(u));
        expect(Object.keys(data).sort()).toEqual(CLAVES_USUARIO);
      }
    );

    it('el rol y la clínica salen de la BD aunque el token falsifique SUPER_ADMIN y otra clínica', async () => {
      const cliente = esperarExito(
        await me(bearer(esc.usuarios.cliente1, { payload: { rol: 'SUPER_ADMIN', clinicaId: esc.clinicas.B.id } }))
      );
      expect(cliente).toMatchObject({ rol: 'CLIENTE', clinicaId: null, clinica: null });

      const admin = esperarExito(
        await me(bearer(esc.usuarios.adminA, { payload: { rol: 'SUPER_ADMIN', clinicaId: esc.clinicas.B.id } }))
      );
      expect(admin).toMatchObject({ rol: 'ADMIN_CLINICA', clinicaId: esc.clinicas.A.id });
      expect(admin.clinica.slug).toBe('clinica-norte');
    });

    it('un token firmado con expiresIn: null (sin caducidad) sigue siendo válido', async () => {
      esperarExito(await me(bearer(esc.usuarios.adminA, { expiresIn: null })));
    });

    it('los cambios en la BD surten efecto de inmediato aunque el token siga vigente (rol y clínica)', async () => {
      const cabecera = bearer(esc.usuarios.vetA1);
      expect(esperarExito(await me(cabecera))).toMatchObject({ rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id });

      await db.usuario.updateMany({
        where: { id: esc.usuarios.vetA1.id },
        data: { rol: 'ADMIN_CLINICA', clinicaId: esc.clinicas.B.id },
      });

      const actualizado = esperarExito(await me(cabecera));
      expect(actualizado).toMatchObject({ rol: 'ADMIN_CLINICA', clinicaId: esc.clinicas.B.id });
      expect(actualizado.clinica.slug).toBe('clinica-sur');
    });
  });

  describe('sin autenticación válida -> 401 TOKEN_INVALIDO', () => {
    it('sin cabecera Authorization', async () => {
      const res = await me();
      esperarError(res, 401, 'TOKEN_INVALIDO');
      expect(res.body).not.toHaveProperty('data');
    });

    it.each([
      ['esquema distinto de Bearer (Basic)', () => 'Basic dXN1YXJpbzpjbGF2ZQ=='],
      ['esquema en minúsculas (bearer)', () => `bearer ${tokenDe(esc.usuarios.adminA)}`],
      ['token sin esquema', () => tokenDe(esc.usuarios.adminA)],
      ['esquema sin token', () => 'Bearer'],
      ['esquema con token vacío (doble espacio)', () => `Bearer  ${tokenDe(esc.usuarios.adminA)}`],
      ['token basura', () => 'Bearer esto-no-es-un-jwt'],
      ['token con tres segmentos pero ilegibles', () => 'Bearer aaa.bbb.ccc'],
    ])('cabecera mal formada: %s', async (_nombre, cabecera) => {
      esperarError(await me(cabecera()), 401, 'TOKEN_INVALIDO');
    });

    it.each([
      ['firmado con otro secreto', () => bearer(esc.usuarios.adminA, { secret: 'otro-secreto-de-16+-caracteres' })],
      ['expirado', () => `Bearer ${tokenExpirado(esc.usuarios.adminA)}`],
      ['sub que no es un UUID', () => bearer(esc.usuarios.adminA, { payload: { sub: 'no-es-uuid' } })],
      ['sub numérico', () => bearer(esc.usuarios.adminA, { payload: { sub: 12345 } })],
      ['sub vacío', () => bearer(esc.usuarios.adminA, { payload: { sub: '' } })],
      ['sub ausente', () => `Bearer ${jwt.sign({ rol: 'CLIENTE' }, JWT_SECRET(), { algorithm: 'HS256', expiresIn: '1h' })}`],
      [
        'firmado con HS512 (el algoritmo está fijado a HS256)',
        () => `Bearer ${jwt.sign({ sub: esc.usuarios.adminA.id }, JWT_SECRET(), { algorithm: 'HS512', expiresIn: '1h' })}`,
      ],
      [
        'alg "none" sin firma',
        () => `Bearer ${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: esc.usuarios.superAdmin.id })}.`,
      ],
      [
        'payload alterado sin volver a firmar (suplantación de otro usuario)',
        () => {
          const [cabecera, , firma] = tokenDe(esc.usuarios.cliente1).split('.');
          const falso = base64url({ sub: esc.usuarios.superAdmin.id, rol: 'SUPER_ADMIN', clinicaId: null });
          return `Bearer ${cabecera}.${falso}.${firma}`;
        },
      ],
    ])('token inválido: %s', async (_nombre, cabecera) => {
      const res = await me(cabecera());
      esperarError(res, 401, 'TOKEN_INVALIDO');
      expect(res.body).not.toHaveProperty('data');
    });

    it('no se consulta la BD cuando el token ya es inválido', async () => {
      const buscar = jest.spyOn(db.usuario, 'findUnique');

      await me(bearer(esc.usuarios.adminA, { secret: 'otro-secreto-de-16+-caracteres' }));

      expect(buscar).not.toHaveBeenCalled();
    });
  });

  describe('estado del usuario en la BD', () => {
    it.each([
      ['cliente inactivo', 'clienteInactivo'],
      ['veterinario inactivo', 'vetAInactivo'],
    ])('%s con token válido -> 401 USUARIO_INACTIVO', async (_nombre, clave) => {
      esperarError(await me(bearer(esc.usuarios[clave])), 401, 'USUARIO_INACTIVO');
    });

    it('usuario que ya no existe (sub UUID válido sin fila) -> 401 USUARIO_INACTIVO', async () => {
      const fantasma = { id: crypto.randomUUID(), rol: 'CLIENTE', clinicaId: null };

      esperarError(await me(bearer(fantasma)), 401, 'USUARIO_INACTIVO');
    });

    it('admin de clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
      esperarError(await me(bearer(esc.usuarios.adminS)), 403, 'CLINICA_SUSPENDIDA');
    });

    it('usuario inactivo de una clínica suspendida: gana USUARIO_INACTIVO (401)', async () => {
      const u = crearUsuario(db, 'VETERINARIO', { clinicaId: esc.clinicas.S.id, activo: false });

      esperarError(await me(bearer(u)), 401, 'USUARIO_INACTIVO');
    });

    it('desactivar al usuario DESPUÉS de emitir el token revoca el acceso de inmediato', async () => {
      const { token } = esperarExito(
        await api().post('/api/auth/login').send({ email: EMAILS.vetA1, password: PASSWORD })
      );
      esperarExito(await me(`Bearer ${token}`));

      await db.usuario.updateMany({ where: { id: esc.usuarios.vetA1.id }, data: { activo: false } });

      esperarError(await me(`Bearer ${token}`), 401, 'USUARIO_INACTIVO');
    });

    it('suspender la clínica DESPUÉS de emitir el token corta el acceso del personal; los clientes siguen', async () => {
      const { token } = esperarExito(
        await api().post('/api/auth/login').send({ email: EMAILS.adminA, password: PASSWORD })
      );
      const tokenCliente = bearer(esc.usuarios.cliente1);
      esperarExito(await me(`Bearer ${token}`));

      await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { estado: 'SUSPENDIDA' } });

      esperarError(await me(`Bearer ${token}`), 403, 'CLINICA_SUSPENDIDA');
      esperarExito(await me(tokenCliente)); // el cliente es global: no depende de ninguna clínica
    });

    it('carrera: el usuario desaparece entre la autenticación y la lectura del perfil -> 401 USUARIO_INACTIVO', async () => {
      const real = db.usuario.findUnique;
      const espia = jest
        .spyOn(db.usuario, 'findUnique')
        .mockImplementationOnce(real) // authenticate lo encuentra...
        .mockResolvedValueOnce(null); // ...pero cuando auth.service.me() lo recarga ya no está

      const res = await me(bearer(esc.usuarios.cliente1));

      esperarError(res, 401, 'USUARIO_INACTIVO');
      expect(espia).toHaveBeenCalledTimes(2);
    });
  });

  describe('fallos de infraestructura', () => {
    it('BD inalcanzable al autenticar -> 503 BASE_DE_DATOS_NO_DISPONIBLE', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'findUnique', errorInicializacion());

      esperarError(await me(bearer(esc.usuarios.adminA)), 503, 'BASE_DE_DATOS_NO_DISPONIBLE');
    });

    it('error inesperado al recargar el perfil (2.ª consulta) -> 500 ERROR_INTERNO', async () => {
      silenciarConsola();
      const real = db.usuario.findUnique;
      jest
        .spyOn(db.usuario, 'findUnique')
        .mockImplementationOnce(real)
        .mockRejectedValueOnce(new Error('boom'));

      esperarError(await me(bearer(esc.usuarios.adminA)), 500, 'ERROR_INTERNO');
    });
  });

  it.each(['post', 'put', 'delete'])('%s /api/auth/me no existe -> 404 RUTA_NO_ENCONTRADA', async (metodo) => {
    esperarError(await api()[metodo]('/api/auth/me').set('Authorization', bearer(esc.usuarios.adminA)), 404, 'RUTA_NO_ENCONTRADA');
  });
});
