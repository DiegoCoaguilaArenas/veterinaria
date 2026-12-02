jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del módulo SERVICIOS sobre la app completa (Express + middlewares + rutas + servicio)
// con el Prisma falso en memoria. Además del contrato HTTP se verifica SIEMPRE el estado de la BD
// falsa (que lo rechazado no dejó rastro y que lo ajeno quedó intacto): la regla de oro es el
// aislamiento entre clínicas (tenant), que sale del usuario autenticado y nunca del cliente.

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearClinica, crearUsuario, crearServicio, crearCita } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

// --- utilidades locales -------------------------------------------------------------------

const RUTA = '/api/servicios';
const RUTA_PUBLICA = (clinicaId) => `/api/public/clinicas/${clinicaId}/servicios`;

// Lista blanca de iconos del plan de diseño (22), escrita a mano para no depender de src.
const ICONOS_ESPERADOS = [
  'Stethoscope', 'Syringe', 'Scissors', 'Bath', 'Bone', 'Dog', 'Cat', 'Bird', 'Rabbit', 'Fish', 'PawPrint',
  'Pill', 'Microscope', 'HeartPulse', 'Video', 'Scan', 'Bandage', 'Thermometer', 'Activity', 'Ambulance',
  'FlaskConical', 'Smile',
];

const NUEVO = Object.freeze({ nombre: 'Rayos X', nombreIcono: 'Scan' });

/**
 * Lanza una petición. `quien`: undefined (sin cabecera Authorization), un string (cabecera cruda) o
 * un usuario del escenario (se firma su token en el momento).
 */
function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (typeof quien === 'string') req = req.set('Authorization', quien);
  else if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const servicios = () => db.$tabla('servicio');
const filaDe = (id) => servicios().find((s) => s.id === id);
const nombres = (data) => data.map((s) => s.nombre);
const campos = (error) => error.details.map((d) => d.campo);
const idInexistente = () => crypto.randomUUID();
const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});

/** Cita directa en la BD sobre el servicio dado (el veterinario y la mascota son de la clínica A / cliente1). */
function citaSobre(servicio, over = {}) {
  return crearCita(db, {
    clinicaId: servicio.clinicaId,
    servicioId: servicio.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: esc.mascotas.firulais.id,
    fechaHora: '2030-01-20T15:00:00.000Z',
    ...over,
  });
}

// =============================================================================================
// LECTURA
// =============================================================================================
describe('GET /api/servicios (lectura)', () => {
  describe('listado', () => {
    it('admin de A: solo los servicios de A, ordenados por nombre, con precio numérico', async () => {
      const res = await pedir('GET', RUTA, esc.usuarios.adminA);

      const data = esperarExito(res);
      expect(nombres(data)).toEqual(['Cirugía', 'Consulta general', 'Vacunación']);
      expect(data.every((s) => s.clinicaId === esc.clinicas.A.id)).toBe(true);
      expect(data.map((s) => s.precio)).toEqual([350, 60, 45.5]);
      expect(data.every((s) => typeof s.precio === 'number')).toBe(true);
      expect(res.text).not.toMatch(/"precio":"/); // nunca el Decimal como texto
    });

    it('cada servicio trae todos sus campos con los valores de la BD', async () => {
      const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));

      const consulta = data.find((s) => s.id === esc.servicios.consultaA.id);
      expect(consulta).toEqual({
        id: esc.servicios.consultaA.id,
        clinicaId: esc.clinicas.A.id,
        nombre: 'Consulta general',
        descripcion: null,
        nombreIcono: 'Stethoscope',
        etiqueta: null,
        duracionMin: 30,
        precio: 60,
        activo: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(data.find((s) => s.id === esc.servicios.vacunaAInactiva.id)).toMatchObject({ activo: false, precio: 45.5 });
    });

    it('admin de B ve únicamente lo de B', async () => {
      const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminB));

      expect(nombres(data)).toEqual(['Peluquería']);
      expect(data[0]).toMatchObject({ clinicaId: esc.clinicas.B.id, precio: 40 });
    });

    it('el orden es por nombre, no por orden de inserción', async () => {
      crearServicio(db, esc.clinicas.A.id, { nombre: 'Zeta' });
      crearServicio(db, esc.clinicas.A.id, { nombre: 'Alfa' });

      const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));

      expect(nombres(data)).toEqual(['Alfa', 'Cirugía', 'Consulta general', 'Vacunación', 'Zeta']);
    });

    it('un precio nulo se devuelve como null (no "null" ni 0)', async () => {
      crearServicio(db, esc.clinicas.A.id, { nombre: 'Aa sin precio', precio: null });

      const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA));

      expect(data.find((s) => s.nombre === 'Aa sin precio').precio).toBeNull();
    });

    it('una clínica sin servicios recibe una lista vacía', async () => {
      const C = crearClinica(db);
      const adminC = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: C.id });

      expect(esperarExito(await pedir('GET', RUTA, adminC))).toEqual([]);
    });

    it('un veterinario también puede leer (solo los de su clínica)', async () => {
      expect(nombres(esperarExito(await pedir('GET', RUTA, esc.usuarios.vetA1)))).toEqual([
        'Cirugía',
        'Consulta general',
        'Vacunación',
      ]);
      expect(nombres(esperarExito(await pedir('GET', RUTA, esc.usuarios.vetB1)))).toEqual(['Peluquería']);
    });
  });

  describe('filtro ?activo', () => {
    it.each([
      ['true', ['Cirugía', 'Consulta general']],
      ['false', ['Vacunación']],
    ])('?activo=%s filtra por estado', async (valor, esperados) => {
      const data = esperarExito(await pedir('GET', `${RUTA}?activo=${valor}`, esc.usuarios.adminA));

      expect(nombres(data)).toEqual(esperados);
    });

    it('?activo=false no mezcla los activos de otra clínica (B no tiene inactivos -> vacío)', async () => {
      expect(esperarExito(await pedir('GET', `${RUTA}?activo=false`, esc.usuarios.adminB))).toEqual([]);
    });

    it.each([
      ['x', 'texto cualquiera'],
      ['TRUE', 'mayúsculas (solo "true" / "false" en minúsculas)'],
      ['1', 'un número'],
      ['', 'vacío'],
      ['yes', 'yes'],
    ])('?activo=%s (%s) -> 400 VALIDATION_ERROR', async (valor) => {
      const error = esperarError(await pedir('GET', `${RUTA}?activo=${valor}`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toContain('activo');
    });

    it('?activo repetido (true&activo=false) -> 400 VALIDATION_ERROR', async () => {
      esperarError(await pedir('GET', `${RUTA}?activo=true&activo=false`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
    });

    it('parámetros desconocidos se ignoran; en especial un ?clinicaId ajeno NO cambia de clínica', async () => {
      const url = `${RUTA}?foo=bar&clinicaId=${esc.clinicas.B.id}`;

      const data = esperarExito(await pedir('GET', url, esc.usuarios.adminA));

      expect(nombres(data)).toEqual(['Cirugía', 'Consulta general', 'Vacunación']);
      expect(data.every((s) => s.clinicaId === esc.clinicas.A.id)).toBe(true);
    });
  });

  describe('control de acceso al listado', () => {
    it.each([
      ['cliente', 'cliente1'],
      ['super admin', 'superAdmin'],
    ])('%s -> 403 ROL_NO_PERMITIDO', async (_nombre, clave) => {
      const res = await pedir('GET', RUTA, esc.usuarios[clave]);

      esperarError(res, 403, 'ROL_NO_PERMITIDO');
      expect(res.body).not.toHaveProperty('data');
    });

    it('sin token -> 401 TOKEN_INVALIDO', async () => {
      esperarError(await pedir('GET', RUTA), 401, 'TOKEN_INVALIDO');
    });

    it('token inválido -> 401 TOKEN_INVALIDO', async () => {
      esperarError(await pedir('GET', RUTA, 'Bearer basura'), 401, 'TOKEN_INVALIDO');
    });

    it('veterinario inactivo -> 401 USUARIO_INACTIVO', async () => {
      esperarError(await pedir('GET', RUTA, esc.usuarios.vetAInactivo), 401, 'USUARIO_INACTIVO');
    });

    it('admin de una clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
      esperarError(await pedir('GET', RUTA, esc.usuarios.adminS), 403, 'CLINICA_SUSPENDIDA');
    });

    it('personal sin clínica asignada (dato inconsistente) -> 403 SIN_CLINICA, nunca un listado sin filtro', async () => {
      const huerfano = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null });

      esperarError(await pedir('GET', RUTA, huerfano), 403, 'SIN_CLINICA');
    });

    it('el rol se lee de la BD: bajar a un admin a CLIENTE le quita el acceso aunque su token siga vigente', async () => {
      const token = bearer(esc.usuarios.adminA);
      esperarExito(await pedir('GET', RUTA, token));

      await db.usuario.updateMany({ where: { id: esc.usuarios.adminA.id }, data: { rol: 'CLIENTE', clinicaId: null } });

      esperarError(await pedir('GET', RUTA, token), 403, 'ROL_NO_PERMITIDO');
    });
  });

  describe('GET /api/servicios/iconos', () => {
    it('devuelve la lista blanca de 22 iconos', async () => {
      const res = await pedir('GET', `${RUTA}/iconos`, esc.usuarios.adminA);

      const data = esperarExito(res);
      expect(data).toHaveLength(22);
      expect(data).toEqual(ICONOS_ESPERADOS);
      expect(new Set(data).size).toBe(22);
    });

    it.each(['adminA', 'vetA1', 'cliente1', 'superAdmin'])(
      '%s (cualquier usuario autenticado, sin necesitar clínica) -> 200',
      async (clave) => {
        const data = esperarExito(await pedir('GET', `${RUTA}/iconos`, esc.usuarios[clave]));
        expect(data).toHaveLength(22);
      }
    );

    it('sin token -> 401 TOKEN_INVALIDO; token inválido -> 401', async () => {
      esperarError(await pedir('GET', `${RUTA}/iconos`), 401, 'TOKEN_INVALIDO');
      esperarError(await pedir('GET', `${RUTA}/iconos`, 'Bearer basura'), 401, 'TOKEN_INVALIDO');
    });

    it('"iconos" no se interpreta como el :id de un servicio (no da 400 por UUID)', async () => {
      const res = await pedir('GET', `${RUTA}/iconos`, esc.usuarios.adminA);
      expect(res.status).toBe(200);
    });
  });

  describe('GET /api/servicios/:id', () => {
    it('admin: devuelve el servicio de su clínica (también si está inactivo)', async () => {
      const activo = esperarExito(await pedir('GET', `${RUTA}/${esc.servicios.consultaA.id}`, esc.usuarios.adminA));
      expect(activo).toMatchObject({
        id: esc.servicios.consultaA.id,
        clinicaId: esc.clinicas.A.id,
        nombre: 'Consulta general',
        duracionMin: 30,
        precio: 60,
        activo: true,
      });

      const inactivo = esperarExito(await pedir('GET', `${RUTA}/${esc.servicios.vacunaAInactiva.id}`, esc.usuarios.adminA));
      expect(inactivo).toMatchObject({ nombre: 'Vacunación', precio: 45.5, activo: false });
      expect(typeof inactivo.precio).toBe('number');
    });

    it('veterinario de la clínica: 200', async () => {
      const data = esperarExito(await pedir('GET', `${RUTA}/${esc.servicios.cirugiaA.id}`, esc.usuarios.vetA1));
      expect(data).toMatchObject({ nombre: 'Cirugía', duracionMin: 90, precio: 350 });
    });

    it('UUID válido que no existe -> 404 SERVICIO_NO_ENCONTRADO', async () => {
      esperarError(await pedir('GET', `${RUTA}/${idInexistente()}`, esc.usuarios.adminA), 404, 'SERVICIO_NO_ENCONTRADO');
    });

    it.each(['x', '123', '00000000-0000-0000-0000-00000000000g', "1' OR '1'='1", 'iconos-no'])(
      'id mal formado (%s) -> 400 VALIDATION_ERROR sobre el campo id',
      async (id) => {
        const error = esperarError(await pedir('GET', `${RUTA}/${encodeURIComponent(id)}`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
        expect(campos(error)).toEqual(['id']);
      }
    );

    it.each([
      ['cliente', 'cliente1'],
      ['super admin', 'superAdmin'],
    ])('%s -> 403 ROL_NO_PERMITIDO (antes de validar el id)', async (_nombre, clave) => {
      esperarError(await pedir('GET', `${RUTA}/${esc.servicios.consultaA.id}`, esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
      esperarError(await pedir('GET', `${RUTA}/no-es-uuid`, esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
    });

    it('sin token -> 401 TOKEN_INVALIDO (antes de validar el id)', async () => {
      esperarError(await pedir('GET', `${RUTA}/${esc.servicios.consultaA.id}`), 401, 'TOKEN_INVALIDO');
      esperarError(await pedir('GET', `${RUTA}/no-es-uuid`), 401, 'TOKEN_INVALIDO');
    });
  });
});

// =============================================================================================
// ALTA
// =============================================================================================
describe('POST /api/servicios (alta)', () => {
  const crear = (body, quien = esc.usuarios.adminA) => pedir('POST', RUTA, quien, body);

  describe('caso feliz', () => {
    it('201 "Servicio creado" con los defaults (30 min, activo, sin precio ni descripción) y clinicaId del token', async () => {
      const antes = servicios();

      const res = await crear({ ...NUEVO });

      const data = esperarExito(res, 201);
      expect(res.body.message).toBe('Servicio creado');
      expect(data).toEqual({
        id: expect.any(String),
        clinicaId: esc.clinicas.A.id,
        nombre: 'Rayos X',
        descripcion: null,
        nombreIcono: 'Scan',
        etiqueta: null,
        duracionMin: 30,
        precio: null,
        activo: true,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });

      // Estado de la BD: una fila nueva en la clínica A y nada más cambió.
      const despues = servicios();
      expect(despues).toHaveLength(antes.length + 1);
      expect(despues.filter((s) => s.id !== data.id)).toEqual(antes);
      expect(filaDe(data.id)).toMatchObject({ clinicaId: esc.clinicas.A.id, nombre: 'Rayos X', duracionMin: 30, activo: true, precio: null });
    });

    it('con todos los campos: se recortan nombre y descripción y el precio vuelve como número', async () => {
      const res = await crear({
        nombre: '  Baño y corte  ',
        descripcion: '  Incluye secado  ',
        nombreIcono: 'Bath',
        duracionMin: 45,
        precio: 19.99,
        activo: false,
      });

      const data = esperarExito(res, 201);
      expect(data).toMatchObject({
        clinicaId: esc.clinicas.A.id,
        nombre: 'Baño y corte',
        descripcion: 'Incluye secado',
        nombreIcono: 'Bath',
        duracionMin: 45,
        precio: 19.99,
        activo: false,
      });
      expect(typeof data.precio).toBe('number');
      expect(res.text).not.toMatch(/"precio":"/);
      expect(Number(filaDe(data.id).precio)).toBe(19.99);
      expect(filaDe(data.id).activo).toBe(false);
    });

    it('el servicio creado aparece en el listado de su clínica y NO en el de la otra', async () => {
      const { id } = esperarExito(await crear({ ...NUEVO }), 201);

      expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA)).map((s) => s.id)).toContain(id);
      expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.adminB)).map((s) => s.id)).not.toContain(id);
      esperarError(await pedir('GET', `${RUTA}/${id}`, esc.usuarios.adminB), 404, 'SERVICIO_NO_ENCONTRADO');
    });

    it('el admin de B crea en B (clinicaId de su propio usuario)', async () => {
      const data = esperarExito(await crear({ ...NUEVO }, esc.usuarios.adminB), 201);

      expect(data.clinicaId).toBe(esc.clinicas.B.id);
      expect(filaDe(data.id).clinicaId).toBe(esc.clinicas.B.id);
    });

    it('un token que falsifica otra clínica en su payload no cambia dónde se crea (manda la BD)', async () => {
      const res = await pedir('POST', RUTA, bearer(esc.usuarios.adminA, { payload: { clinicaId: esc.clinicas.B.id, rol: 'SUPER_ADMIN' } }), { ...NUEVO });

      expect(esperarExito(res, 201).clinicaId).toBe(esc.clinicas.A.id);
    });

    it('un servicio creado como inactivo sale con ?activo=false y no con ?activo=true', async () => {
      const { id } = esperarExito(await crear({ ...NUEVO, activo: false }), 201);

      expect(esperarExito(await pedir('GET', `${RUTA}?activo=false`, esc.usuarios.adminA)).map((s) => s.id)).toContain(id);
      expect(esperarExito(await pedir('GET', `${RUTA}?activo=true`, esc.usuarios.adminA)).map((s) => s.id)).not.toContain(id);
    });

    it.each([
      ['omitida', undefined, null],
      ['null', null, null],
      ['cadena vacía', '', null],
      ['solo espacios', '     ', null],
      ['con texto (se recorta)', '  Revisión  ', 'Revisión'],
    ])('descripción %s -> %p', async (_nombre, descripcion, esperada) => {
      const data = esperarExito(await crear({ ...NUEVO, descripcion }), 201);

      expect(data.descripcion).toBe(esperada);
      expect(filaDe(data.id).descripcion).toBe(esperada);
    });

    it.each([
      ['omitido', undefined, null],
      ['null', null, null],
      ['0 (gratis)', 0, 0],
      ['19.99', 19.99, 19.99],
      ['0.01', 0.01, 0.01],
      ['60 (entero)', 60, 60],
    ])('precio %s -> %p', async (_nombre, precio, esperado) => {
      const data = esperarExito(await crear({ ...NUEVO, precio }), 201);

      expect(data.precio).toBe(esperado);
      const guardado = filaDe(data.id).precio;
      expect(guardado === null ? null : Number(guardado)).toBe(esperado);
    });

    it.each([
      ['duración mínima (5)', { duracionMin: 5 }],
      ['duración máxima (480)', { duracionMin: 480 }],
      ['precio 0', { precio: 0 }],
      ['precio 19.99', { precio: 19.99 }],
      ['precio máximo (99999999.99)', { precio: 99999999.99 }],
      ['nombre de 2 caracteres (mínimo)', { nombre: 'Rx' }],
      ['nombre de 80 caracteres (máximo)', { nombre: 'N'.repeat(80) }],
      ['descripción de 500 caracteres (máximo)', { descripcion: 'd'.repeat(500) }],
    ])('límite válido: %s -> 201', async (_nombre, cambio) => {
      const res = await crear({ ...NUEVO, ...cambio });

      const data = esperarExito(res, 201);
      for (const [clave, valor] of Object.entries(cambio)) expect(data[clave]).toBe(valor);
    });

    it('acepta los 22 iconos de la lista blanca', async () => {
      const rechazados = [];
      for (const [i, icono] of ICONOS_ESPERADOS.entries()) {
        const res = await crear({ nombre: `Servicio con ${icono} ${i}`, nombreIcono: icono });
        if (res.status !== 201) rechazados.push(`${icono}: ${res.status}`);
      }

      expect(rechazados).toEqual([]);
      expect(servicios().filter((s) => s.clinicaId === esc.clinicas.A.id)).toHaveLength(3 + 22);
    });
  });

  describe('el tenant sale del token, nunca del body (campos prohibidos)', () => {
    it.each([
      ['clinicaId de OTRA clínica (B)', () => ({ clinicaId: esc.clinicas.B.id }), 'clinicaId'],
      ['clinicaId de la propia clínica (A)', () => ({ clinicaId: esc.clinicas.A.id }), 'clinicaId'],
      ['clinicaId nulo', () => ({ clinicaId: null }), 'clinicaId'],
      ['id impuesto por el cliente', () => ({ id: crypto.randomUUID() }), 'id'],
      ['createdAt', () => ({ createdAt: '2020-01-01T00:00:00.000Z' }), 'createdAt'],
      ['campo desconocido', () => ({ colorFavorito: 'azul' }), 'colorFavorito'],
    ])('body con %s -> 400 VALIDATION_ERROR y NO se crea ninguna fila', async (_nombre, extra, campo) => {
      const antes = servicios();

      const res = await crear({ ...NUEVO, ...extra() });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(servicios()).toEqual(antes);
      expect(servicios().filter((s) => s.nombre === NUEVO.nombre)).toEqual([]);
    });
  });

  describe('nombre duplicado dentro de la clínica (sin distinguir mayúsculas)', () => {
    it.each([
      ['mismo nombre exacto', 'Consulta general'],
      ['otra capitalización', 'consulta GENERAL'],
      ['con espacios alrededor (se recorta)', '  Consulta General  '],
      ['nombre de un servicio INACTIVO de la misma clínica', 'VACUNACIÓN'],
    ])('%s -> 409 SERVICIO_DUPLICADO y no se crea fila', async (_nombre, nombre) => {
      const antes = servicios();

      const res = await crear({ nombre, nombreIcono: 'Dog' });

      esperarError(res, 409, 'SERVICIO_DUPLICADO');
      expect(servicios()).toEqual(antes);
    });

    it('el mismo nombre en OTRA clínica sí se permite (la unicidad es por clínica)', async () => {
      const res = await crear({ nombre: 'consulta GENERAL', nombreIcono: 'Dog' }, esc.usuarios.adminB);

      const data = esperarExito(res, 201);
      expect(data.clinicaId).toBe(esc.clinicas.B.id);
      expect(servicios().filter((s) => s.nombre.toLowerCase() === 'consulta general')).toHaveLength(2);
    });

    it('y al revés: A puede usar un nombre que ya tiene B', async () => {
      esperarExito(await crear({ nombre: 'Peluquería', nombreIcono: 'Scissors' }), 201);
    });

    it('carrera: P2002 al crear (inyectado) -> 409 SERVICIO_DUPLICADO (no el DUPLICADO genérico) y sin fila', async () => {
      const antes = servicios();
      db.$failNext('servicio', 'create', errorPrisma('P2002', { target: ['clinica_id', 'nombre'] }));

      const res = await crear({ ...NUEVO });

      const error = esperarError(res, 409, 'SERVICIO_DUPLICADO');
      expect(error.details).toBeUndefined();
      expect(servicios()).toEqual(antes);
    });

    it('carrera real: el chequeo previo no ve el duplicado y la restricción única de la BD lo ataja -> 409 SERVICIO_DUPLICADO', async () => {
      const antes = servicios();
      // existeNombre() "no ve" 'Cirugía' (otra petición la creó justo después): findFirst -> null.
      jest.spyOn(db.servicio, 'findFirst').mockResolvedValueOnce(null);

      const res = await crear({ nombre: 'Cirugía', nombreIcono: 'Bandage' });

      esperarError(res, 409, 'SERVICIO_DUPLICADO');
      expect(servicios()).toEqual(antes);
    });

    it('dos altas simultáneas con el mismo nombre: una gana (201) y la otra pierde (409), una sola fila', async () => {
      const [a, b] = await Promise.all([crear({ ...NUEVO }), crear({ ...NUEVO })]);

      expect([a.status, b.status].sort()).toEqual([201, 409]);
      esperarError(a.status === 409 ? a : b, 409, 'SERVICIO_DUPLICADO');
      expect(servicios().filter((s) => s.nombre === 'Rayos X')).toHaveLength(1);
    });

    it('un error inesperado al crear (no P2002) -> 500 ERROR_INTERNO sin filtrar el detalle', async () => {
      silenciarConsola();
      const antes = servicios();
      db.$failNext('servicio', 'create', new Error('disco lleno'));

      const res = await crear({ ...NUEVO });

      const error = esperarError(res, 500, 'ERROR_INTERNO');
      expect(error.details).toBeUndefined();
      expect(res.text).not.toContain('disco lleno');
      expect(servicios()).toEqual(antes);
    });

    it('otro código Prisma (P2003) no se confunde con duplicado: lo traduce el errorHandler a 409 EN_USO', async () => {
      db.$failNext('servicio', 'create', errorPrisma('P2003'));

      esperarError(await crear({ ...NUEVO }), 409, 'EN_USO');
    });
  });

  describe('validación del body (400 VALIDATION_ERROR y la BD no cambia)', () => {
    const MIN_NOMBRE = 'A';
    it.each([
      // icono
      ['icono fuera de la lista (Unicorn)', { nombreIcono: 'Unicorn' }, 'nombreIcono'],
      ['icono en minúsculas', { nombreIcono: 'stethoscope' }, 'nombreIcono'],
      ['icono numérico', { nombreIcono: 7 }, 'nombreIcono'],
      ['icono null', { nombreIcono: null }, 'nombreIcono'],
      ['icono ausente', { nombreIcono: undefined }, 'nombreIcono'],
      // duración
      ['duración 7 (no múltiplo de 5)', { duracionMin: 7 }, 'duracionMin'],
      ['duración 4 (bajo el mínimo)', { duracionMin: 4 }, 'duracionMin'],
      ['duración 0', { duracionMin: 0 }, 'duracionMin'],
      ['duración negativa', { duracionMin: -5 }, 'duracionMin'],
      ['duración 500 (sobre el máximo)', { duracionMin: 500 }, 'duracionMin'],
      ['duración 485 (múltiplo de 5 pero sobre 480)', { duracionMin: 485 }, 'duracionMin'],
      ['duración 2.5 (decimal)', { duracionMin: 2.5 }, 'duracionMin'],
      ['duración 32.5 (decimal)', { duracionMin: 32.5 }, 'duracionMin'],
      ['duración como texto', { duracionMin: '30' }, 'duracionMin'],
      ['duración null', { duracionMin: null }, 'duracionMin'],
      // precio
      ['precio negativo (-1)', { precio: -1 }, 'precio'],
      ['precio con 3 decimales (1.234)', { precio: 1.234 }, 'precio'],
      ['precio con 3 decimales (0.001)', { precio: 0.001 }, 'precio'],
      ['precio sobre el máximo', { precio: 100000000 }, 'precio'],
      ['precio como texto', { precio: '19.99' }, 'precio'],
      ['precio no numérico', { precio: 'abc' }, 'precio'],
      // nombre
      ['nombre de 1 carácter', { nombre: MIN_NOMBRE }, 'nombre'],
      ['nombre de 1 carácter con espacios (se recorta)', { nombre: '  A  ' }, 'nombre'],
      ['nombre vacío', { nombre: '' }, 'nombre'],
      ['nombre solo espacios', { nombre: '      ' }, 'nombre'],
      ['nombre de 81 caracteres', { nombre: 'N'.repeat(81) }, 'nombre'],
      ['nombre numérico', { nombre: 123 }, 'nombre'],
      ['nombre null', { nombre: null }, 'nombre'],
      ['nombre ausente', { nombre: undefined }, 'nombre'],
      // descripción y activo
      ['descripción de 501 caracteres', { descripcion: 'd'.repeat(501) }, 'descripcion'],
      ['descripción numérica', { descripcion: 5 }, 'descripcion'],
      ['activo como texto', { activo: 'true' }, 'activo'],
      ['activo numérico', { activo: 1 }, 'activo'],
      ['activo null', { activo: null }, 'activo'],
    ])('%s', async (_nombre, cambio, campo) => {
      const antes = servicios();

      const res = await crear({ ...NUEVO, ...cambio });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(servicios()).toEqual(antes);
    });

    it('body vacío: reúne los errores de los campos obligatorios (nombre e icono)', async () => {
      const error = esperarError(await crear({}), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(expect.arrayContaining(['nombre', 'nombreIcono']));
    });

    it('varios campos inválidos a la vez se informan todos en una sola respuesta', async () => {
      const error = esperarError(
        await crear({ nombre: 'A', nombreIcono: 'Unicorn', duracionMin: 7, precio: -1 }),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toEqual(expect.arrayContaining(['nombre', 'nombreIcono', 'duracionMin', 'precio']));
    });

    it('petición sin cuerpo -> 400 VALIDATION_ERROR', async () => {
      esperarError(await pedir('POST', RUTA, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
    });

    it('la validación ocurre antes de tocar la BD (ni consulta de duplicados ni inserción)', async () => {
      const buscar = jest.spyOn(db.servicio, 'findFirst');
      const insertar = jest.spyOn(db.servicio, 'create');

      await crear({ ...NUEVO, duracionMin: 7 });

      expect(buscar).not.toHaveBeenCalled();
      expect(insertar).not.toHaveBeenCalled();
    });
  });
});

// =============================================================================================
// CONTROL DE ACCESO EN ESCRITURA (POST / PUT / PATCH / DELETE)
// =============================================================================================
const ESCRITURAS = [
  ['POST', () => RUTA, () => ({ ...NUEVO })],
  ['PUT', () => `${RUTA}/${esc.servicios.consultaA.id}`, () => ({ nombre: 'Renombrado', nombreIcono: 'Dog' })],
  ['PATCH', () => `${RUTA}/${esc.servicios.consultaA.id}/estado`, () => ({ activo: false })],
  ['DELETE', () => `${RUTA}/${esc.servicios.consultaA.id}`, () => undefined],
];

describe.each(ESCRITURAS)('control de acceso: %s', (metodo, ruta, cuerpo) => {
  const lanzar = (quien) => pedir(metodo, ruta(), quien, cuerpo());

  it.each([
    ['veterinario de la misma clínica', 'vetA1'],
    ['cliente', 'cliente1'],
    ['super admin', 'superAdmin'],
  ])('%s -> 403 ROL_NO_PERMITIDO y la BD no cambia', async (_nombre, clave) => {
    const antes = servicios();

    const res = await lanzar(esc.usuarios[clave]);

    esperarError(res, 403, 'ROL_NO_PERMITIDO');
    expect(res.body).not.toHaveProperty('data');
    expect(servicios()).toEqual(antes);
  });

  it('sin token -> 401 TOKEN_INVALIDO y la BD no cambia', async () => {
    const antes = servicios();

    esperarError(await lanzar(undefined), 401, 'TOKEN_INVALIDO');
    expect(servicios()).toEqual(antes);
  });

  it('token inválido -> 401 TOKEN_INVALIDO', async () => {
    esperarError(await lanzar('Bearer basura'), 401, 'TOKEN_INVALIDO');
  });

  it('admin desactivado -> 401 USUARIO_INACTIVO y la BD no cambia', async () => {
    await db.usuario.updateMany({ where: { id: esc.usuarios.adminA.id }, data: { activo: false } });
    const antes = servicios();

    esperarError(await lanzar(esc.usuarios.adminA), 401, 'USUARIO_INACTIVO');
    expect(servicios()).toEqual(antes);
  });

  it('admin de una clínica suspendida -> 403 CLINICA_SUSPENDIDA y no escribe nada', async () => {
    const antes = servicios();

    esperarError(await pedir(metodo, ruta(), esc.usuarios.adminS, cuerpo()), 403, 'CLINICA_SUSPENDIDA');
    expect(servicios()).toEqual(antes);
  });

  it('admin sin clínica asignada (dato inconsistente) -> 403 SIN_CLINICA y no escribe nada', async () => {
    const huerfano = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null });
    const antes = servicios();

    esperarError(await lanzar(huerfano), 403, 'SIN_CLINICA');
    expect(servicios()).toEqual(antes);
  });
});

describe('orden de los middlewares en escritura: autenticar -> autorizar -> tenant -> validar', () => {
  it('cliente con body inválido -> 403 (no 400): el rol se comprueba antes que el body', async () => {
    esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1, { nombre: 'A' }), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('PUT', `${RUTA}/no-es-uuid`, esc.usuarios.vetA1, { nombre: 'A' }), 403, 'ROL_NO_PERMITIDO');
  });

  it('sin token con body inválido -> 401 (no 400)', async () => {
    esperarError(await pedir('POST', RUTA, undefined, { nombre: 'A' }), 401, 'TOKEN_INVALIDO');
  });

  it('admin sin clínica con body inválido -> 403 SIN_CLINICA (no 400)', async () => {
    const huerfano = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null });

    esperarError(await pedir('POST', RUTA, huerfano, { nombre: 'A' }), 403, 'SIN_CLINICA');
  });
});

// =============================================================================================
// MODIFICACIÓN: PUT
// =============================================================================================
describe('PUT /api/servicios/:id (reemplazo)', () => {
  const reemplazar = (id, body, quien = esc.usuarios.adminA) => pedir('PUT', `${RUTA}/${id}`, quien, body);

  describe('caso feliz', () => {
    it('200 "Servicio actualizado": reemplaza todos los campos editables y devuelve el servicio resultante', async () => {
      const id = esc.servicios.consultaA.id;
      const antes = servicios();

      const res = await reemplazar(id, {
        nombre: '  Consulta completa ',
        descripcion: ' Revisión integral ',
        nombreIcono: 'Dog',
        duracionMin: 45,
        precio: 80.5,
      });

      const data = esperarExito(res);
      expect(res.body.message).toBe('Servicio actualizado');
      expect(data).toMatchObject({
        id,
        clinicaId: esc.clinicas.A.id,
        nombre: 'Consulta completa',
        descripcion: 'Revisión integral',
        nombreIcono: 'Dog',
        duracionMin: 45,
        precio: 80.5,
        activo: true,
      });
      expect(typeof data.precio).toBe('number');

      const fila = filaDe(id);
      expect(fila).toMatchObject({ nombre: 'Consulta completa', descripcion: 'Revisión integral', nombreIcono: 'Dog', duracionMin: 45 });
      expect(Number(fila.precio)).toBe(80.5);
      // Lo que no es editable por PUT se conserva y los demás servicios no se tocan.
      expect(fila.createdAt).toEqual(antes.find((s) => s.id === id).createdAt);
      expect(fila.clinicaId).toBe(esc.clinicas.A.id);
      expect(servicios().filter((s) => s.id !== id)).toEqual(antes.filter((s) => s.id !== id));
    });

    it('PUT es REEMPLAZO: los opcionales omitidos quedan en null (descripción, precio) y la duración vuelve a 30', async () => {
      const completo = crearServicio(db, esc.clinicas.A.id, {
        nombre: 'Completo',
        descripcion: 'Con todo',
        nombreIcono: 'Dog',
        duracionMin: 60,
        precio: 99.5,
      });

      const data = esperarExito(await reemplazar(completo.id, { nombre: 'Completo', nombreIcono: 'Cat' }));

      expect(data).toMatchObject({ descripcion: null, precio: null, duracionMin: 30, nombreIcono: 'Cat' });
      expect(filaDe(completo.id)).toMatchObject({ descripcion: null, precio: null, duracionMin: 30, nombreIcono: 'Cat' });
    });

    it('descripción y precio explícitamente null también los limpian', async () => {
      const completo = crearServicio(db, esc.clinicas.A.id, { nombre: 'Completo', descripcion: 'x', precio: 10 });

      const data = esperarExito(await reemplazar(completo.id, { nombre: 'Completo', nombreIcono: 'Dog', descripcion: null, precio: null }));

      expect(data).toMatchObject({ descripcion: null, precio: null });
    });

    it.each([
      ['cadena vacía', ''],
      ['solo espacios', '    '],
    ])('descripción %s -> null', async (_nombre, descripcion) => {
      const completo = crearServicio(db, esc.clinicas.A.id, { nombre: 'Completo', descripcion: 'x' });

      const data = esperarExito(await reemplazar(completo.id, { nombre: 'Completo', nombreIcono: 'Dog', descripcion }));

      expect(data.descripcion).toBeNull();
    });

    it('PUT no cambia el estado activo (eso va por PATCH): un servicio inactivo sigue inactivo', async () => {
      const id = esc.servicios.vacunaAInactiva.id;

      const data = esperarExito(await reemplazar(id, { nombre: 'Vacunación', nombreIcono: 'Syringe' }));

      expect(data.activo).toBe(false);
      expect(filaDe(id).activo).toBe(false);
    });

    it('conservar el propio nombre es válido (no choca consigo mismo), también con otra capitalización', async () => {
      const id = esc.servicios.consultaA.id;

      esperarExito(await reemplazar(id, { nombre: 'Consulta general', nombreIcono: 'Stethoscope' }));
      const data = esperarExito(await reemplazar(id, { nombre: 'CONSULTA GENERAL', nombreIcono: 'Stethoscope' }));

      expect(data.nombre).toBe('CONSULTA GENERAL');
      expect(filaDe(id).nombre).toBe('CONSULTA GENERAL');
    });

    it('renombrar a un nombre que usa OTRA clínica sí se permite', async () => {
      const data = esperarExito(await reemplazar(esc.servicios.consultaA.id, { nombre: 'peluquería', nombreIcono: 'Scissors' }));

      expect(data.nombre).toBe('peluquería');
      expect(filaDe(esc.servicios.peluqueriaB.id).nombre).toBe('Peluquería'); // el de B, intacto
    });

    it('un veterinario no puede modificar (403) y un cliente tampoco: la fila no cambia', async () => {
      const antes = filaDe(esc.servicios.consultaA.id);

      esperarError(await reemplazar(esc.servicios.consultaA.id, { nombre: 'Hackeado', nombreIcono: 'Dog' }, esc.usuarios.vetA1), 403, 'ROL_NO_PERMITIDO');
      esperarError(await reemplazar(esc.servicios.consultaA.id, { nombre: 'Hackeado', nombreIcono: 'Dog' }, esc.usuarios.cliente1), 403, 'ROL_NO_PERMITIDO');
      expect(filaDe(esc.servicios.consultaA.id)).toEqual(antes);
    });
  });

  describe('nombre duplicado', () => {
    it.each([
      ['nombre de otro servicio de la clínica', 'Cirugía'],
      ['otra capitalización', 'cirugía'],
      ['con espacios alrededor', '  CIRUGÍA '],
      ['nombre de un servicio inactivo de la clínica', 'vacunación'],
    ])('renombrar a %s -> 409 SERVICIO_DUPLICADO y todo queda igual', async (_nombre, nombre) => {
      const antes = servicios();

      const res = await reemplazar(esc.servicios.consultaA.id, { nombre, nombreIcono: 'Dog' });

      esperarError(res, 409, 'SERVICIO_DUPLICADO');
      expect(servicios()).toEqual(antes);
    });

    it('carrera: P2002 al actualizar (inyectado) -> 409 SERVICIO_DUPLICADO (no el DUPLICADO genérico)', async () => {
      const antes = servicios();
      db.$failNext('servicio', 'updateMany', errorPrisma('P2002', { target: ['clinica_id', 'nombre'] }));

      const res = await reemplazar(esc.servicios.consultaA.id, { nombre: 'Nuevo nombre', nombreIcono: 'Dog' });

      const error = esperarError(res, 409, 'SERVICIO_DUPLICADO');
      expect(error.details).toBeUndefined();
      expect(servicios()).toEqual(antes);
    });

    it('carrera real: el chequeo previo no ve el duplicado y la restricción única atrapa el UPDATE -> 409 SERVICIO_DUPLICADO', async () => {
      const antes = servicios();
      const real = db.servicio.findFirst;
      jest
        .spyOn(db.servicio, 'findFirst')
        .mockImplementationOnce(real) // 1.ª consulta (¿existe el servicio?): real
        .mockResolvedValueOnce(null); // 2.ª consulta (¿nombre ocupado?): "no lo ve"

      const res = await reemplazar(esc.servicios.consultaA.id, { nombre: 'Cirugía', nombreIcono: 'Dog' });

      esperarError(res, 409, 'SERVICIO_DUPLICADO');
      expect(servicios()).toEqual(antes);
    });

    it('un error inesperado al actualizar (no P2002) -> 500 ERROR_INTERNO y la fila no cambia', async () => {
      silenciarConsola();
      const antes = servicios();
      db.$failNext('servicio', 'updateMany', new Error('boom'));

      esperarError(await reemplazar(esc.servicios.consultaA.id, { nombre: 'Otro', nombreIcono: 'Dog' }), 500, 'ERROR_INTERNO');
      expect(servicios()).toEqual(antes);
    });
  });

  describe('recurso inexistente', () => {
    it('UUID válido que no existe -> 404 SERVICIO_NO_ENCONTRADO', async () => {
      esperarError(await reemplazar(idInexistente(), { nombre: 'Algo', nombreIcono: 'Dog' }), 404, 'SERVICIO_NO_ENCONTRADO');
    });

    it('el servicio desaparece entre la comprobación y el UPDATE (count 0) -> 404 SERVICIO_NO_ENCONTRADO', async () => {
      const antes = servicios();
      jest.spyOn(db.servicio, 'updateMany').mockResolvedValueOnce({ count: 0 });

      const res = await reemplazar(esc.servicios.consultaA.id, { nombre: 'Otro', nombreIcono: 'Dog' });

      esperarError(res, 404, 'SERVICIO_NO_ENCONTRADO');
      expect(servicios()).toEqual(antes);
    });
  });

  describe('validación (400 VALIDATION_ERROR y la fila no cambia)', () => {
    it.each([
      ['nombre de 1 carácter', { nombre: 'A' }, 'nombre'],
      ['nombre de 81 caracteres', { nombre: 'N'.repeat(81) }, 'nombre'],
      ['nombre ausente', { nombre: undefined }, 'nombre'],
      ['icono fuera de la lista', { nombreIcono: 'Unicorn' }, 'nombreIcono'],
      ['icono ausente', { nombreIcono: undefined }, 'nombreIcono'],
      ['duración 7', { duracionMin: 7 }, 'duracionMin'],
      ['duración 500', { duracionMin: 500 }, 'duracionMin'],
      ['duración 2.5', { duracionMin: 2.5 }, 'duracionMin'],
      ['precio negativo', { precio: -1 }, 'precio'],
      ['precio con 3 decimales', { precio: 1.234 }, 'precio'],
      ['descripción de 501 caracteres', { descripcion: 'd'.repeat(501) }, 'descripcion'],
      ['clinicaId en el body (otra clínica)', () => ({ clinicaId: esc.clinicas.B.id }), 'clinicaId'],
      ['clinicaId en el body (la propia)', () => ({ clinicaId: esc.clinicas.A.id }), 'clinicaId'],
      ['activo en el body (eso va por PATCH)', { activo: false }, 'activo'],
      ['id en el body', () => ({ id: crypto.randomUUID() }), 'id'],
    ])('%s', async (_nombre, cambio, campo) => {
      const antes = servicios();
      const extra = typeof cambio === 'function' ? cambio() : cambio;

      const res = await reemplazar(esc.servicios.consultaA.id, { nombre: 'Nuevo nombre', nombreIcono: 'Dog', ...extra });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(servicios()).toEqual(antes);
    });

    it('id mal formado -> 400 sobre el campo id', async () => {
      const error = esperarError(await reemplazar('no-es-uuid', { nombre: 'Algo', nombreIcono: 'Dog' }), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['id']);
    });

    it('id y body inválidos a la vez: se informan los errores de params y de body juntos', async () => {
      const error = esperarError(await reemplazar('no-es-uuid', { nombre: 'A', nombreIcono: 'Unicorn' }), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(expect.arrayContaining(['id', 'nombre', 'nombreIcono']));
    });

    it('petición sin cuerpo -> 400 VALIDATION_ERROR', async () => {
      esperarError(await pedir('PUT', `${RUTA}/${esc.servicios.consultaA.id}`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
    });
  });
});

// =============================================================================================
// MODIFICACIÓN: PATCH /:id/estado
// =============================================================================================
describe('PATCH /api/servicios/:id/estado', () => {
  const cambiar = (id, body, quien = esc.usuarios.adminA) => pedir('PATCH', `${RUTA}/${id}/estado`, quien, body);

  it('desactivar -> 200 "Servicio desactivado" y la fila queda inactiva (lo demás intacto)', async () => {
    const id = esc.servicios.consultaA.id;
    const antes = filaDe(id);

    const res = await cambiar(id, { activo: false });

    const data = esperarExito(res);
    expect(res.body.message).toBe('Servicio desactivado');
    expect(data).toMatchObject({ id, activo: false, nombre: antes.nombre, duracionMin: antes.duracionMin, precio: 60 });
    expect(filaDe(id)).toMatchObject({ activo: false, nombre: antes.nombre, clinicaId: antes.clinicaId });
    expect(Number(filaDe(id).precio)).toBe(60);
  });

  it('activar -> 200 "Servicio activado" y la fila queda activa', async () => {
    const id = esc.servicios.vacunaAInactiva.id;

    const res = await cambiar(id, { activo: true });

    const data = esperarExito(res);
    expect(res.body.message).toBe('Servicio activado');
    expect(data.activo).toBe(true);
    expect(filaDe(id).activo).toBe(true);
  });

  it('es idempotente: activar uno ya activo -> 200 "Servicio activado"', async () => {
    const res = await cambiar(esc.servicios.consultaA.id, { activo: true });

    esperarExito(res);
    expect(res.body.message).toBe('Servicio activado');
    expect(filaDe(esc.servicios.consultaA.id).activo).toBe(true);
  });

  it('desactivar y reactivar se refleja en los filtros ?activo', async () => {
    const id = esc.servicios.consultaA.id;

    esperarExito(await cambiar(id, { activo: false }));
    expect(nombres(esperarExito(await pedir('GET', `${RUTA}?activo=true`, esc.usuarios.adminA)))).toEqual(['Cirugía']);
    expect(nombres(esperarExito(await pedir('GET', `${RUTA}?activo=false`, esc.usuarios.adminA)))).toEqual(['Consulta general', 'Vacunación']);

    esperarExito(await cambiar(id, { activo: true }));
    expect(nombres(esperarExito(await pedir('GET', `${RUTA}?activo=true`, esc.usuarios.adminA)))).toEqual(['Cirugía', 'Consulta general']);
  });

  it('desactivar NO cancela las citas existentes (solo bloquea reservas nuevas)', async () => {
    const cita = citaSobre(esc.servicios.consultaA, { estado: 'CONFIRMADA' });

    esperarExito(await cambiar(esc.servicios.consultaA.id, { activo: false }));

    const citas = db.$tabla('cita');
    expect(citas).toHaveLength(1);
    expect(citas[0]).toMatchObject({ id: cita.id, estado: 'CONFIRMADA', servicioId: esc.servicios.consultaA.id });
  });

  it('un servicio desactivado deja de aparecer en el catálogo público y reaparece al activarlo', async () => {
    const id = esc.servicios.consultaA.id;

    esperarExito(await cambiar(id, { activo: false }));
    expect(nombres(esperarExito(await pedir('GET', RUTA_PUBLICA(esc.clinicas.A.id))))).toEqual(['Cirugía']);

    esperarExito(await cambiar(id, { activo: true }));
    expect(nombres(esperarExito(await pedir('GET', RUTA_PUBLICA(esc.clinicas.A.id))))).toEqual(['Cirugía', 'Consulta general']);
  });

  it.each([
    ['body vacío', {}, 'activo'],
    ['activo como texto "false"', { activo: 'false' }, 'activo'],
    ['activo como texto "true"', { activo: 'true' }, 'activo'],
    ['activo numérico', { activo: 0 }, 'activo'],
    ['activo null', { activo: null }, 'activo'],
    ['campo extra además de activo', { activo: false, nombre: 'Colado' }, 'nombre'],
    ['clinicaId en el body', () => ({ activo: false, clinicaId: esc.clinicas.B.id }), 'clinicaId'],
  ])('%s -> 400 VALIDATION_ERROR y la fila no cambia', async (_nombre, body, campo) => {
    const antes = servicios();

    const res = await cambiar(esc.servicios.consultaA.id, typeof body === 'function' ? body() : body);

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(campos(error)).toContain(campo);
    expect(servicios()).toEqual(antes);
  });

  it('petición sin cuerpo -> 400 VALIDATION_ERROR', async () => {
    esperarError(await pedir('PATCH', `${RUTA}/${esc.servicios.consultaA.id}/estado`, esc.usuarios.adminA), 400, 'VALIDATION_ERROR');
  });

  it('id mal formado -> 400 sobre el campo id', async () => {
    const error = esperarError(await cambiar('no-es-uuid', { activo: false }), 400, 'VALIDATION_ERROR');
    expect(campos(error)).toEqual(['id']);
  });

  it('UUID válido que no existe -> 404 SERVICIO_NO_ENCONTRADO', async () => {
    const antes = servicios();

    esperarError(await cambiar(idInexistente(), { activo: false }), 404, 'SERVICIO_NO_ENCONTRADO');
    expect(servicios()).toEqual(antes);
  });
});

// =============================================================================================
// BORRADO: DELETE
// =============================================================================================
describe('DELETE /api/servicios/:id', () => {
  const borrar = (id, quien = esc.usuarios.adminA) => pedir('DELETE', `${RUTA}/${id}`, quien);

  describe('sin citas', () => {
    it('204 sin cuerpo: la fila desaparece y las demás (de A y de B) quedan intactas', async () => {
      const id = esc.servicios.consultaA.id;
      const antes = servicios();

      const res = await borrar(id);

      expect(esperarExito(res, 204)).toBeUndefined();
      expect(res.text).toBe('');
      expect(servicios()).toEqual(antes.filter((s) => s.id !== id));
    });

    it('también se borra un servicio inactivo sin citas', async () => {
      esperarExito(await borrar(esc.servicios.vacunaAInactiva.id), 204);

      expect(filaDe(esc.servicios.vacunaAInactiva.id)).toBeUndefined();
    });

    it('borrar dos veces: la segunda -> 404 SERVICIO_NO_ENCONTRADO', async () => {
      esperarExito(await borrar(esc.servicios.consultaA.id), 204);

      esperarError(await borrar(esc.servicios.consultaA.id), 404, 'SERVICIO_NO_ENCONTRADO');
    });

    it('las citas de OTRO servicio no impiden el borrado de este', async () => {
      citaSobre(esc.servicios.cirugiaA);

      esperarExito(await borrar(esc.servicios.consultaA.id), 204);

      expect(filaDe(esc.servicios.consultaA.id)).toBeUndefined();
      expect(filaDe(esc.servicios.cirugiaA.id)).toBeDefined();
    });

    it('tras borrar ya no se puede leer (404) ni aparece en el listado', async () => {
      const id = esc.servicios.consultaA.id;

      esperarExito(await borrar(id), 204);

      esperarError(await pedir('GET', `${RUTA}/${id}`, esc.usuarios.adminA), 404, 'SERVICIO_NO_ENCONTRADO');
      expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.adminA)).map((s) => s.id)).not.toContain(id);
    });
  });

  describe('con citas', () => {
    it.each(['PENDIENTE', 'CONFIRMADA', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO'])(
      'una cita %s -> 409 SERVICIO_CON_CITAS: la fila y la cita siguen ahí',
      async (estado) => {
        const cita = citaSobre(esc.servicios.consultaA, { estado });
        const antes = servicios();

        const res = await borrar(esc.servicios.consultaA.id);

        esperarError(res, 409, 'SERVICIO_CON_CITAS');
        expect(servicios()).toEqual(antes);
        expect(db.$tabla('cita').map((c) => c.id)).toEqual([cita.id]);
      }
    );

    it('el conteo previo corta el borrado: con citas ni siquiera se intenta el DELETE (no se depende de la FK)', async () => {
      citaSobre(esc.servicios.consultaA);
      const borrado = jest.spyOn(db.servicio, 'deleteMany');

      esperarError(await borrar(esc.servicios.consultaA.id), 409, 'SERVICIO_CON_CITAS');

      expect(borrado).not.toHaveBeenCalled();
    });

    it('desactivarlo no lo hace borrable mientras tenga citas (solo se puede desactivar)', async () => {
      citaSobre(esc.servicios.consultaA);

      esperarExito(await pedir('PATCH', `${RUTA}/${esc.servicios.consultaA.id}/estado`, esc.usuarios.adminA, { activo: false }));

      esperarError(await borrar(esc.servicios.consultaA.id), 409, 'SERVICIO_CON_CITAS');
    });

    it('carrera: P2003 al borrar (inyectado) -> 409 SERVICIO_CON_CITAS (no el EN_USO genérico) y la fila sigue', async () => {
      const antes = servicios();
      db.$failNext('servicio', 'deleteMany', errorPrisma('P2003', { constraint: 'citas_servicio_id_fkey' }));

      const res = await borrar(esc.servicios.consultaA.id);

      const error = esperarError(res, 409, 'SERVICIO_CON_CITAS');
      expect(error.details).toBeUndefined();
      expect(servicios()).toEqual(antes);
    });

    it('carrera real: se crea una cita entre el conteo y el borrado y la FK (Restrict) lo impide -> 409 SERVICIO_CON_CITAS', async () => {
      citaSobre(esc.servicios.consultaA);
      const antes = servicios();
      jest.spyOn(db.cita, 'count').mockResolvedValueOnce(0); // el conteo "no vio" la cita nueva

      const res = await borrar(esc.servicios.consultaA.id);

      esperarError(res, 409, 'SERVICIO_CON_CITAS');
      expect(servicios()).toEqual(antes);
      expect(db.$tabla('cita')).toHaveLength(1);
    });

    it('un error inesperado al borrar (no P2003) -> 500 ERROR_INTERNO y la fila sigue', async () => {
      silenciarConsola();
      const antes = servicios();
      db.$failNext('servicio', 'deleteMany', new Error('boom'));

      esperarError(await borrar(esc.servicios.consultaA.id), 500, 'ERROR_INTERNO');
      expect(servicios()).toEqual(antes);
    });
  });

  describe('errores', () => {
    it('UUID válido que no existe -> 404 SERVICIO_NO_ENCONTRADO', async () => {
      const antes = servicios();

      esperarError(await borrar(idInexistente()), 404, 'SERVICIO_NO_ENCONTRADO');
      expect(servicios()).toEqual(antes);
    });

    it('id mal formado -> 400 sobre el campo id', async () => {
      const error = esperarError(await borrar('no-es-uuid'), 400, 'VALIDATION_ERROR');
      expect(campos(error)).toEqual(['id']);
    });
  });
});

// =============================================================================================
// AISLAMIENTO ENTRE CLÍNICAS (A y B)
// =============================================================================================
describe('aislamiento entre clínicas', () => {
  const CUERPOS = {
    GET: undefined,
    PUT: { nombre: 'Hackeado', nombreIcono: 'Dog' },
    PATCH: { activo: false },
    DELETE: undefined,
  };
  const sobre = (metodo, id, quien) =>
    pedir(metodo, metodo === 'PATCH' ? `${RUTA}/${id}/estado` : `${RUTA}/${id}`, quien, CUERPOS[metodo]);

  describe.each(['GET', 'PUT', 'PATCH', 'DELETE'])('admin de A intenta %s sobre un servicio de B', (metodo) => {
    it('-> 404 SERVICIO_NO_ENCONTRADO y la fila de B (y toda la BD) queda intacta', async () => {
      const antes = servicios();
      const citasAntes = db.$tabla('cita');

      const res = await sobre(metodo, esc.servicios.peluqueriaB.id, esc.usuarios.adminA);

      esperarError(res, 404, 'SERVICIO_NO_ENCONTRADO');
      expect(filaDe(esc.servicios.peluqueriaB.id)).toEqual(antes.find((s) => s.id === esc.servicios.peluqueriaB.id));
      expect(servicios()).toEqual(antes);
      expect(db.$tabla('cita')).toEqual(citasAntes);
    });

    it('la respuesta es idéntica a la de un id inexistente (no revela que el servicio existe en otra clínica)', async () => {
      const ajeno = await sobre(metodo, esc.servicios.peluqueriaB.id, esc.usuarios.adminA);
      const inexistente = await sobre(metodo, idInexistente(), esc.usuarios.adminA);

      expect(ajeno.status).toBe(inexistente.status);
      expect(ajeno.body).toEqual(inexistente.body);
    });

    it('simétrico: el admin de B tampoco puede tocar los servicios de A', async () => {
      const antes = servicios();

      esperarError(await sobre(metodo, esc.servicios.consultaA.id, esc.usuarios.adminB), 404, 'SERVICIO_NO_ENCONTRADO');
      expect(servicios()).toEqual(antes);
    });

    it('un token con el clinicaId de B falsificado en el payload tampoco abre la puerta (manda la BD)', async () => {
      const antes = servicios();
      const falsificado = bearer(esc.usuarios.adminA, { payload: { clinicaId: esc.clinicas.B.id } });

      esperarError(await sobre(metodo, esc.servicios.peluqueriaB.id, falsificado), 404, 'SERVICIO_NO_ENCONTRADO');
      expect(servicios()).toEqual(antes);
    });
  });

  it('un veterinario de A no puede leer servicios de B (404) y uno de B no puede leer los de A', async () => {
    esperarError(await sobre('GET', esc.servicios.peluqueriaB.id, esc.usuarios.vetA1), 404, 'SERVICIO_NO_ENCONTRADO');
    esperarError(await sobre('GET', esc.servicios.consultaA.id, esc.usuarios.vetB1), 404, 'SERVICIO_NO_ENCONTRADO');
  });

  it('los listados no se cruzan nunca: ninguna clínica ve filas de la otra, con o sin filtros', async () => {
    for (const url of [RUTA, `${RUTA}?activo=true`, `${RUTA}?activo=false`]) {
      const deA = esperarExito(await pedir('GET', url, esc.usuarios.adminA));
      const deB = esperarExito(await pedir('GET', url, esc.usuarios.adminB));

      expect(deA.every((s) => s.clinicaId === esc.clinicas.A.id)).toBe(true);
      expect(deB.every((s) => s.clinicaId === esc.clinicas.B.id)).toBe(true);
    }
  });

  it('un servicio de B con cualquier nombre no bloquea a A, y viceversa (unicidad por clínica)', async () => {
    esperarExito(await pedir('POST', RUTA, esc.usuarios.adminA, { nombre: 'Peluquería', nombreIcono: 'Scissors' }), 201);
    esperarExito(await pedir('POST', RUTA, esc.usuarios.adminB, { nombre: 'Cirugía', nombreIcono: 'Bandage' }), 201);

    expect(servicios().filter((s) => s.clinicaId === esc.clinicas.A.id)).toHaveLength(4);
    expect(servicios().filter((s) => s.clinicaId === esc.clinicas.B.id)).toHaveLength(2);
  });

  describe('segunda barrera: las escrituras llevan clinicaId en el where aunque el chequeo previo falle', () => {
    it('PUT: si la comprobación previa se equivocara y dejara pasar un servicio de B, el UPDATE no lo toca', async () => {
      const antes = servicios();
      // Simula un fallo del filtro de tenant en la 1.ª consulta (findFirst devuelve el servicio de B).
      jest.spyOn(db.servicio, 'findFirst').mockResolvedValueOnce({ id: esc.servicios.peluqueriaB.id });

      const res = await sobre('PUT', esc.servicios.peluqueriaB.id, esc.usuarios.adminA);

      esperarError(res, 404, 'SERVICIO_NO_ENCONTRADO'); // updateMany con clinicaId de A -> count 0
      expect(servicios()).toEqual(antes); // el servicio de B conserva su nombre
      expect(filaDe(esc.servicios.peluqueriaB.id).nombre).toBe('Peluquería');
    });

    it('DELETE: si la comprobación previa dejara pasar un servicio de B, el deleteMany no lo borra', async () => {
      const antes = servicios();
      jest.spyOn(db.servicio, 'findFirst').mockResolvedValueOnce({ id: esc.servicios.peluqueriaB.id });
      const borrado = jest.spyOn(db.servicio, 'deleteMany');

      const res = await sobre('DELETE', esc.servicios.peluqueriaB.id, esc.usuarios.adminA);

      expect(res.status).toBeLessThan(500);
      expect(borrado).toHaveBeenCalledWith({ where: { id: esc.servicios.peluqueriaB.id, clinicaId: esc.clinicas.A.id } });
      expect(servicios()).toEqual(antes); // el servicio de B sigue en la BD
    });

    it('PATCH: el UPDATE va acotado por clinicaId (no hay comprobación previa que lo proteja)', async () => {
      const antes = servicios();
      const actualizar = jest.spyOn(db.servicio, 'updateMany');

      const res = await sobre('PATCH', esc.servicios.peluqueriaB.id, esc.usuarios.adminA);

      esperarError(res, 404, 'SERVICIO_NO_ENCONTRADO');
      expect(actualizar).toHaveBeenCalledWith({
        where: { id: esc.servicios.peluqueriaB.id, clinicaId: esc.clinicas.A.id },
        data: { activo: false },
      });
      expect(servicios()).toEqual(antes);
    });
  });

  it('el conteo de citas al borrar también va acotado por la clínica', async () => {
    const contar = jest.spyOn(db.cita, 'count');

    esperarExito(await pedir('DELETE', `${RUTA}/${esc.servicios.consultaA.id}`, esc.usuarios.adminA), 204);

    expect(contar).toHaveBeenCalledWith({ where: { servicioId: esc.servicios.consultaA.id, clinicaId: esc.clinicas.A.id } });
  });
});

// =============================================================================================
// CATÁLOGO PÚBLICO: GET /api/public/clinicas/:clinicaId/servicios
// =============================================================================================
describe('GET /api/public/clinicas/:clinicaId/servicios (catálogo público)', () => {
  const catalogo = (clinicaId, quien) => pedir('GET', RUTA_PUBLICA(clinicaId), quien);

  it('sin token: solo los servicios ACTIVOS de la clínica, ordenados por nombre, con precio numérico', async () => {
    const res = await catalogo(esc.clinicas.A.id);

    const data = esperarExito(res);
    expect(nombres(data)).toEqual(['Cirugía', 'Consulta general']); // Vacunación está inactiva
    expect(data.map((s) => s.precio)).toEqual([350, 60]);
    expect(res.text).not.toMatch(/"precio":"/);
  });

  it('expone solo los campos del catálogo (sin clinicaId, activo ni fechas)', async () => {
    const data = esperarExito(await catalogo(esc.clinicas.A.id));

    expect(data.find((s) => s.id === esc.servicios.consultaA.id)).toEqual({
      id: esc.servicios.consultaA.id,
      nombre: 'Consulta general',
      descripcion: null,
      nombreIcono: 'Stethoscope',
      etiqueta: null,
      duracionMin: 30,
      precio: 60,
    });
    for (const s of data) {
      expect(Object.keys(s).sort()).toEqual(['descripcion', 'duracionMin', 'etiqueta', 'id', 'nombre', 'nombreIcono', 'precio']);
    }
  });

  it('cada clínica ve solo su catálogo (el de B no incluye lo de A y viceversa)', async () => {
    expect(nombres(esperarExito(await catalogo(esc.clinicas.B.id)))).toEqual(['Peluquería']);
    expect(nombres(esperarExito(await catalogo(esc.clinicas.A.id)))).not.toContain('Peluquería');
  });

  it('es público: no hace falta token y un token (válido, inválido o de cliente) no cambia el resultado', async () => {
    const sinToken = esperarExito(await catalogo(esc.clinicas.A.id));

    expect(esperarExito(await catalogo(esc.clinicas.A.id, 'Bearer basura'))).toEqual(sinToken);
    expect(esperarExito(await catalogo(esc.clinicas.A.id, esc.usuarios.cliente1))).toEqual(sinToken);
    expect(esperarExito(await catalogo(esc.clinicas.A.id, esc.usuarios.adminB))).toEqual(sinToken); // admin de OTRA clínica
  });

  it('un precio nulo y una descripción se devuelven tal cual (null / texto)', async () => {
    crearServicio(db, esc.clinicas.A.id, { nombre: 'Aa gratis', precio: null, descripcion: 'Sin costo' });

    const data = esperarExito(await catalogo(esc.clinicas.A.id));

    expect(data[0]).toMatchObject({ nombre: 'Aa gratis', precio: null, descripcion: 'Sin costo' });
  });

  it('clínica ACTIVA sin servicios activos -> 200 con lista vacía', async () => {
    const C = crearClinica(db);
    crearServicio(db, C.id, { nombre: 'Inactivo', activo: false });

    expect(esperarExito(await catalogo(C.id))).toEqual([]);
  });

  it('clínica SUSPENDIDA -> 404 CLINICA_NO_ENCONTRADA (aunque tenga servicios activos)', async () => {
    crearServicio(db, esc.clinicas.S.id, { nombre: 'Servicio de S' });

    const res = await catalogo(esc.clinicas.S.id);

    esperarError(res, 404, 'CLINICA_NO_ENCONTRADA');
    expect(res.text).not.toContain('Servicio de S');
  });

  it('clínica inexistente -> 404 CLINICA_NO_ENCONTRADA, igual que una suspendida (no se distingue)', async () => {
    const inexistente = await catalogo(idInexistente());
    const suspendida = await catalogo(esc.clinicas.S.id);

    esperarError(inexistente, 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(suspendida, 404, 'CLINICA_NO_ENCONTRADA');
    expect(inexistente.body).toEqual(suspendida.body);
  });

  it('el estado de la clínica se lee en cada petición: suspenderla oculta el catálogo y reactivarla lo devuelve', async () => {
    esperarExito(await catalogo(esc.clinicas.A.id));

    await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { estado: 'SUSPENDIDA' } });
    esperarError(await catalogo(esc.clinicas.A.id), 404, 'CLINICA_NO_ENCONTRADA');

    await db.clinica.updateMany({ where: { id: esc.clinicas.A.id }, data: { estado: 'ACTIVA' } });
    expect(nombres(esperarExito(await catalogo(esc.clinicas.A.id)))).toEqual(['Cirugía', 'Consulta general']);
  });

  it.each(['x', '123', 'clinica-norte', '00000000-0000-0000-0000-00000000000g'])(
    'clinicaId que no es UUID (%s) -> 400 VALIDATION_ERROR sobre clinicaId (aunque sea un slug)',
    async (valor) => {
      const error = esperarError(await pedir('GET', RUTA_PUBLICA(valor)), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['clinicaId']);
    }
  );

  it.each(['post', 'put', 'patch', 'delete'])('%s sobre el catálogo no existe -> 404 RUTA_NO_ENCONTRADA y no escribe nada', async (metodo) => {
    const antes = servicios();

    const res = await pedir(metodo, RUTA_PUBLICA(esc.clinicas.A.id), esc.usuarios.adminA, metodo === 'delete' ? undefined : { ...NUEVO });

    esperarError(res, 404, 'RUTA_NO_ENCONTRADA');
    expect(servicios()).toEqual(antes);
  });

  it('un fallo de la BD al comprobar la clínica -> 500 ERROR_INTERNO sin detalles', async () => {
    silenciarConsola();
    db.$failNext('clinica', 'findFirst', new Error('boom'));

    const res = await catalogo(esc.clinicas.A.id);

    const error = esperarError(res, 500, 'ERROR_INTERNO');
    expect(error.details).toBeUndefined();
  });
});

// =============================================================================================
// ETIQUETA (catálogo cerrado de constants/etiquetas.js): alimenta la búsqueda de clínicas por necesidad
// =============================================================================================
describe('etiqueta del servicio', () => {
  const crear = (body, quien = esc.usuarios.adminA) => pedir('POST', RUTA, quien, body);
  const reemplazar = (id, body, quien = esc.usuarios.adminA) => pedir('PUT', `${RUTA}/${id}`, quien, body);
  const BASE_PUT = Object.freeze({ nombre: 'Consulta general', nombreIcono: 'Stethoscope' });

  describe('alta (POST)', () => {
    it('con una clave válida: 201, la respuesta la expone y la fila la guarda', async () => {
      const res = await crear({ ...NUEVO, etiqueta: 'IMAGENES' });

      const data = esperarExito(res, 201);
      expect(data.etiqueta).toBe('IMAGENES');
      expect(filaDe(data.id).etiqueta).toBe('IMAGENES');
    });

    it.each([[undefined], [null]])('sin etiqueta (%p): 201 con etiqueta null', async (valor) => {
      const body = valor === undefined ? { ...NUEVO } : { ...NUEVO, etiqueta: valor };

      const data = esperarExito(await crear(body), 201);

      expect(data.etiqueta).toBeNull();
      expect(filaDe(data.id).etiqueta).toBeNull();
    });

    it.each([['NO_EXISTE'], ['imagenes'], [''], [' IMAGENES'], [7], [true], [['IMAGENES']]])(
      'etiqueta inválida (%p): 400 VALIDATION_ERROR sobre etiqueta y no se crea nada',
      async (valor) => {
        const antes = servicios();

        const error = esperarError(await crear({ ...NUEVO, etiqueta: valor }), 400, 'VALIDATION_ERROR');

        expect(campos(error)).toEqual(['etiqueta']);
        expect(servicios()).toEqual(antes);
      }
    );

    it('el veterinario no puede crear servicios (con o sin etiqueta): 403', async () => {
      esperarError(await crear({ ...NUEVO, etiqueta: 'IMAGENES' }, esc.usuarios.vetA1), 403, 'ROL_NO_PERMITIDO');
    });
  });

  describe('reemplazo (PUT)', () => {
    it('asigna una etiqueta y la respuesta la expone', async () => {
      const data = esperarExito(await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT, etiqueta: 'CONSULTA_GENERAL' }));

      expect(data.etiqueta).toBe('CONSULTA_GENERAL');
      expect(filaDe(esc.servicios.consultaA.id).etiqueta).toBe('CONSULTA_GENERAL');
    });

    it('cambia de una etiqueta a otra', async () => {
      await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT, etiqueta: 'CONSULTA_GENERAL' });

      const data = esperarExito(await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT, etiqueta: 'TELEMEDICINA' }));

      expect(data.etiqueta).toBe('TELEMEDICINA');
    });

    it('PUT es un REEMPLAZO: omitir la etiqueta (o enviar null) la deja en null', async () => {
      await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT, etiqueta: 'CONSULTA_GENERAL' });

      expect(esperarExito(await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT })).etiqueta).toBeNull();

      await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT, etiqueta: 'CONSULTA_GENERAL' });
      expect(esperarExito(await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT, etiqueta: null })).etiqueta).toBeNull();
    });

    it.each([['NO_EXISTE'], ['consulta_general'], [3]])('etiqueta inválida (%p): 400 y la fila no cambia', async (valor) => {
      const antes = filaDe(esc.servicios.consultaA.id);

      const error = esperarError(await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT, etiqueta: valor }), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['etiqueta']);
      expect(filaDe(esc.servicios.consultaA.id)).toEqual(antes);
    });

    it('un servicio de OTRA clínica: 404 y su etiqueta no cambia', async () => {
      const res = await reemplazar(esc.servicios.peluqueriaB.id, { nombre: 'Peluquería', nombreIcono: 'Scissors', etiqueta: 'PELUQUERIA' });

      esperarError(res, 404, 'SERVICIO_NO_ENCONTRADO');
      expect(filaDe(esc.servicios.peluqueriaB.id).etiqueta).toBeNull();
    });

    it('PATCH /estado no toca la etiqueta', async () => {
      await reemplazar(esc.servicios.consultaA.id, { ...BASE_PUT, etiqueta: 'CONSULTA_GENERAL' });

      const data = esperarExito(await pedir('PATCH', `${RUTA}/${esc.servicios.consultaA.id}/estado`, esc.usuarios.adminA, { activo: false }));

      expect(data.etiqueta).toBe('CONSULTA_GENERAL');
    });
  });

  describe('lectura', () => {
    beforeEach(async () => {
      await db.servicio.updateMany({ where: { id: esc.servicios.consultaA.id }, data: { etiqueta: 'CONSULTA_GENERAL' } });
    });

    it('GET /servicios y GET /servicios/:id exponen la etiqueta (null si no tiene), también al veterinario', async () => {
      for (const quien of [esc.usuarios.adminA, esc.usuarios.vetA1]) {
        const lista = esperarExito(await pedir('GET', RUTA, quien));
        expect(lista.map((s) => [s.nombre, s.etiqueta])).toEqual([
          ['Cirugía', null],
          ['Consulta general', 'CONSULTA_GENERAL'],
          ['Vacunación', null],
        ]);
        expect(esperarExito(await pedir('GET', `${RUTA}/${esc.servicios.consultaA.id}`, quien)).etiqueta).toBe('CONSULTA_GENERAL');
      }
    });

    it('el catálogo público también la expone (solo servicios activos)', async () => {
      const data = esperarExito(await pedir('GET', RUTA_PUBLICA(esc.clinicas.A.id)));

      expect(data.map((s) => [s.nombre, s.etiqueta])).toEqual([
        ['Cirugía', null],
        ['Consulta general', 'CONSULTA_GENERAL'],
      ]);
    });

    it('los servicios existentes (sin etiqueta) devuelven etiqueta null, nunca undefined', async () => {
      const res = await pedir('GET', RUTA, esc.usuarios.adminB);

      const data = esperarExito(res);
      expect(data[0]).toHaveProperty('etiqueta', null);
      expect(res.text).toContain('"etiqueta":null');
    });
  });
});
