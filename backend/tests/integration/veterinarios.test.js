jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del módulo VETERINARIOS (equipo de la clínica, solo ADMIN_CLINICA) sobre la app
// completa con el Prisma falso en memoria. Además del contrato HTTP se verifica SIEMPRE el estado
// de la BD falsa: el rol es siempre VETERINARIO, la clínica sale del JWT, lo ajeno queda intacto y
// nunca se expone ni se pierde el password.

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const { crearClinica, crearUsuario, crearCita, PASSWORD } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const { congelarReloj, restaurarReloj } = require('../helpers/reloj');

let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

// --- utilidades locales -------------------------------------------------------------------

const RUTA = '/api/veterinarios';
const CAMPOS_VETERINARIO = [
  'activo',
  'clinicaId',
  'createdAt',
  'email',
  'id',
  'nombre',
  'rol',
  'telefono',
  'updatedAt',
];

const NUEVO = Object.freeze({ nombre: 'Dra. Nueva', email: 'nueva.vet@vet.test', password: 'Clave12345' });
const REEMPLAZO = Object.freeze({ nombre: 'Nombre Editado', email: 'editado@vet.test' });

/** `quien`: undefined (sin Authorization), un string (cabecera cruda) o un usuario del escenario. */
function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (typeof quien === 'string') req = req.set('Authorization', quien);
  else if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const usuarios = () => db.$tabla('usuario');
const filaDe = (id) => usuarios().find((u) => u.id === id);
const campos = (error) => error.details.map((d) => d.campo);
const idInexistente = () => crypto.randomUUID();
const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});
const iniciarSesion = (email, password) => api().post('/api/auth/login').send({ email, password });

/** Cita directa en la clínica A con el veterinario dado. */
function citaDe(vet, estado, over = {}) {
  return crearCita(db, {
    clinicaId: vet.clinicaId,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: vet.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: '2031-03-10T15:00:00.000Z',
    estado,
    ...over,
  });
}

// =============================================================================================
// LECTURA
// =============================================================================================
describe('GET /api/veterinarios (listado)', () => {
  it('admin de A: solo los veterinarios de A (activos e inactivos), por nombre, con meta.total y sin password', async () => {
    const res = await pedir('GET', RUTA, esc.usuarios.adminA);

    const data = esperarExito(res);
    noFiltraPassword(res);
    expect(data.map((v) => v.nombre)).toEqual(['Vet A Inactivo', 'Vet A1', 'Vet A2']);
    expect(res.body.message).toBe('Veterinarios obtenidos');
    expect(res.body.meta).toEqual({ total: 3 });
    expect(data.map((v) => v.activo)).toEqual([false, true, true]);
    expect(data.every((v) => v.rol === 'VETERINARIO' && v.clinicaId === esc.clinicas.A.id)).toBe(true);
  });

  it('no incluye administradores ni clientes ni veterinarios de otras clínicas', async () => {
    const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));

    const ids = data.map((v) => v.id);
    expect(ids).not.toContain(esc.usuarios.adminA.id);
    expect(ids).not.toContain(esc.usuarios.vetB1.id);
    expect(ids).not.toContain(esc.usuarios.cliente1.id);
  });

  it('cada veterinario trae exactamente los 9 campos con los valores de la BD', async () => {
    const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));

    const vet = data.find((v) => v.id === esc.usuarios.vetA1.id);
    expect(Object.keys(vet).sort()).toEqual(CAMPOS_VETERINARIO);
    expect(vet).toEqual({
      id: esc.usuarios.vetA1.id,
      nombre: 'Vet A1',
      email: EMAILS.vetA1,
      telefono: null,
      rol: 'VETERINARIO',
      clinicaId: esc.clinicas.A.id,
      activo: true,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
  });

  it('el orden es por nombre, no por inserción', async () => {
    crearUsuario(db, 'VETERINARIO', { clinicaId: esc.clinicas.A.id, nombre: 'Zeta' });
    crearUsuario(db, 'VETERINARIO', { clinicaId: esc.clinicas.A.id, nombre: 'Alfa' });

    const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));

    expect(data.map((v) => v.nombre)).toEqual(['Alfa', 'Vet A Inactivo', 'Vet A1', 'Vet A2', 'Zeta']);
  });

  it('admin de B ve únicamente a los de B', async () => {
    const res = await pedir('GET', RUTA, esc.usuarios.adminB);

    expect(esperarExito(res).map((v) => v.id)).toEqual([esc.usuarios.vetB1.id]);
    expect(res.body.meta).toEqual({ total: 1 });
  });

  it('una clínica sin veterinarios recibe una lista vacía con total 0', async () => {
    const C = crearClinica(db);
    const adminC = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: C.id });

    const res = await pedir('GET', RUTA, adminC);

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta).toEqual({ total: 0 });
  });

  it('un ?clinicaId ajeno en la query NO cambia de clínica', async () => {
    const data = esperarExito(await pedir('GET', `${RUTA}?clinicaId=${esc.clinicas.B.id}`, esc.usuarios.adminA));

    expect(data.every((v) => v.clinicaId === esc.clinicas.A.id)).toBe(true);
  });
});

describe('GET /api/veterinarios/:id (detalle)', () => {
  it('200: devuelve el veterinario de la clínica sin password', async () => {
    const res = await pedir('GET', `${RUTA}/${esc.usuarios.vetA1.id}`, esc.usuarios.adminA);

    const data = esperarExito(res);
    noFiltraPassword(res);
    expect(res.body.message).toBe('Veterinario obtenido');
    expect(Object.keys(data).sort()).toEqual(CAMPOS_VETERINARIO);
    expect(data).toMatchObject({ id: esc.usuarios.vetA1.id, nombre: 'Vet A1', rol: 'VETERINARIO' });
  });

  it('también devuelve a un veterinario inactivo', async () => {
    const data = esperarExito(await pedir('GET', `${RUTA}/${esc.usuarios.vetAInactivo.id}`, esc.usuarios.adminA));

    expect(data.activo).toBe(false);
  });

  it.each([
    ['un veterinario de otra clínica', () => esc.usuarios.vetB1.id],
    ['un administrador de su propia clínica', () => esc.usuarios.adminA.id],
    ['un cliente', () => esc.usuarios.cliente1.id],
    ['un id inexistente', () => idInexistente()],
  ])('%s -> 404 VETERINARIO_NO_ENCONTRADO (nunca 403)', async (_nombre, id) => {
    const res = await pedir('GET', `${RUTA}/${id()}`, esc.usuarios.adminA);

    esperarError(res, 404, 'VETERINARIO_NO_ENCONTRADO');
    expect(res.body).not.toHaveProperty('data');
  });

  it('id que no es UUID -> 400 VALIDATION_ERROR sobre el campo id', async () => {
    const error = esperarError(await pedir('GET', `${RUTA}/no-es-uuid`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(['id']);
  });
});

// =============================================================================================
// ALTA
// =============================================================================================
describe('POST /api/veterinarios (alta)', () => {
  it('201: crea un VETERINARIO activo de la clínica del admin, sin exponer el password', async () => {
    const antes = usuarios().length;

    const res = await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVO, telefono: ' 987654321 ' });

    const data = esperarExito(res, 201);
    noFiltraPassword(res);
    expect(res.body.message).toBe('Veterinario creado');
    expect(Object.keys(data).sort()).toEqual(CAMPOS_VETERINARIO);
    expect(data).toMatchObject({
      nombre: 'Dra. Nueva',
      email: 'nueva.vet@vet.test',
      telefono: '987654321',
      rol: 'VETERINARIO',
      clinicaId: esc.clinicas.A.id,
      activo: true,
    });
    expect(usuarios()).toHaveLength(antes + 1);
    const fila = filaDe(data.id);
    expect(fila).toMatchObject({ rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id, activo: true, telefono: '987654321' });
  });

  it('guarda el password hasheado con bcrypt (nunca en claro)', async () => {
    const data = esperarExito(await pedir('POST', RUTA, esc.usuarios.adminA, NUEVO), 201);

    const { password } = filaDe(data.id);
    expect(password).not.toBe(NUEVO.password);
    expect(password).toMatch(/^\$2[aby]\$/);
    expect(await bcrypt.compare(NUEVO.password, password)).toBe(true);
  });

  it('el veterinario creado puede iniciar sesión y su token lo identifica como VETERINARIO de la clínica', async () => {
    const data = esperarExito(await pedir('POST', RUTA, esc.usuarios.adminA, NUEVO), 201);

    const login = esperarExito(await iniciarSesion(NUEVO.email, NUEVO.password));

    expect(login.usuario).toMatchObject({ id: data.id, rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id });
    expect(login.usuario.clinica.id).toBe(esc.clinicas.A.id);
  });

  it('aparece en el catálogo público de veterinarios de la clínica y en el listado del admin', async () => {
    const data = esperarExito(await pedir('POST', RUTA, esc.usuarios.adminA, NUEVO), 201);

    const publico = esperarExito(await api().get(`/api/public/clinicas/${esc.clinicas.A.id}/veterinarios`));
    expect(publico.map((v) => v.id)).toContain(data.id);
    const lista = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));
    expect(lista.map((v) => v.id)).toContain(data.id);
  });

  it('normaliza el email (recorta y pasa a minúsculas) y recorta el nombre', async () => {
    const data = esperarExito(
      await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVO, nombre: '  Dra. Nueva  ', email: '  NUEVA.Vet@VET.test ' }),
      201
    );

    expect(data).toMatchObject({ nombre: 'Dra. Nueva', email: 'nueva.vet@vet.test' });
  });

  it('el teléfono omitido o null queda null', async () => {
    const a = esperarExito(await pedir('POST', RUTA, esc.usuarios.adminA, NUEVO), 201);
    const b = esperarExito(
      await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVO, email: 'otra@vet.test', telefono: null }),
      201
    );

    expect(a.telefono).toBeNull();
    expect(b.telefono).toBeNull();
    expect(filaDe(a.id).telefono).toBeNull();
    expect(filaDe(b.id).telefono).toBeNull();
  });

  it('el admin de B crea en B: el veterinario nunca queda en la clínica de A', async () => {
    const data = esperarExito(await pedir('POST', RUTA, esc.usuarios.adminB, NUEVO), 201);

    expect(data.clinicaId).toBe(esc.clinicas.B.id);
    const deA = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));
    expect(deA.map((v) => v.id)).not.toContain(data.id);
  });

  describe('validación (400 VALIDATION_ERROR y la BD no cambia)', () => {
    it.each([
      ['rol en el body', { rol: 'ADMIN_CLINICA' }, 'rol'],
      ['clinicaId en el body', { clinicaId: '00000000-0000-4000-8000-000000000001' }, 'clinicaId'],
      ['activo en el body', { activo: false }, 'activo'],
      ['email inválido', { email: 'no-es-email' }, 'email'],
      ['contraseña de 7 caracteres', { password: '1234567' }, 'password'],
      ['contraseña de 73 caracteres', { password: 'a'.repeat(73) }, 'password'],
      ['nombre de 1 carácter', { nombre: 'A' }, 'nombre'],
      ['nombre de 101 caracteres', { nombre: 'A'.repeat(101) }, 'nombre'],
      ['teléfono de 5 caracteres', { telefono: '12345' }, 'telefono'],
      ['teléfono de 31 caracteres', { telefono: '1'.repeat(31) }, 'telefono'],
    ])('%s', async (_nombre, extra, campo) => {
      const antes = usuarios();

      const error = esperarError(
        await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVO, ...extra }),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toContain(campo);
      expect(usuarios()).toEqual(antes);
    });

    it.each(['nombre', 'email', 'password'])('falta el campo obligatorio %s', async (campo) => {
      const cuerpo = { ...NUEVO };
      delete cuerpo[campo];

      const error = esperarError(await pedir('POST', RUTA, esc.usuarios.adminA, cuerpo), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual([campo]);
    });

    it('contraseña de exactamente 8 y 72 caracteres es válida', async () => {
      esperarExito(await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVO, password: '12345678' }), 201);
      esperarExito(
        await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVO, email: 'largo@vet.test', password: 'a'.repeat(72) }),
        201
      );
    });
  });

  describe('email duplicado (409 EMAIL_DUPLICADO)', () => {
    it.each([
      ['el de otro veterinario de su clínica', EMAILS.vetA1],
      ['el de un veterinario de otra clínica (el email es único global)', EMAILS.vetB1],
      ['el de un cliente', EMAILS.cliente1],
      ['el mismo en mayúsculas', EMAILS.vetA1.toUpperCase()],
    ])('%s', async (_nombre, email) => {
      const antes = usuarios();

      const res = await pedir('POST', RUTA, esc.usuarios.adminA, { ...NUEVO, email });

      esperarError(res, 409, 'EMAIL_DUPLICADO');
      expect(usuarios()).toEqual(antes);
    });

    it('P2002 simulado en el create (carrera entre dos altas) -> 409 EMAIL_DUPLICADO', async () => {
      db.$failNext('usuario', 'create', errorPrisma('P2002', { target: ['email'] }));
      const antes = usuarios();

      esperarError(await pedir('POST', RUTA, esc.usuarios.adminA, NUEVO), 409, 'EMAIL_DUPLICADO');

      expect(usuarios()).toEqual(antes);
    });

    it('otro error del create -> 500 ERROR_INTERNO sin filtrar el stack', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'create', new Error('disco lleno'));
      const antes = usuarios();

      const res = await pedir('POST', RUTA, esc.usuarios.adminA, NUEVO);

      esperarError(res, 500, 'ERROR_INTERNO');
      expect(usuarios()).toEqual(antes);
    });
  });
});

// =============================================================================================
// EDICIÓN (PUT = reemplazo)
// =============================================================================================
describe('PUT /api/veterinarios/:id (reemplazo)', () => {
  const url = (id) => `${RUTA}/${id}`;

  it('200: reemplaza nombre y email; telefono omitido -> null; no toca rol, clínica, activo ni password', async () => {
    const vet = esc.usuarios.vetA1;
    await db.usuario.updateMany({ where: { id: vet.id }, data: { telefono: '999888777' } });
    const antes = filaDe(vet.id);

    const res = await pedir('PUT', url(vet.id), esc.usuarios.adminA, REEMPLAZO);

    const data = esperarExito(res);
    noFiltraPassword(res);
    expect(res.body.message).toBe('Veterinario actualizado');
    expect(Object.keys(data).sort()).toEqual(CAMPOS_VETERINARIO);
    expect(data).toMatchObject({ id: vet.id, nombre: 'Nombre Editado', email: 'editado@vet.test', telefono: null });
    const fila = filaDe(vet.id);
    expect(fila).toMatchObject({
      nombre: 'Nombre Editado',
      email: 'editado@vet.test',
      telefono: null,
      rol: 'VETERINARIO',
      clinicaId: esc.clinicas.A.id,
      activo: true,
    });
    expect(fila.password).toBe(antes.password); // sin password en el body no cambia
    expect(await bcrypt.compare(PASSWORD, fila.password)).toBe(true);
  });

  it('con telefono lo guarda recortado; con null lo borra', async () => {
    const vet = esc.usuarios.vetA1;

    const conTelefono = esperarExito(
      await pedir('PUT', url(vet.id), esc.usuarios.adminA, { ...REEMPLAZO, telefono: ' 987654321 ' })
    );
    expect(conTelefono.telefono).toBe('987654321');
    expect(filaDe(vet.id).telefono).toBe('987654321');

    const sinTelefono = esperarExito(
      await pedir('PUT', url(vet.id), esc.usuarios.adminA, { ...REEMPLAZO, telefono: null })
    );
    expect(sinTelefono.telefono).toBeNull();
    expect(filaDe(vet.id).telefono).toBeNull();
  });

  it('conservar su propio email no es un duplicado', async () => {
    const vet = esc.usuarios.vetA1;

    const data = esperarExito(
      await pedir('PUT', url(vet.id), esc.usuarios.adminA, { nombre: 'Solo el nombre', email: EMAILS.vetA1.toUpperCase() })
    );

    expect(data).toMatchObject({ nombre: 'Solo el nombre', email: EMAILS.vetA1 });
  });

  it('con password restablece la contraseña: el login nuevo funciona y el antiguo da 401', async () => {
    const vet = esc.usuarios.vetA1;

    const res = await pedir('PUT', url(vet.id), esc.usuarios.adminA, { ...REEMPLAZO, password: 'Restablecida1' });

    noFiltraPassword(res);
    esperarExito(res);
    expect(filaDe(vet.id).password).not.toBe(vet.password);
    esperarExito(await iniciarSesion('editado@vet.test', 'Restablecida1'));
    esperarError(await iniciarSesion('editado@vet.test', PASSWORD), 401, 'CREDENCIALES_INVALIDAS');
  });

  it('sin password el veterinario sigue entrando con la contraseña de siempre', async () => {
    const vet = esc.usuarios.vetA1;

    esperarExito(await pedir('PUT', url(vet.id), esc.usuarios.adminA, REEMPLAZO));

    esperarExito(await iniciarSesion('editado@vet.test', PASSWORD));
  });

  it('puede editar a un veterinario inactivo sin reactivarlo', async () => {
    const vet = esc.usuarios.vetAInactivo;

    const data = esperarExito(await pedir('PUT', url(vet.id), esc.usuarios.adminA, REEMPLAZO));

    expect(data.activo).toBe(false);
    expect(filaDe(vet.id).activo).toBe(false);
  });

  describe('aislamiento: 404 VETERINARIO_NO_ENCONTRADO y la tabla queda intacta', () => {
    it.each([
      ['un veterinario de otra clínica (adminA sobre vetB1)', () => esc.usuarios.adminA, () => esc.usuarios.vetB1.id],
      ['un veterinario de A visto por el admin de B', () => esc.usuarios.adminB, () => esc.usuarios.vetA1.id],
      ['el id de un administrador', () => esc.usuarios.adminA, () => esc.usuarios.adminA.id],
      ['el id de un cliente', () => esc.usuarios.adminA, () => esc.usuarios.cliente1.id],
      ['un id inexistente', () => esc.usuarios.adminA, () => idInexistente()],
    ])('%s', async (_nombre, quien, id) => {
      const antes = usuarios();

      const res = await pedir('PUT', url(id()), quien(), { ...REEMPLAZO, password: 'Restablecida1' });

      esperarError(res, 404, 'VETERINARIO_NO_ENCONTRADO');
      expect(usuarios()).toEqual(antes);
    });

    it('el 404 gana al 409: editar a un ajeno con un email duplicado sigue siendo 404', async () => {
      const antes = usuarios();

      const res = await pedir('PUT', url(esc.usuarios.vetB1.id), esc.usuarios.adminA, {
        nombre: 'X Y',
        email: EMAILS.vetA1,
      });

      esperarError(res, 404, 'VETERINARIO_NO_ENCONTRADO');
      expect(usuarios()).toEqual(antes);
    });
  });

  describe('validación (400) y duplicados (409): la BD no cambia', () => {
    it.each([
      ['rol en el body', { rol: 'ADMIN_CLINICA' }, 'rol'],
      ['clinicaId en el body', { clinicaId: '00000000-0000-4000-8000-000000000001' }, 'clinicaId'],
      ['activo en el body', { activo: false }, 'activo'],
      ['email inválido', { email: 'no-es-email' }, 'email'],
      ['password de 7 caracteres', { password: '1234567' }, 'password'],
      ['nombre de 1 carácter', { nombre: 'A' }, 'nombre'],
      ['teléfono de 5 caracteres', { telefono: '12345' }, 'telefono'],
    ])('%s -> 400', async (_nombre, extra, campo) => {
      const antes = usuarios();

      const error = esperarError(
        await pedir('PUT', url(esc.usuarios.vetA1.id), esc.usuarios.adminA, { ...REEMPLAZO, ...extra }),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toContain(campo);
      expect(usuarios()).toEqual(antes);
    });

    it.each(['nombre', 'email'])('falta el campo obligatorio %s -> 400', async (campo) => {
      const cuerpo = { ...REEMPLAZO };
      delete cuerpo[campo];

      const error = esperarError(
        await pedir('PUT', url(esc.usuarios.vetA1.id), esc.usuarios.adminA, cuerpo),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toEqual([campo]);
    });

    it('id que no es UUID -> 400 sobre el campo id', async () => {
      const error = esperarError(
        await pedir('PUT', `${RUTA}/no-es-uuid`, esc.usuarios.adminA, REEMPLAZO),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toEqual(['id']);
    });

    it.each([
      ['el de otro veterinario de su clínica', EMAILS.vetA2],
      ['el de una clínica ajena', EMAILS.vetB1],
      ['el de un cliente', EMAILS.cliente1],
      ['el de otro veterinario en mayúsculas', EMAILS.vetA2.toUpperCase()],
    ])('email duplicado (%s) -> 409 EMAIL_DUPLICADO', async (_nombre, email) => {
      const antes = usuarios();

      const res = await pedir('PUT', url(esc.usuarios.vetA1.id), esc.usuarios.adminA, { ...REEMPLAZO, email });

      esperarError(res, 409, 'EMAIL_DUPLICADO');
      expect(usuarios()).toEqual(antes);
    });

    it('P2002 simulado en el updateMany (carrera) -> 409 EMAIL_DUPLICADO', async () => {
      db.$failNext('usuario', 'updateMany', errorPrisma('P2002', { target: ['email'] }));
      const antes = usuarios();

      esperarError(await pedir('PUT', url(esc.usuarios.vetA1.id), esc.usuarios.adminA, REEMPLAZO), 409, 'EMAIL_DUPLICADO');

      expect(usuarios()).toEqual(antes);
    });

    it('otro error del updateMany -> 500 ERROR_INTERNO', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'updateMany', new Error('boom'));
      const antes = usuarios();

      esperarError(await pedir('PUT', url(esc.usuarios.vetA1.id), esc.usuarios.adminA, REEMPLAZO), 500, 'ERROR_INTERNO');

      expect(usuarios()).toEqual(antes);
    });

    it('si el updateMany no encuentra la fila (borrada entre la lectura y la escritura) -> 404', async () => {
      jest.spyOn(db.usuario, 'updateMany').mockResolvedValueOnce({ count: 0 });

      esperarError(
        await pedir('PUT', url(esc.usuarios.vetA1.id), esc.usuarios.adminA, REEMPLAZO),
        404,
        'VETERINARIO_NO_ENCONTRADO'
      );
    });
  });

  it('la escritura lleva clinicaId y rol en el where (segunda barrera)', async () => {
    const actualizar = jest.spyOn(db.usuario, 'updateMany');

    esperarExito(await pedir('PUT', url(esc.usuarios.vetA1.id), esc.usuarios.adminA, REEMPLAZO));

    expect(actualizar).toHaveBeenCalledTimes(1);
    expect(actualizar.mock.calls[0][0].where).toEqual({
      id: esc.usuarios.vetA1.id,
      clinicaId: esc.clinicas.A.id,
      rol: 'VETERINARIO',
    });
  });
});

// =============================================================================================
// BAJA LÓGICA / REACTIVACIÓN
// =============================================================================================
describe('PATCH /api/veterinarios/:id/estado', () => {
  const estado = (id) => `${RUTA}/${id}/estado`;

  describe('desactivar', () => {
    it('200 sin citas: activo=false, mensaje «Veterinario desactivado», el resto de la fila intacto', async () => {
      const vet = esc.usuarios.vetA1;

      const res = await pedir('PATCH', estado(vet.id), esc.usuarios.adminA, { activo: false });

      const data = esperarExito(res);
      noFiltraPassword(res);
      expect(res.body.message).toBe('Veterinario desactivado');
      expect(data).toMatchObject({ id: vet.id, activo: false, nombre: 'Vet A1' });
      expect(Object.keys(data).sort()).toEqual(CAMPOS_VETERINARIO);
      const fila = filaDe(vet.id);
      expect(fila).toMatchObject({ activo: false, email: EMAILS.vetA1, rol: 'VETERINARIO', clinicaId: esc.clinicas.A.id });
      expect(fila.password).toBe(vet.password);
    });

    it.each(['PENDIENTE', 'CONFIRMADA', 'EN_CURSO'])(
      'con una cita %s -> 409 VETERINARIO_CON_CITAS_PENDIENTES con details.citasPendientes y sigue activo',
      async (estadoCita) => {
        const vet = esc.usuarios.vetA1;
        citaDe(vet, estadoCita);

        const res = await pedir('PATCH', estado(vet.id), esc.usuarios.adminA, { activo: false });

        const error = esperarError(res, 409, 'VETERINARIO_CON_CITAS_PENDIENTES');
        expect(error.details).toEqual({ citasPendientes: 1 });
        expect(filaDe(vet.id).activo).toBe(true);
      }
    );

    it('cuenta TODAS las citas bloqueantes, de cualquier fecha, y no las demás', async () => {
      const vet = esc.usuarios.vetA1;
      citaDe(vet, 'PENDIENTE', { fechaHora: '2031-03-10T15:00:00.000Z' });
      citaDe(vet, 'CONFIRMADA', { fechaHora: '2031-03-11T15:00:00.000Z' });
      citaDe(vet, 'EN_CURSO', { fechaHora: '2020-01-01T15:00:00.000Z' }); // pasada: sigue bloqueando
      citaDe(vet, 'COMPLETADA', { fechaHora: '2031-03-12T15:00:00.000Z' });
      citaDe(vet, 'CANCELADA', { fechaHora: '2031-03-13T15:00:00.000Z' });
      citaDe(vet, 'NO_ASISTIO', { fechaHora: '2031-03-14T15:00:00.000Z' });

      const error = esperarError(
        await pedir('PATCH', estado(vet.id), esc.usuarios.adminA, { activo: false }),
        409,
        'VETERINARIO_CON_CITAS_PENDIENTES'
      );

      expect(error.details).toEqual({ citasPendientes: 3 });
      expect(filaDe(vet.id).activo).toBe(true);
    });

    it('las citas de OTRO veterinario no bloquean', async () => {
      citaDe(esc.usuarios.vetA2, 'PENDIENTE');

      esperarExito(await pedir('PATCH', estado(esc.usuarios.vetA1.id), esc.usuarios.adminA, { activo: false }));

      expect(filaDe(esc.usuarios.vetA1.id).activo).toBe(false);
      expect(filaDe(esc.usuarios.vetA2.id).activo).toBe(true);
    });

    it.each(['COMPLETADA', 'CANCELADA', 'NO_ASISTIO'])(
      'con solo citas %s se puede desactivar; luego el vet recibe 401 con su token y 403 en el login',
      async (estadoCita) => {
        const vet = esc.usuarios.vetA1;
        citaDe(vet, estadoCita);
        const token = bearer(vet);

        esperarExito(await pedir('PATCH', estado(vet.id), esc.usuarios.adminA, { activo: false }));

        expect(filaDe(vet.id).activo).toBe(false);
        esperarError(await pedir('GET', '/api/servicios', token), 401, 'USUARIO_INACTIVO');
        esperarError(await iniciarSesion(EMAILS.vetA1, PASSWORD), 403, 'USUARIO_INACTIVO');
      }
    );

    it('el catálogo público deja de listarlo', async () => {
      esperarExito(await pedir('PATCH', estado(esc.usuarios.vetA1.id), esc.usuarios.adminA, { activo: false }));

      const publico = esperarExito(await api().get(`/api/public/clinicas/${esc.clinicas.A.id}/veterinarios`));
      expect(publico.map((v) => v.id)).not.toContain(esc.usuarios.vetA1.id);
    });

    it('la cuenta de citas filtra por veterinarioId y clinicaId y por los estados bloqueantes', async () => {
      const contar = jest.spyOn(db.cita, 'count');

      esperarExito(await pedir('PATCH', estado(esc.usuarios.vetA1.id), esc.usuarios.adminA, { activo: false }));

      expect(contar).toHaveBeenCalledTimes(1);
      expect(contar.mock.calls[0][0].where).toEqual({
        veterinarioId: esc.usuarios.vetA1.id,
        clinicaId: esc.clinicas.A.id,
        estado: { in: ['PENDIENTE', 'CONFIRMADA', 'EN_CURSO'] },
      });
    });
  });

  describe('activar y repetir estado', () => {
    it('200: reactiva a un inactivo («Veterinario activado») y vuelve a poder iniciar sesión', async () => {
      const vet = esc.usuarios.vetAInactivo;

      const res = await pedir('PATCH', estado(vet.id), esc.usuarios.adminA, { activo: true });

      expect(esperarExito(res)).toMatchObject({ id: vet.id, activo: true });
      expect(res.body.message).toBe('Veterinario activado');
      expect(filaDe(vet.id).activo).toBe(true);
      esperarExito(await iniciarSesion(EMAILS.vetAInactivo, PASSWORD));
    });

    it('activar no consulta citas ni exige condiciones', async () => {
      const contar = jest.spyOn(db.cita, 'count');

      esperarExito(await pedir('PATCH', estado(esc.usuarios.vetAInactivo.id), esc.usuarios.adminA, { activo: true }));

      expect(contar).not.toHaveBeenCalled();
    });

    it('repetir el mismo estado es 200 (activar a un activo / desactivar a un inactivo)', async () => {
      const activo = esperarExito(await pedir('PATCH', estado(esc.usuarios.vetA1.id), esc.usuarios.adminA, { activo: true }));
      const inactivo = esperarExito(
        await pedir('PATCH', estado(esc.usuarios.vetAInactivo.id), esc.usuarios.adminA, { activo: false })
      );

      expect(activo.activo).toBe(true);
      expect(inactivo.activo).toBe(false);
      expect(filaDe(esc.usuarios.vetA1.id).activo).toBe(true);
      expect(filaDe(esc.usuarios.vetAInactivo.id).activo).toBe(false);
    });

    it('desactivar y reactivar en secuencia deja la fila como estaba', async () => {
      const vet = esc.usuarios.vetA1;

      esperarExito(await pedir('PATCH', estado(vet.id), esc.usuarios.adminA, { activo: false }));
      esperarExito(await pedir('PATCH', estado(vet.id), esc.usuarios.adminA, { activo: true }));

      expect(filaDe(vet.id)).toMatchObject({ activo: true, nombre: vet.nombre, email: vet.email, password: vet.password });
    });
  });

  describe('aislamiento y validación', () => {
    it.each([
      ['un veterinario de otra clínica', () => esc.usuarios.adminA, () => esc.usuarios.vetB1.id],
      ['un veterinario de A visto por el admin de B', () => esc.usuarios.adminB, () => esc.usuarios.vetA1.id],
      ['el id de un administrador', () => esc.usuarios.adminA, () => esc.usuarios.adminA.id],
      ['el id de un cliente', () => esc.usuarios.adminA, () => esc.usuarios.cliente1.id],
      ['un id inexistente', () => esc.usuarios.adminA, () => idInexistente()],
    ])('%s -> 404 VETERINARIO_NO_ENCONTRADO y la tabla queda intacta', async (_nombre, quien, id) => {
      const antes = usuarios();

      esperarError(
        await pedir('PATCH', estado(id()), quien(), { activo: false }),
        404,
        'VETERINARIO_NO_ENCONTRADO'
      );

      expect(usuarios()).toEqual(antes);
    });

    it('un administrador de A no puede desactivarse a sí mismo por esta ruta (no es VETERINARIO)', async () => {
      esperarError(
        await pedir('PATCH', estado(esc.usuarios.adminA.id), esc.usuarios.adminA, { activo: false }),
        404,
        'VETERINARIO_NO_ENCONTRADO'
      );

      expect(filaDe(esc.usuarios.adminA.id).activo).toBe(true);
    });

    it.each([
      ['activo como texto', { activo: 'false' }],
      ['activo como número', { activo: 0 }],
      ['sin activo', {}],
      ['campos extra', { activo: true, rol: 'ADMIN_CLINICA' }],
    ])('cuerpo inválido (%s) -> 400 VALIDATION_ERROR', async (_nombre, cuerpo) => {
      const antes = usuarios();

      esperarError(await pedir('PATCH', estado(esc.usuarios.vetA1.id), esc.usuarios.adminA, cuerpo), 400, 'VALIDATION_ERROR');

      expect(usuarios()).toEqual(antes);
    });

    it('id que no es UUID -> 400 sobre el campo id', async () => {
      const error = esperarError(
        await pedir('PATCH', estado('no-es-uuid'), esc.usuarios.adminA, { activo: false }),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toEqual(['id']);
    });

    it('si el updateMany no encuentra la fila (borrada entre la lectura y la escritura) -> 404', async () => {
      jest.spyOn(db.usuario, 'updateMany').mockResolvedValueOnce({ count: 0 });

      esperarError(
        await pedir('PATCH', estado(esc.usuarios.vetA1.id), esc.usuarios.adminA, { activo: false }),
        404,
        'VETERINARIO_NO_ENCONTRADO'
      );
    });

    it('la escritura lleva clinicaId y rol en el where (segunda barrera)', async () => {
      const actualizar = jest.spyOn(db.usuario, 'updateMany');

      esperarExito(await pedir('PATCH', estado(esc.usuarios.vetA1.id), esc.usuarios.adminA, { activo: false }));

      expect(actualizar.mock.calls[0][0].where).toEqual({
        id: esc.usuarios.vetA1.id,
        clinicaId: esc.clinicas.A.id,
        rol: 'VETERINARIO',
      });
    });
  });
});

// =============================================================================================
// CONTROL DE ACCESO (las 5 rutas)
// =============================================================================================
describe('control de acceso', () => {
  const RUTAS = [
    ['GET', () => RUTA, undefined],
    ['POST', () => RUTA, NUEVO],
    ['GET', () => `${RUTA}/${esc.usuarios.vetA1.id}`, undefined],
    ['PUT', () => `${RUTA}/${esc.usuarios.vetA1.id}`, REEMPLAZO],
    ['PATCH', () => `${RUTA}/${esc.usuarios.vetA1.id}/estado`, { activo: false }],
  ];

  describe.each(RUTAS)('%s', (metodo, ruta, body) => {
    it.each([
      ['veterinario', 'vetA1'],
      ['cliente', 'cliente1'],
      ['super admin', 'superAdmin'],
    ])('%s -> 403 ROL_NO_PERMITIDO y la BD no cambia', async (_nombre, clave) => {
      const antes = usuarios();

      const res = await pedir(metodo, ruta(), esc.usuarios[clave], body);

      esperarError(res, 403, 'ROL_NO_PERMITIDO');
      expect(res.body).not.toHaveProperty('data');
      expect(usuarios()).toEqual(antes);
    });

    it('admin de una clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
      esperarError(await pedir(metodo, ruta(), esc.usuarios.adminS, body), 403, 'CLINICA_SUSPENDIDA');
    });

    it('administrador sin clínica (dato inconsistente) -> 403 SIN_CLINICA', async () => {
      const huerfano = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null });

      esperarError(await pedir(metodo, ruta(), huerfano, body), 403, 'SIN_CLINICA');
    });

    it('sin token -> 401 TOKEN_INVALIDO', async () => {
      esperarError(await pedir(metodo, ruta(), undefined, body), 401, 'TOKEN_INVALIDO');
    });

    it('token basura -> 401 TOKEN_INVALIDO', async () => {
      esperarError(await pedir(metodo, ruta(), 'Bearer basura', body), 401, 'TOKEN_INVALIDO');
    });
  });

  it('el rol se lee de la BD: bajar a un admin a CLIENTE le quita el acceso aunque su token siga vigente', async () => {
    const token = bearer(esc.usuarios.adminA);
    await db.usuario.updateMany({ where: { id: esc.usuarios.adminA.id }, data: { rol: 'CLIENTE' } });

    esperarError(await pedir('GET', RUTA, token), 403, 'ROL_NO_PERMITIDO');
  });
});
