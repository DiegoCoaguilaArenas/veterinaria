jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de las rutas AUTENTICADAS de clínicas (/api/clinicas/*) sobre la app completa con el
// Prisma falso en memoria: "mi clínica" y marca (personal), y listar / crear con admin inicial /
// suspender (SUPER_ADMIN). Tras cada operación se verifica el ESTADO de la BD falsa: lo rechazado no
// dejó rastro (rollback incluido) y las tablas y clínicas ajenas quedaron intactas.

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario, EMAILS } = require('../helpers/escenario');
const { PASSWORD, crearClinicaEspecialidad } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const clinicaService = require('../../src/modules/clinicas/clinica.service');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

// --- utilidades locales -------------------------------------------------------------------

const RUTA = '/api/clinicas';
const SECRETO = 'Secreta123';

/** Lanza una petición. `quien`: undefined (sin Authorization), un string (cabecera cruda) o un usuario del escenario. */
function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (typeof quien === 'string') req = req.set('Authorization', quien);
  else if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const clinicas = () => db.$tabla('clinica');
const usuarios = () => db.$tabla('usuario');
const filaClinica = (id) => clinicas().find((c) => c.id === id);
const nombres = (data) => data.map((c) => c.nombre);
const campos = (error) => error.details.map((d) => d.campo);
const idInexistente = () => crypto.randomUUID();
const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});

const CAMPOS_CLINICA = [
  'colorPrimario', 'colorSecundario', 'createdAt', 'direccion', 'estado', 'id', 'latitud', 'logoArchivoUrl', 'logoUrl',
  'longitud', 'nombre', 'plantilla', 'slug', 'telefono', 'updatedAt',
];

/** Cuerpo válido mínimo para crear una clínica (Arequipa). */
const NUEVA = Object.freeze({
  nombre: 'Veterinaria Arequipa',
  slug: 'vet-arequipa',
  direccion: 'Calle Mercaderes 123, Arequipa',
  latitud: -16.3989,
  longitud: -71.535,
  adminNombre: 'Ana Quispe',
  adminEmail: 'ana.quispe@arequipa.test',
  adminPassword: SECRETO,
});
const nueva = (over = {}) => ({ ...NUEVA, ...over });

// =============================================================================================
// GET /clinicas/mia
// =============================================================================================
describe('GET /api/clinicas/mia', () => {
  it('admin de A: 200 con su clínica completa (coordenadas numéricas, estado y fechas)', async () => {
    const res = await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminA);

    const data = esperarExito(res);
    expect(Object.keys(data).sort()).toEqual([...CAMPOS_CLINICA, 'especialidades'].sort());
    expect(data.especialidades).toEqual([]); // el escenario no declara ninguna
    expect(data).toMatchObject({
      id: esc.clinicas.A.id,
      nombre: 'Clínica Norte',
      slug: 'clinica-norte',
      telefono: null,
      logoUrl: null,
      latitud: -12.1219,
      longitud: -77.0297,
      colorPrimario: '#0F766E',
      colorSecundario: '#F59E0B',
      estado: 'ACTIVA',
    });
    expect(typeof data.latitud).toBe('number');
    expect(typeof data.longitud).toBe('number');
    expect(res.text).not.toMatch(/"latitud":"/);
    noFiltraPassword(res);
  });

  it('veterinario de A: también 200 y de SU clínica', async () => {
    const data = esperarExito(await pedir('GET', `${RUTA}/mia`, esc.usuarios.vetA1));

    expect(data.id).toBe(esc.clinicas.A.id);
  });

  it('incluye las especialidades de SU clínica (claves, en el orden del catálogo) y no las de otra', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'ODONTOLOGIA' });

    expect(esperarExito(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminA)).especialidades).toEqual(['DERMATOLOGIA', 'CIRUGIA']);
    expect(esperarExito(await pedir('GET', `${RUTA}/mia`, esc.usuarios.vetB1)).especialidades).toEqual(['ODONTOLOGIA']);
  });

  it('PUT /mia/marca devuelve también las especialidades (que no modifica)', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });

    const data = esperarExito(await pedir('PUT', `${RUTA}/mia/marca`, esc.usuarios.adminA, { nombre: 'Clínica Norte 2' }));

    expect(data.nombre).toBe('Clínica Norte 2');
    expect(data.especialidades).toEqual(['CIRUGIA']);
  });

  it('las rutas del SUPER_ADMIN (listar, crear, cambiar estado) siguen sin especialidades', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });

    const lista = esperarExito(await pedir('GET', RUTA, esc.usuarios.superAdmin));
    const estado = esperarExito(await pedir('PATCH', `${RUTA}/${esc.clinicas.A.id}/estado`, esc.usuarios.superAdmin, { estado: 'ACTIVA' }));

    for (const clinica of [...lista, estado]) expect(clinica).not.toHaveProperty('especialidades');
  });

  it('cada personal ve la suya (B no ve A)', async () => {
    expect(esperarExito(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminB)).id).toBe(esc.clinicas.B.id);
    expect(esperarExito(await pedir('GET', `${RUTA}/mia`, esc.usuarios.vetB1)).nombre).toBe('Clínica Sur');
  });

  it.each([['cliente1'], ['superAdmin']])('%s: 403 ROL_NO_PERMITIDO', async (quien) => {
    esperarError(await pedir('GET', `${RUTA}/mia`, esc.usuarios[quien]), 403, 'ROL_NO_PERMITIDO');
  });

  it('personal de una clínica SUSPENDIDA: 403 CLINICA_SUSPENDIDA', async () => {
    esperarError(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminS), 403, 'CLINICA_SUSPENDIDA');
  });

  it('sin token: 401 TOKEN_INVALIDO', async () => {
    esperarError(await pedir('GET', `${RUTA}/mia`), 401, 'TOKEN_INVALIDO');
  });

  it('si la clínica del tenant ya no existe: 404 CLINICA_NO_ENCONTRADA', async () => {
    jest.spyOn(db.clinica, 'findFirst').mockResolvedValueOnce(null);

    esperarError(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminA), 404, 'CLINICA_NO_ENCONTRADA');
  });
});

// =============================================================================================
// PUT /clinicas/mia/marca
// =============================================================================================
describe('PUT /api/clinicas/mia/marca', () => {
  const marca = (quien, body) => pedir('PUT', `${RUTA}/mia/marca`, quien, body);

  describe('actualización parcial', () => {
    it('solo cambia lo enviado: el resto de la clínica queda igual', async () => {
      const antes = filaClinica(esc.clinicas.A.id);

      const data = esperarExito(await marca(esc.usuarios.adminA, { colorPrimario: '#112233' }));

      expect(data.colorPrimario).toBe('#112233');
      const despues = filaClinica(esc.clinicas.A.id);
      expect(despues).toEqual({ ...antes, colorPrimario: '#112233', updatedAt: expect.any(Date) });
      expect(data.nombre).toBe('Clínica Norte');
      expect(data.colorSecundario).toBe('#F59E0B');
    });

    it('los seis campos a la vez; el nombre y la dirección se recortan; el slug NO cambia', async () => {
      const data = esperarExito(
        await marca(esc.usuarios.adminA, {
          nombre: '  Norte Vet  ',
          direccion: '  Av. Nueva 456, Lima  ',
          telefono: ' +51 999 888 777 ',
          logoUrl: ' https://cdn.test/logo.png ',
          colorPrimario: '#abcdef',
          colorSecundario: '#ABCDEF',
        })
      );

      expect(data).toMatchObject({
        nombre: 'Norte Vet',
        slug: 'clinica-norte',
        direccion: 'Av. Nueva 456, Lima',
        telefono: '+51 999 888 777',
        logoUrl: 'https://cdn.test/logo.png',
        colorPrimario: '#abcdef',
        colorSecundario: '#ABCDEF',
      });
      expect(filaClinica(esc.clinicas.A.id)).toMatchObject({ nombre: 'Norte Vet', slug: 'clinica-norte' });
    });

    it('lo omitido no cambia: un segundo PUT con otro campo conserva el primero', async () => {
      await marca(esc.usuarios.adminA, { telefono: '012345678' });
      await marca(esc.usuarios.adminA, { nombre: 'Otro Nombre' });

      expect(filaClinica(esc.clinicas.A.id)).toMatchObject({ telefono: '012345678', nombre: 'Otro Nombre' });
    });

    it('null borra telefono y logoUrl', async () => {
      await marca(esc.usuarios.adminA, { telefono: '012345678', logoUrl: 'https://cdn.test/logo.png' });
      expect(filaClinica(esc.clinicas.A.id)).toMatchObject({ telefono: '012345678', logoUrl: 'https://cdn.test/logo.png' });

      const data = esperarExito(await marca(esc.usuarios.adminA, { telefono: null, logoUrl: null }));

      expect(data).toMatchObject({ telefono: null, logoUrl: null });
      expect(filaClinica(esc.clinicas.A.id)).toMatchObject({ telefono: null, logoUrl: null });
    });

    it('http también se admite en logoUrl', async () => {
      const data = esperarExito(await marca(esc.usuarios.adminA, { logoUrl: 'http://cdn.test/logo.png' }));

      expect(data.logoUrl).toBe('http://cdn.test/logo.png');
    });

    it('es idempotente: repetir la misma marca da el mismo resultado', async () => {
      const cuerpo = { nombre: 'Misma Marca', colorSecundario: '#000000' };

      const a = esperarExito(await marca(esc.usuarios.adminA, cuerpo));
      const b = esperarExito(await marca(esc.usuarios.adminA, cuerpo));

      expect({ ...b, updatedAt: null }).toEqual({ ...a, updatedAt: null });
    });
  });

  describe('aislamiento entre clínicas', () => {
    it('el admin de A solo toca A: B, S y las demás tablas quedan intactas', async () => {
      const antes = { b: filaClinica(esc.clinicas.B.id), s: filaClinica(esc.clinicas.S.id) };
      const otras = { usuarios: usuarios(), servicio: db.$tabla('servicio'), mascota: db.$tabla('mascota') };

      esperarExito(await marca(esc.usuarios.adminA, { nombre: 'Solo A', colorPrimario: '#010203' }));

      expect(filaClinica(esc.clinicas.B.id)).toEqual(antes.b);
      expect(filaClinica(esc.clinicas.S.id)).toEqual(antes.s);
      expect(usuarios()).toEqual(otras.usuarios);
      expect(db.$tabla('servicio')).toEqual(otras.servicio);
      expect(db.$tabla('mascota')).toEqual(otras.mascota);
    });

    it('el admin de B solo toca B', async () => {
      const antesA = filaClinica(esc.clinicas.A.id);

      esperarExito(await marca(esc.usuarios.adminB, { nombre: 'Sur Renovada' }));

      expect(filaClinica(esc.clinicas.B.id).nombre).toBe('Sur Renovada');
      expect(filaClinica(esc.clinicas.A.id)).toEqual(antesA);
    });

    it('clinicaId en el body (para apuntar a otra clínica): 400 y B intacta', async () => {
      const antesB = filaClinica(esc.clinicas.B.id);

      const error = esperarError(
        await marca(esc.usuarios.adminA, { nombre: 'Hackeo', clinicaId: esc.clinicas.B.id }),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toContain('clinicaId');
      expect(filaClinica(esc.clinicas.B.id)).toEqual(antesB);
      expect(filaClinica(esc.clinicas.A.id).nombre).toBe('Clínica Norte');
    });

    it.each([['id'], ['slug'], ['estado'], ['latitud'], ['longitud']])('el campo %s no se puede editar: 400', async (campo) => {
      const antes = clinicas();

      const error = esperarError(await marca(esc.usuarios.adminA, { nombre: 'Valido', [campo]: 'x' }), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toContain(campo);
      expect(clinicas()).toEqual(antes);
    });
  });

  describe('validación', () => {
    it.each([
      ['color con letra no hexadecimal (#12345G)', { colorPrimario: '#12345G' }, 'colorPrimario'],
      ['color sin almohadilla (123456)', { colorSecundario: '123456' }, 'colorSecundario'],
      ['color corto (#FFF)', { colorPrimario: '#FFF' }, 'colorPrimario'],
      ['color de 8 dígitos', { colorPrimario: '#12345678' }, 'colorPrimario'],
      ['logoUrl javascript:', { logoUrl: 'javascript:alert(1)' }, 'logoUrl'],
      ['logoUrl ftp:', { logoUrl: 'ftp://cdn.test/logo.png' }, 'logoUrl'],
      ['logoUrl que no es URL', { logoUrl: 'logo.png' }, 'logoUrl'],
      ['logoUrl de más de 500 caracteres', { logoUrl: `https://cdn.test/${'a'.repeat(490)}` }, 'logoUrl'],
      ['nombre de 1 carácter', { nombre: 'A' }, 'nombre'],
      ['nombre de 121 caracteres', { nombre: 'A'.repeat(121) }, 'nombre'],
      ['nombre solo espacios', { nombre: '    ' }, 'nombre'],
      ['direccion de 4 caracteres', { direccion: 'Av 1' }, 'direccion'],
      ['direccion de 256 caracteres', { direccion: 'D'.repeat(256) }, 'direccion'],
      ['telefono de 5 caracteres', { telefono: '12345' }, 'telefono'],
      ['telefono de 31 caracteres', { telefono: '1'.repeat(31) }, 'telefono'],
      ['nombre que no es texto', { nombre: 123 }, 'nombre'],
      ['colorPrimario null (solo telefono y logoUrl admiten null)', { colorPrimario: null }, 'colorPrimario'],
      ['nombre null', { nombre: null }, 'nombre'],
    ])('%s: 400 con el campo en details y la BD intacta', async (_nombre, body, campo) => {
      const antes = clinicas();

      const error = esperarError(await marca(esc.usuarios.adminA, body), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toContain(campo);
      expect(clinicas()).toEqual(antes);
    });

    it('cuerpo vacío {}: 400 "Indica al menos un campo a modificar" y la BD intacta', async () => {
      const antes = clinicas();

      const error = esperarError(await marca(esc.usuarios.adminA, {}), 400, 'VALIDATION_ERROR');

      expect(error.details).toEqual([{ campo: 'body', mensaje: 'Indica al menos un campo a modificar' }]);
      expect(clinicas()).toEqual(antes);
    });

    it('sin cuerpo: 400 igual que {}', async () => {
      esperarError(await marca(esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
    });
  });

  describe('permisos', () => {
    it.each([
      ['vetA1', 403, 'ROL_NO_PERMITIDO'],
      ['cliente1', 403, 'ROL_NO_PERMITIDO'],
      ['superAdmin', 403, 'ROL_NO_PERMITIDO'],
    ])('%s: %i %s (aunque el cuerpo sea inválido: authorize va antes que validate)', async (quien, status, code) => {
      const antes = clinicas();

      esperarError(await marca(esc.usuarios[quien], { colorPrimario: 'malo' }), status, code);
      esperarError(await marca(esc.usuarios[quien], { nombre: 'Nuevo Nombre' }), status, code);

      expect(clinicas()).toEqual(antes);
    });

    it('admin de una clínica SUSPENDIDA: 403 CLINICA_SUSPENDIDA', async () => {
      esperarError(await marca(esc.usuarios.adminS, { nombre: 'Intento' }), 403, 'CLINICA_SUSPENDIDA');
      expect(filaClinica(esc.clinicas.S.id).nombre).toBe('Clínica Suspendida');
    });

    it('sin token: 401', async () => {
      esperarError(await marca(undefined, { nombre: 'Anónimo' }), 401, 'TOKEN_INVALIDO');
    });
  });

  describe('fallos de la BD', () => {
    it('updateMany sin filas afectadas (la clínica desapareció): 404 CLINICA_NO_ENCONTRADA', async () => {
      jest.spyOn(db.clinica, 'updateMany').mockResolvedValueOnce({ count: 0 });

      esperarError(await marca(esc.usuarios.adminA, { nombre: 'Fantasma' }), 404, 'CLINICA_NO_ENCONTRADA');
    });

    it('error inesperado: 500 y la clínica sin cambios', async () => {
      silenciarConsola();
      const antes = filaClinica(esc.clinicas.A.id);
      db.$failNext('clinica', 'updateMany', new Error('boom'));

      esperarError(await marca(esc.usuarios.adminA, { nombre: 'Falla' }), 500, 'ERROR_INTERNO');

      expect(filaClinica(esc.clinicas.A.id)).toEqual(antes);
    });
  });
});

// =============================================================================================
// GET /clinicas  (SUPER_ADMIN)
// =============================================================================================
describe('GET /api/clinicas', () => {
  it('SUPER_ADMIN: las 3 clínicas (también la suspendida), ordenadas por nombre, con meta.total', async () => {
    const res = await pedir('GET', RUTA, esc.usuarios.superAdmin);

    const data = esperarExito(res);
    expect(nombres(data)).toEqual(['Clínica Norte', 'Clínica Sur', 'Clínica Suspendida']);
    expect(res.body.meta).toEqual({ total: 3 });
    expect(data.map((c) => c.estado)).toEqual(['ACTIVA', 'ACTIVA', 'SUSPENDIDA']);
    expect(Object.keys(data[0]).sort()).toEqual(CAMPOS_CLINICA);
    expect(typeof data[1].latitud).toBe('number');
    expect(typeof data[1].longitud).toBe('number');
  });

  it('el orden es por nombre, no por inserción', async () => {
    db.$insert('clinica', { nombre: 'Aaa Primera', slug: 'aaa-primera', direccion: 'Calle 12345', latitud: 0, longitud: 0 });

    const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.superAdmin));

    expect(nombres(data)[0]).toBe('Aaa Primera');
  });

  it('?estado=SUSPENDIDA: solo la suspendida', async () => {
    const res = await pedir('GET', `${RUTA}?estado=SUSPENDIDA`, esc.usuarios.superAdmin);

    expect(nombres(esperarExito(res))).toEqual(['Clínica Suspendida']);
    expect(res.body.meta).toEqual({ total: 1 });
  });

  it('?estado=ACTIVA: A y B', async () => {
    const res = await pedir('GET', `${RUTA}?estado=ACTIVA`, esc.usuarios.superAdmin);

    expect(nombres(esperarExito(res))).toEqual(['Clínica Norte', 'Clínica Sur']);
    expect(res.body.meta).toEqual({ total: 2 });
  });

  it('?estado=X: 400 con details.estado', async () => {
    const error = esperarError(await pedir('GET', `${RUTA}?estado=X`, esc.usuarios.superAdmin), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(['estado']);
  });

  it.each([['adminA'], ['vetA1'], ['cliente1']])('%s: 403 ROL_NO_PERMITIDO (aunque ?estado=X sea inválido)', async (quien) => {
    esperarError(await pedir('GET', `${RUTA}?estado=X`, esc.usuarios[quien]), 403, 'ROL_NO_PERMITIDO');
  });

  it('sin token: 401', async () => {
    esperarError(await pedir('GET', RUTA), 401, 'TOKEN_INVALIDO');
  });

  it('error inesperado: 500', async () => {
    silenciarConsola();
    db.$failNext('clinica', 'findMany', new Error('boom'));

    esperarError(await pedir('GET', RUTA, esc.usuarios.superAdmin), 500, 'ERROR_INTERNO');
  });
});

// =============================================================================================
// POST /clinicas  (SUPER_ADMIN: clínica + administrador inicial)
// =============================================================================================
describe('POST /api/clinicas', () => {
  // Sin 2.º argumento actúa el SUPER_ADMIN; pasar undefined explícito = petición sin token.
  const crear = (body, ...quien) => pedir('POST', RUTA, quien.length ? quien[0] : esc.usuarios.superAdmin, body);
  const sinCambios = () => {
    expect(clinicas()).toHaveLength(3);
    expect(usuarios()).toHaveLength(11);
  };

  describe('alta correcta', () => {
    it('201: clínica y administrador creados, con el admin ligado a la clínica nueva y sin password', async () => {
      const res = await crear(nueva({ telefono: '054-123456', adminTelefono: '999111222' }));

      const data = esperarExito(res, 201);
      expect(res.body.message).toBe('Clínica creada');
      expect(Object.keys(data).sort()).toEqual(['admin', 'clinica']);
      expect(data.clinica).toMatchObject({
        nombre: 'Veterinaria Arequipa',
        slug: 'vet-arequipa',
        direccion: 'Calle Mercaderes 123, Arequipa',
        telefono: '054-123456',
        logoUrl: null,
        latitud: -16.3989,
        longitud: -71.535,
        colorPrimario: '#0F766E',
        colorSecundario: '#F59E0B',
        estado: 'ACTIVA',
      });
      expect(typeof data.clinica.latitud).toBe('number');
      expect(data.admin).toMatchObject({
        nombre: 'Ana Quispe',
        email: 'ana.quispe@arequipa.test',
        telefono: '999111222',
        rol: 'ADMIN_CLINICA',
        clinicaId: data.clinica.id,
        activo: true,
      });
      expect(Object.keys(data.admin).sort()).toEqual(
        ['activo', 'clinica', 'clinicaId', 'email', 'id', 'nombre', 'rol', 'telefono']
      );
      expect(data.admin.clinica).toMatchObject({ id: data.clinica.id, slug: 'vet-arequipa', estado: 'ACTIVA' });
      noFiltraPassword(res);
      expect(res.text).not.toContain(SECRETO);
    });

    it('la BD queda con 4 clínicas y 12 usuarios; la contraseña se guarda hasheada (bcrypt)', async () => {
      const data = esperarExito(await crear(nueva()), 201);

      expect(clinicas()).toHaveLength(4);
      expect(usuarios()).toHaveLength(12);
      const admin = usuarios().find((u) => u.email === 'ana.quispe@arequipa.test');
      expect(admin).toMatchObject({ rol: 'ADMIN_CLINICA', clinicaId: data.clinica.id, activo: true });
      expect(admin.password).not.toBe(SECRETO);
      expect(admin.password).toMatch(/^\$2[aby]\$10\$/);
      expect(filaClinica(data.clinica.id)).toMatchObject({ slug: 'vet-arequipa', estado: 'ACTIVA' });
    });

    it('se hace en UNA transacción', async () => {
      await crear(nueva());

      expect(db.$calls.transaction).toBe(1);
    });

    it('el administrador nuevo puede iniciar sesión y ve su clínica', async () => {
      await crear(nueva());

      const login = await api().post('/api/auth/login').send({ email: 'ana.quispe@arequipa.test', password: SECRETO });
      const datosLogin = esperarExito(login);
      expect(datosLogin.usuario).toMatchObject({ rol: 'ADMIN_CLINICA', nombre: 'Ana Quispe' });
      expect(typeof datosLogin.token).toBe('string');

      const mia = await api().get(`${RUTA}/mia`).set('Authorization', `Bearer ${datosLogin.token}`);
      expect(esperarExito(mia)).toMatchObject({ slug: 'vet-arequipa', nombre: 'Veterinaria Arequipa' });
    });

    it('sin slug: se genera desde el nombre (sin tildes ni símbolos)', async () => {
      const { slug: _omitido, ...sinSlug } = nueva({ nombre: 'Veterinaria Ñandú & Café!' });

      const data = esperarExito(await crear(sinSlug), 201);

      expect(data.clinica.slug).toBe('veterinaria-nandu-cafe');
      expect(clinicas().map((c) => c.slug)).toContain('veterinaria-nandu-cafe');
    });

    it('el slug explícito se normaliza a minúsculas', async () => {
      const data = esperarExito(await crear(nueva({ slug: ' Mi-Slug ' })), 201);

      expect(data.clinica.slug).toBe('mi-slug');
    });

    it('colores y logo opcionales: se respetan cuando se envían', async () => {
      const data = esperarExito(
        await crear(nueva({ colorPrimario: '#111111', colorSecundario: '#222222', logoUrl: 'https://cdn.test/a.png' })),
        201
      );

      expect(data.clinica).toMatchObject({ colorPrimario: '#111111', colorSecundario: '#222222', logoUrl: 'https://cdn.test/a.png' });
    });

    it('el email del admin se guarda en minúsculas y sin espacios', async () => {
      const data = esperarExito(await crear(nueva({ adminEmail: '  ANA.Quispe@Arequipa.TEST ' })), 201);

      expect(data.admin.email).toBe('ana.quispe@arequipa.test');
    });

    it('sin adminTelefono: el teléfono del admin es null', async () => {
      const data = esperarExito(await crear(nueva()), 201);

      expect(data.admin.telefono).toBeNull();
      expect(data.clinica.telefono).toBeNull();
    });

    it('la clínica nueva aparece en el catálogo público y en GET /clinicas', async () => {
      const { clinica } = esperarExito(await crear(nueva()), 201);

      const publica = await api().get('/api/public/clinicas/vet-arequipa');
      expect(esperarExito(publica).id).toBe(clinica.id);
      const lista = esperarExito(await pedir('GET', RUTA, esc.usuarios.superAdmin));
      expect(nombres(lista)).toContain('Veterinaria Arequipa');
    });

    it('las clínicas existentes y sus usuarios quedan intactos', async () => {
      const antes = { clinicas: clinicas(), usuarios: usuarios() };

      await crear(nueva());

      expect(clinicas().slice(0, 3)).toEqual(antes.clinicas);
      expect(usuarios().slice(0, 11)).toEqual(antes.usuarios);
    });
  });

  describe('conflictos', () => {
    it('slug repetido (clinica-norte): 409 SLUG_DUPLICADO y la BD intacta', async () => {
      esperarError(await crear(nueva({ slug: 'clinica-norte' })), 409, 'SLUG_DUPLICADO');
      sinCambios();
    });

    it('slug generado que ya existe ("Clínica Norte" sin slug): 409 SLUG_DUPLICADO', async () => {
      const { slug: _omitido, ...sinSlug } = nueva({ nombre: 'Clínica Norte' });

      esperarError(await crear(sinSlug), 409, 'SLUG_DUPLICADO');
      sinCambios();
    });

    it('el slug de una clínica SUSPENDIDA también está ocupado', async () => {
      esperarError(await crear(nueva({ slug: 'clinica-suspendida' })), 409, 'SLUG_DUPLICADO');
      sinCambios();
    });

    it.each([['cercanas'], ['buscar'], ['etiquetas'], ['mia'], ['admin'], ['api'], ['public'], ['docs']])(
      'slug reservado (%s): 422 SLUG_RESERVADO y la BD intacta',
      async (slug) => {
        esperarError(await crear(nueva({ slug })), 422, 'SLUG_RESERVADO');
        sinCambios();
      }
    );

    it('slug reservado generado desde el nombre ("Docs"): 422', async () => {
      const { slug: _omitido, ...sinSlug } = nueva({ nombre: 'Docs' });

      esperarError(await crear(sinSlug), 422, 'SLUG_RESERVADO');
      sinCambios();
    });

    it('email de adminA con mayúsculas: 409 EMAIL_DUPLICADO y la BD intacta', async () => {
      esperarError(await crear(nueva({ adminEmail: EMAILS.adminA.toUpperCase() })), 409, 'EMAIL_DUPLICADO');
      sinCambios();
    });

    it('el email de un CLIENTE (usuarios globales) también cuenta como duplicado', async () => {
      esperarError(await crear(nueva({ adminEmail: EMAILS.cliente1 })), 409, 'EMAIL_DUPLICADO');
      sinCambios();
    });

    it('si el slug y el email chocan a la vez, gana SLUG_DUPLICADO (se comprueba primero)', async () => {
      esperarError(await crear(nueva({ slug: 'clinica-sur', adminEmail: EMAILS.adminA })), 409, 'SLUG_DUPLICADO');
    });

    it('sin slug y con nombre sin letras ni números ("!!!"): 400 con details.slug', async () => {
      const { slug: _omitido, ...sinSlug } = nueva({ nombre: '!!!' });

      const error = esperarError(await crear(sinSlug), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['slug']);
      sinCambios();
    });

    it('sin slug y con nombre que da un slug de menos de 3 caracteres ("Ab"): 400', async () => {
      const { slug: _omitido, ...sinSlug } = nueva({ nombre: 'Ab' });

      const error = esperarError(await crear(sinSlug), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['slug']);
      sinCambios();
    });
  });

  describe('validación del cuerpo', () => {
    it.each([
      ['sin nombre', { nombre: undefined }, 'nombre'],
      ['nombre de 1 carácter', { nombre: 'A' }, 'nombre'],
      ['slug con guion bajo', { slug: 'a_b' }, 'slug'],
      ['slug de 2 caracteres', { slug: 'ab' }, 'slug'],
      ['sin dirección', { direccion: undefined }, 'direccion'],
      ['dirección de 4 caracteres', { direccion: 'Av 1' }, 'direccion'],
      ['sin latitud', { latitud: undefined }, 'latitud'],
      ['latitud 91', { latitud: 91 }, 'latitud'],
      ['latitud -91', { latitud: -91 }, 'latitud'],
      ['latitud como texto', { latitud: '-16.4' }, 'latitud'],
      ['sin longitud', { longitud: undefined }, 'longitud'],
      ['longitud 181', { longitud: 181 }, 'longitud'],
      ['longitud -181', { longitud: -181 }, 'longitud'],
      ['telefono de 5 caracteres', { telefono: '12345' }, 'telefono'],
      ['telefono null (en el alta solo se omite)', { telefono: null }, 'telefono'],
      ['logoUrl javascript:', { logoUrl: 'javascript:alert(1)' }, 'logoUrl'],
      ['colorPrimario inválido', { colorPrimario: '#12345G' }, 'colorPrimario'],
      ['colorSecundario inválido', { colorSecundario: 'rojo' }, 'colorSecundario'],
      ['sin adminNombre', { adminNombre: undefined }, 'adminNombre'],
      ['adminNombre de 1 carácter', { adminNombre: 'A' }, 'adminNombre'],
      ['sin adminEmail', { adminEmail: undefined }, 'adminEmail'],
      ['adminEmail inválido', { adminEmail: 'no-es-email' }, 'adminEmail'],
      ['sin adminPassword', { adminPassword: undefined }, 'adminPassword'],
      ['adminPassword de 7 caracteres', { adminPassword: '1234567' }, 'adminPassword'],
      ['adminPassword de 73 caracteres', { adminPassword: 'a'.repeat(73) }, 'adminPassword'],
      ['adminTelefono de 5 caracteres', { adminTelefono: '12345' }, 'adminTelefono'],
      ['campo extra: estado', { estado: 'SUSPENDIDA' }, 'estado'],
      ['campo extra: clinicaId', { clinicaId: crypto.randomUUID() }, 'clinicaId'],
      ['campo extra: admin anidado', { admin: { nombre: 'X' } }, 'admin'],
    ])('%s: 400 con el campo en details y la BD intacta', async (_nombre, over, campo) => {
      const error = esperarError(await crear(nueva(over)), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toContain(campo);
      sinCambios();
    });

    it('cuerpo vacío: 400 con todos los campos obligatorios', async () => {
      const error = esperarError(await crear({}), 400, 'VALIDATION_ERROR');

      expect(campos(error).sort()).toEqual(
        ['adminEmail', 'adminNombre', 'adminPassword', 'direccion', 'latitud', 'longitud', 'nombre']
      );
      sinCambios();
    });

    it('los extremos válidos (lat ±90, lng ±180, contraseña de 8 y de 72) se aceptan', async () => {
      esperarExito(await crear(nueva({ latitud: 90, longitud: 180, adminPassword: '12345678' })), 201);
      esperarExito(
        await crear(nueva({ slug: 'otra-clinica', adminEmail: 'otro@arequipa.test', latitud: -90, longitud: -180, adminPassword: 'a'.repeat(72) })),
        201
      );
    });
  });

  describe('permisos', () => {
    it.each([['adminA'], ['vetA1'], ['cliente1']])('%s: 403 ROL_NO_PERMITIDO (authorize antes que validate) y la BD intacta', async (quien) => {
      esperarError(await crear(nueva(), esc.usuarios[quien]), 403, 'ROL_NO_PERMITIDO');
      esperarError(await crear({}, esc.usuarios[quien]), 403, 'ROL_NO_PERMITIDO');
      sinCambios();
    });

    it('sin token: 401', async () => {
      esperarError(await crear(nueva(), undefined), 401, 'TOKEN_INVALIDO');
      sinCambios();
    });
  });

  describe('transacción y errores de la BD', () => {
    it('P2002 de email dentro de la transacción: 409 EMAIL_DUPLICADO y ROLLBACK (la clínica no queda)', async () => {
      db.$failNext('usuario', 'create', errorPrisma('P2002', { target: ['email'] }));

      esperarError(await crear(nueva()), 409, 'EMAIL_DUPLICADO');

      sinCambios();
      expect(clinicas().map((c) => c.slug)).not.toContain('vet-arequipa');
    });

    it('P2002 sin meta: se trata como email (no es de slug)', async () => {
      db.$failNext('usuario', 'create', errorPrisma('P2002'));

      esperarError(await crear(nueva()), 409, 'EMAIL_DUPLICADO');
      sinCambios();
    });

    it('P2002 de slug al crear la clínica (carrera entre dos altas): 409 SLUG_DUPLICADO', async () => {
      db.$failNext('clinica', 'create', errorPrisma('P2002', { target: ['slug'] }));

      esperarError(await crear(nueva()), 409, 'SLUG_DUPLICADO');
      sinCambios();
    });

    it('P2002 con el nombre de la restricción como texto (clinicas_slug_key): también SLUG_DUPLICADO', async () => {
      db.$failNext('clinica', 'create', errorPrisma('P2002', { target: 'clinicas_slug_key' }));

      esperarError(await crear(nueva()), 409, 'SLUG_DUPLICADO');
    });

    it('error inesperado al crear el admin: 500 y ROLLBACK de la clínica', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'create', new Error('boom'));

      const res = await crear(nueva());

      esperarError(res, 500, 'ERROR_INTERNO');
      expect(res.text).not.toContain('boom');
      sinCambios();
    });

    it('error inesperado al crear la clínica: 500 y nada queda', async () => {
      silenciarConsola();
      db.$failNext('clinica', 'create', new Error('boom'));

      esperarError(await crear(nueva()), 500, 'ERROR_INTERNO');
      sinCambios();
    });

    it('tras un fallo se puede reintentar con los mismos datos (nada quedó a medias)', async () => {
      silenciarConsola();
      db.$failNext('usuario', 'create', new Error('boom'));
      await crear(nueva());

      esperarExito(await crear(nueva()), 201);

      expect(clinicas()).toHaveLength(4);
    });

    it('servicio.crear con un slug inválido que se salta el esquema: 400 VALIDATION_ERROR', async () => {
      await expect(clinicaService.crear({ ...NUEVA, slug: 'Ab_c' })).rejects.toMatchObject({
        status: 400,
        code: 'VALIDATION_ERROR',
        details: [expect.objectContaining({ campo: 'slug' })],
      });
      sinCambios();
    });
  });
});

// =============================================================================================
// PATCH /clinicas/{id}/estado  (SUPER_ADMIN)
// =============================================================================================
describe('PATCH /api/clinicas/{id}/estado', () => {
  const cambiar = (id, body, ...quien) =>
    pedir('PATCH', `${RUTA}/${id}/estado`, quien.length ? quien[0] : esc.usuarios.superAdmin, body);

  it('suspender A: 200 "Clínica suspendida" con la clínica actualizada', async () => {
    const res = await cambiar(esc.clinicas.A.id, { estado: 'SUSPENDIDA' });

    const data = esperarExito(res);
    expect(res.body.message).toBe('Clínica suspendida');
    expect(data).toMatchObject({ id: esc.clinicas.A.id, estado: 'SUSPENDIDA', slug: 'clinica-norte' });
    expect(Object.keys(data).sort()).toEqual(CAMPOS_CLINICA);
    expect(filaClinica(esc.clinicas.A.id).estado).toBe('SUSPENDIDA');
  });

  it('suspender A bloquea a su personal (403 CLINICA_SUSPENDIDA) y la oculta del catálogo público (404)', async () => {
    esperarExito(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminA));
    expect(esperarExito(await api().get('/api/public/clinicas/clinica-norte')).id).toBe(esc.clinicas.A.id);

    esperarExito(await cambiar(esc.clinicas.A.id, { estado: 'SUSPENDIDA' }));

    esperarError(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminA), 403, 'CLINICA_SUSPENDIDA');
    esperarError(await pedir('GET', `${RUTA}/mia`, esc.usuarios.vetA1), 403, 'CLINICA_SUSPENDIDA');
    esperarError(await api().get('/api/public/clinicas/clinica-norte'), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await api().get(`/api/public/clinicas/${esc.clinicas.A.id}/veterinarios`), 404, 'CLINICA_NO_ENCONTRADA');
  });

  it('reactivar: 200 "Clínica reactivada" y todo vuelve a funcionar', async () => {
    await cambiar(esc.clinicas.A.id, { estado: 'SUSPENDIDA' });

    const res = await cambiar(esc.clinicas.A.id, { estado: 'ACTIVA' });

    esperarExito(res);
    expect(res.body.message).toBe('Clínica reactivada');
    expect(esperarExito(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminA)).estado).toBe('ACTIVA');
    expect(esperarExito(await api().get('/api/public/clinicas/clinica-norte')).id).toBe(esc.clinicas.A.id);
  });

  it('reactivar la suspendida (S): su personal vuelve a entrar', async () => {
    esperarError(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminS), 403, 'CLINICA_SUSPENDIDA');

    esperarExito(await cambiar(esc.clinicas.S.id, { estado: 'ACTIVA' }));

    expect(esperarExito(await pedir('GET', `${RUTA}/mia`, esc.usuarios.adminS)).id).toBe(esc.clinicas.S.id);
  });

  it('solo cambia el estado de esa clínica: B, S, los usuarios y los demás campos de A quedan igual', async () => {
    const antes = { clinicas: clinicas(), usuarios: usuarios() };

    await cambiar(esc.clinicas.A.id, { estado: 'SUSPENDIDA' });

    const despues = clinicas();
    expect(despues.find((c) => c.id === esc.clinicas.B.id)).toEqual(antes.clinicas.find((c) => c.id === esc.clinicas.B.id));
    expect(despues.find((c) => c.id === esc.clinicas.S.id)).toEqual(antes.clinicas.find((c) => c.id === esc.clinicas.S.id));
    expect(despues.find((c) => c.id === esc.clinicas.A.id)).toEqual({
      ...antes.clinicas.find((c) => c.id === esc.clinicas.A.id),
      estado: 'SUSPENDIDA',
      updatedAt: expect.any(Date),
    });
    expect(usuarios()).toEqual(antes.usuarios);
  });

  it('es idempotente: suspender una ya suspendida y reactivar una ya activa responden 200', async () => {
    const suspender = await cambiar(esc.clinicas.S.id, { estado: 'SUSPENDIDA' });
    const reactivar = await cambiar(esc.clinicas.A.id, { estado: 'ACTIVA' });

    expect(esperarExito(suspender).estado).toBe('SUSPENDIDA');
    expect(suspender.body.message).toBe('Clínica suspendida');
    expect(esperarExito(reactivar).estado).toBe('ACTIVA');
    expect(reactivar.body.message).toBe('Clínica reactivada');
  });

  it('UUID inexistente: 404 CLINICA_NO_ENCONTRADA y la BD intacta', async () => {
    const antes = clinicas();

    esperarError(await cambiar(idInexistente(), { estado: 'SUSPENDIDA' }), 404, 'CLINICA_NO_ENCONTRADA');

    expect(clinicas()).toEqual(antes);
  });

  it('id que no es UUID: 400 con details.id', async () => {
    const error = esperarError(await cambiar('no-es-uuid', { estado: 'SUSPENDIDA' }), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(['id']);
  });

  it.each([
    ['estado desconocido', { estado: 'X' }, 'estado'],
    ['sin estado', {}, 'estado'],
    ['estado en minúsculas', { estado: 'suspendida' }, 'estado'],
    ['estado que no es texto', { estado: true }, 'estado'],
    ['campo extra', { estado: 'ACTIVA', nombre: 'Hack' }, 'nombre'],
  ])('%s: 400 y la BD intacta', async (_nombre, body, campo) => {
    const antes = clinicas();

    const error = esperarError(await cambiar(esc.clinicas.A.id, body), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toContain(campo);
    expect(clinicas()).toEqual(antes);
  });

  it.each([['adminA'], ['vetA1'], ['cliente1']])('%s: 403 ROL_NO_PERMITIDO (aunque id y cuerpo sean inválidos) y la BD intacta', async (quien) => {
    const antes = clinicas();

    esperarError(await cambiar(esc.clinicas.B.id, { estado: 'SUSPENDIDA' }, esc.usuarios[quien]), 403, 'ROL_NO_PERMITIDO');
    esperarError(await cambiar('no-es-uuid', { estado: 'X' }, esc.usuarios[quien]), 403, 'ROL_NO_PERMITIDO');

    expect(clinicas()).toEqual(antes);
  });

  it('un admin NO puede suspender su propia clínica', async () => {
    esperarError(await cambiar(esc.clinicas.A.id, { estado: 'SUSPENDIDA' }, esc.usuarios.adminA), 403, 'ROL_NO_PERMITIDO');
    expect(filaClinica(esc.clinicas.A.id).estado).toBe('ACTIVA');
  });

  it('sin token: 401', async () => {
    esperarError(await cambiar(esc.clinicas.A.id, { estado: 'SUSPENDIDA' }, undefined), 401, 'TOKEN_INVALIDO');
  });

  it('error inesperado: 500 y el estado no cambia', async () => {
    silenciarConsola();
    db.$failNext('clinica', 'updateMany', new Error('boom'));

    esperarError(await cambiar(esc.clinicas.A.id, { estado: 'SUSPENDIDA' }), 500, 'ERROR_INTERNO');

    expect(filaClinica(esc.clinicas.A.id).estado).toBe('ACTIVA');
  });
});

// =============================================================================================
// Contrato del servicio (guardas internas que HTTP no alcanza)
// =============================================================================================
describe('servicio de clínicas: guarda de tenant', () => {
  it.each([['obtenerMia'], ['listarVeterinarios']])('%s sin tenant: 500 TENANT_REQUERIDO (nunca consulta sin filtro)', async (fn) => {
    const buscar = jest.spyOn(db.clinica, 'findFirst');

    await expect(clinicaService[fn](undefined)).rejects.toMatchObject({ status: 500, code: 'TENANT_REQUERIDO' });

    expect(buscar).not.toHaveBeenCalled();
  });

  it('actualizarMarca sin tenant: 500 TENANT_REQUERIDO y sin escribir', async () => {
    const escribir = jest.spyOn(db.clinica, 'updateMany');

    await expect(clinicaService.actualizarMarca(null, { nombre: 'Algo' })).rejects.toMatchObject({ code: 'TENANT_REQUERIDO' });

    expect(escribir).not.toHaveBeenCalled();
  });
});

// El PASSWORD del escenario sigue siendo válido para los usuarios existentes (no se tocó nada).
describe('sanidad del escenario', () => {
  it('los usuarios del escenario siguen iniciando sesión con PASSWORD tras operar sobre clínicas', async () => {
    await pedir('PATCH', `${RUTA}/${esc.clinicas.A.id}/estado`, esc.usuarios.superAdmin, { estado: 'ACTIVA' });

    const login = await api().post('/api/auth/login').send({ email: EMAILS.adminA, password: PASSWORD });

    esperarExito(login);
  });
});
