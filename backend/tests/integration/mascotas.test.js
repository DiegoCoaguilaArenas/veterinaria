jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración del módulo MASCOTAS sobre la app completa (Express + middlewares + rutas + servicio)
// con el Prisma falso en memoria. Además del contrato HTTP se verifica SIEMPRE el estado de la BD
// falsa (que lo rechazado no dejó rastro y que lo ajeno quedó intacto). La mascota no tiene
// clinicaId: pertenece a su dueño (CLIENTE), que sale SIEMPRE del JWT y nunca del cliente; el
// personal de una clínica solo la puede LEER si tiene alguna cita en su clínica.

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const mascotaService = require('../../src/modules/mascotas/mascota.service');
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearUsuario, crearMascota, crearCita } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const { congelarReloj, moverReloj, restaurarReloj } = require('../helpers/reloj');

// Reloj congelado en el lunes 14 de enero de 2030 (12:00 UTC): las fechas de nacimiento "futuras"
// se comparan contra un "hoy" conocido y las marcas de tiempo son deterministas.
let esc;
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
});
afterEach(() => restaurarReloj());

// --- utilidades locales -------------------------------------------------------------------

const RUTA = '/api/mascotas';

const CAMPOS_MASCOTA = ['createdAt', 'especie', 'fechaNacimiento', 'id', 'nombre', 'raza', 'updatedAt', 'usuarioId'];

const NUEVA = Object.freeze({ nombre: 'Rocky', especie: 'Perro' });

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

const mascotas = () => db.$tabla('mascota');
const citas = () => db.$tabla('cita');
const filaDe = (id) => mascotas().find((m) => m.id === id);
const nombres = (data) => data.map((m) => m.nombre);
const campos = (error) => error.details.map((d) => d.campo);
const idInexistente = () => crypto.randomUUID();
const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});

/** Cita directa en la BD de la mascota dada, en la clínica A (veterinario vetA1) por defecto. */
function citaDe(mascota, over = {}) {
  return crearCita(db, {
    clinicaId: esc.clinicas.A.id,
    servicioId: esc.servicios.consultaA.id,
    veterinarioId: esc.usuarios.vetA1.id,
    mascotaId: mascota.id,
    fechaHora: '2030-01-20T15:00:00.000Z',
    ...over,
  });
}

/** Cita directa de la mascota dada en la clínica B. */
const citaEnB = (mascota, over = {}) =>
  citaDe(mascota, {
    clinicaId: esc.clinicas.B.id,
    servicioId: esc.servicios.peluqueriaB.id,
    veterinarioId: esc.usuarios.vetB1.id,
    ...over,
  });

// =============================================================================================
// LISTADO: GET /api/mascotas
// =============================================================================================
describe('GET /api/mascotas (listado del dueño)', () => {
  it('cliente1: solo SUS mascotas, con los 8 campos exactos y sin filtrar datos sensibles', async () => {
    const res = await pedir('GET', RUTA, esc.usuarios.cliente1);

    const data = esperarExito(res);
    expect(res.body.message).toBe('Mascotas obtenidas');
    expect(data).toEqual([
      {
        id: esc.mascotas.firulais.id,
        usuarioId: esc.usuarios.cliente1.id,
        nombre: 'Firulais',
        especie: 'Perro',
        raza: 'Mestizo',
        fechaNacimiento: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      },
    ]);
    expect(Object.keys(data[0]).sort()).toEqual(CAMPOS_MASCOTA);
    noFiltraPassword(res);
  });

  it('cliente2 ve solo la suya (Michi) y nunca la de cliente1', async () => {
    const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente2));

    expect(nombres(data)).toEqual(['Michi']);
    expect(data[0]).toMatchObject({ usuarioId: esc.usuarios.cliente2.id, especie: 'Gato', raza: null });
  });

  it('el orden es por nombre, no por orden de inserción', async () => {
    crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Zeta' });
    crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Alfa' });

    const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1));

    expect(nombres(data)).toEqual(['Alfa', 'Firulais', 'Zeta']);
    expect(data.every((m) => m.usuarioId === esc.usuarios.cliente1.id)).toBe(true);
  });

  it('la fecha de nacimiento viaja como "YYYY-MM-DD" (sin hora) y null cuando no hay', async () => {
    crearMascota(db, esc.usuarios.cliente1.id, {
      nombre: 'Aa con fecha',
      fechaNacimiento: new Date('2021-03-15T00:00:00.000Z'),
    });

    const data = esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1));

    expect(data.find((m) => m.nombre === 'Aa con fecha').fechaNacimiento).toBe('2021-03-15');
    expect(data.find((m) => m.nombre === 'Firulais').fechaNacimiento).toBeNull();
  });

  it('un cliente sin mascotas recibe una lista vacía', async () => {
    const nuevo = crearUsuario(db, 'CLIENTE');

    expect(esperarExito(await pedir('GET', RUTA, nuevo))).toEqual([]);
  });

  it('parámetros de consulta como ?usuarioId ajeno se ignoran: el dueño sale del token', async () => {
    const url = `${RUTA}?usuarioId=${esc.usuarios.cliente2.id}&foo=bar`;

    const data = esperarExito(await pedir('GET', url, esc.usuarios.cliente1));

    expect(nombres(data)).toEqual(['Firulais']);
  });

  it('el listado consulta SOLO por el usuarioId del token', async () => {
    const buscar = jest.spyOn(db.mascota, 'findMany');

    esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1));

    expect(buscar).toHaveBeenCalledWith({ where: { usuarioId: esc.usuarios.cliente1.id }, orderBy: { nombre: 'asc' } });
  });

  it('un token con otro usuario falsificado en el payload no cambia el dueño (manda el sub)', async () => {
    const falsificado = bearer(esc.usuarios.cliente1, { payload: { usuarioId: esc.usuarios.cliente2.id } });

    expect(nombres(esperarExito(await pedir('GET', RUTA, falsificado)))).toEqual(['Firulais']);
  });
});

// =============================================================================================
// ALTA: POST /api/mascotas
// =============================================================================================
describe('POST /api/mascotas (alta)', () => {
  const crear = (body, quien = esc.usuarios.cliente1) => pedir('POST', RUTA, quien, body);

  describe('caso feliz', () => {
    it('201 "Mascota creada" con usuarioId del token; solo una fila nueva y lo demás intacto', async () => {
      const antes = mascotas();

      const res = await crear({ ...NUEVA });

      const data = esperarExito(res, 201);
      expect(res.body.message).toBe('Mascota creada');
      expect(data).toEqual({
        id: expect.any(String),
        usuarioId: esc.usuarios.cliente1.id,
        nombre: 'Rocky',
        especie: 'Perro',
        raza: null,
        fechaNacimiento: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(Object.keys(data).sort()).toEqual(CAMPOS_MASCOTA);
      noFiltraPassword(res);

      const despues = mascotas();
      expect(despues).toHaveLength(antes.length + 1);
      expect(despues.filter((m) => m.id !== data.id)).toEqual(antes);
      expect(filaDe(data.id)).toMatchObject({ usuarioId: esc.usuarios.cliente1.id, nombre: 'Rocky', raza: null, fechaNacimiento: null });
    });

    it('con todos los campos: se recortan los textos y la fecha se guarda a medianoche UTC', async () => {
      const res = await crear({
        nombre: '  Rocky  ',
        especie: '  Hámster ruso ',
        raza: '  Roborovski ',
        fechaNacimiento: '2021-03-15',
      });

      const data = esperarExito(res, 201);
      expect(data).toMatchObject({
        usuarioId: esc.usuarios.cliente1.id,
        nombre: 'Rocky',
        especie: 'Hámster ruso',
        raza: 'Roborovski',
        fechaNacimiento: '2021-03-15',
      });
      const fila = filaDe(data.id);
      expect(fila.fechaNacimiento).toBeInstanceOf(Date);
      expect(fila.fechaNacimiento.toISOString()).toBe('2021-03-15T00:00:00.000Z');
      expect(fila).toMatchObject({ nombre: 'Rocky', especie: 'Hámster ruso', raza: 'Roborovski' });
    });

    it('la mascota creada aparece en SU listado y NO en el de otro cliente; el otro cliente no la puede leer', async () => {
      const { id } = esperarExito(await crear({ ...NUEVA }), 201);

      expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1)).map((m) => m.id)).toContain(id);
      expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente2)).map((m) => m.id)).not.toContain(id);
      esperarError(await pedir('GET', `${RUTA}/${id}`, esc.usuarios.cliente2), 404, 'MASCOTA_NO_ENCONTRADA');
    });

    it('cliente2 crea la suya (usuarioId de su propio usuario)', async () => {
      const data = esperarExito(await crear({ ...NUEVA }, esc.usuarios.cliente2), 201);

      expect(data.usuarioId).toBe(esc.usuarios.cliente2.id);
      expect(filaDe(data.id).usuarioId).toBe(esc.usuarios.cliente2.id);
    });

    it('un token que falsifica otro usuario en su payload no cambia el dueño (manda el sub)', async () => {
      const res = await pedir(
        'POST',
        RUTA,
        bearer(esc.usuarios.cliente1, { payload: { usuarioId: esc.usuarios.cliente2.id, rol: 'SUPER_ADMIN' } }),
        { ...NUEVA }
      );

      expect(esperarExito(res, 201).usuarioId).toBe(esc.usuarios.cliente1.id);
    });

    it('se puede repetir nombre (no hay unicidad): dos "Rocky" del mismo dueño son válidos', async () => {
      esperarExito(await crear({ ...NUEVA }), 201);
      esperarExito(await crear({ ...NUEVA }), 201);

      expect(mascotas().filter((m) => m.nombre === 'Rocky')).toHaveLength(2);
    });

    it.each([
      ['omitida', undefined, null],
      ['null', null, null],
      ['cadena vacía', '', null],
      ['solo espacios', '     ', null],
      ['con texto (se recorta)', '  Labrador  ', 'Labrador'],
    ])('raza %s -> %p', async (_nombre, raza, esperada) => {
      const data = esperarExito(await crear({ ...NUEVA, raza }), 201);

      expect(data.raza).toBe(esperada);
      expect(filaDe(data.id).raza).toBe(esperada);
    });

    it.each([
      ['omitida', undefined, null],
      ['null', null, null],
      ['con fecha', '2020-02-29', '2020-02-29'],
      ['hoy (14-01-2030) todavía es válido', '2030-01-14', '2030-01-14'],
      ['una fecha antiquísima', '1990-01-01', '1990-01-01'],
    ])('fechaNacimiento %s -> %p', async (_nombre, fechaNacimiento, esperada) => {
      const data = esperarExito(await crear({ ...NUEVA, fechaNacimiento }), 201);

      expect(data.fechaNacimiento).toBe(esperada);
      const guardada = filaDe(data.id).fechaNacimiento;
      expect(guardada === null ? null : guardada.toISOString().slice(0, 10)).toBe(esperada);
    });

    it.each([
      ['nombre de 1 carácter (mínimo)', { nombre: 'R' }],
      ['nombre de 80 caracteres (máximo)', { nombre: 'N'.repeat(80) }],
      ['especie de 2 caracteres (mínimo)', { especie: 'Pé' }],
      ['especie de 40 caracteres (máximo)', { especie: 'E'.repeat(40) }],
      ['raza de 80 caracteres (máximo)', { raza: 'r'.repeat(80) }],
      ['especie de texto libre (no hay catálogo)', { especie: 'Axolote' }],
    ])('límite válido: %s -> 201', async (_nombre, cambio) => {
      const data = esperarExito(await crear({ ...NUEVA, ...cambio }), 201);

      for (const [clave, valor] of Object.entries(cambio)) expect(data[clave]).toBe(valor);
    });

    it('el año bisiesto 2028-02-29 existe y es válido', async () => {
      expect(esperarExito(await crear({ ...NUEVA, fechaNacimiento: '2028-02-29' }), 201).fechaNacimiento).toBe('2028-02-29');
    });
  });

  describe('el dueño sale del token, nunca del body (campos prohibidos)', () => {
    it.each([
      ['usuarioId de OTRO cliente', () => ({ usuarioId: esc.usuarios.cliente2.id }), 'usuarioId'],
      ['usuarioId del propio cliente', () => ({ usuarioId: esc.usuarios.cliente1.id }), 'usuarioId'],
      ['usuarioId nulo', () => ({ usuarioId: null }), 'usuarioId'],
      ['id impuesto por el cliente', () => ({ id: crypto.randomUUID() }), 'id'],
      ['createdAt', () => ({ createdAt: '2020-01-01T00:00:00.000Z' }), 'createdAt'],
      ['clinicaId (las mascotas no tienen clínica)', () => ({ clinicaId: esc.clinicas.A.id }), 'clinicaId'],
      ['campo desconocido', () => ({ colorFavorito: 'azul' }), 'colorFavorito'],
    ])('body con %s -> 400 VALIDATION_ERROR y NO se crea ninguna fila', async (_nombre, extra, campo) => {
      const antes = mascotas();

      const res = await crear({ ...NUEVA, ...extra() });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(mascotas()).toEqual(antes);
      expect(mascotas().filter((m) => m.nombre === NUEVA.nombre)).toEqual([]);
    });
  });

  describe('validación del body (400 VALIDATION_ERROR y la BD no cambia)', () => {
    it.each([
      // nombre
      ['nombre vacío', { nombre: '' }, 'nombre'],
      ['nombre solo espacios', { nombre: '      ' }, 'nombre'],
      ['nombre de 81 caracteres', { nombre: 'N'.repeat(81) }, 'nombre'],
      ['nombre numérico', { nombre: 123 }, 'nombre'],
      ['nombre null', { nombre: null }, 'nombre'],
      ['nombre ausente', { nombre: undefined }, 'nombre'],
      // especie
      ['especie de 1 carácter', { especie: 'P' }, 'especie'],
      ['especie de 1 carácter con espacios (se recorta)', { especie: '  P  ' }, 'especie'],
      ['especie de 41 caracteres', { especie: 'E'.repeat(41) }, 'especie'],
      ['especie vacía', { especie: '' }, 'especie'],
      ['especie numérica', { especie: 5 }, 'especie'],
      ['especie null', { especie: null }, 'especie'],
      ['especie ausente', { especie: undefined }, 'especie'],
      // raza
      ['raza de 81 caracteres', { raza: 'r'.repeat(81) }, 'raza'],
      ['raza numérica', { raza: 7 }, 'raza'],
      // fecha de nacimiento
      ['fecha futura (2030-01-15, un día después de "hoy")', { fechaNacimiento: '2030-01-15' }, 'fechaNacimiento'],
      ['fecha muy futura', { fechaNacimiento: '2099-12-31' }, 'fechaNacimiento'],
      ['fecha inexistente 2030-02-31', { fechaNacimiento: '2030-02-31' }, 'fechaNacimiento'],
      ['fecha inexistente 2021-02-29 (no bisiesto)', { fechaNacimiento: '2021-02-29' }, 'fechaNacimiento'],
      ['fecha con mes 13', { fechaNacimiento: '2020-13-01' }, 'fechaNacimiento'],
      ['formato dd/mm/aaaa', { fechaNacimiento: '15/03/2021' }, 'fechaNacimiento'],
      ['formato sin ceros (2021-3-5)', { fechaNacimiento: '2021-3-5' }, 'fechaNacimiento'],
      ['fecha con hora (ISO completo)', { fechaNacimiento: '2021-03-15T00:00:00.000Z' }, 'fechaNacimiento'],
      ['fecha vacía', { fechaNacimiento: '' }, 'fechaNacimiento'],
      ['fecha numérica', { fechaNacimiento: 20210315 }, 'fechaNacimiento'],
    ])('%s', async (_nombre, cambio, campo) => {
      const antes = mascotas();

      const res = await crear({ ...NUEVA, ...cambio });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(mascotas()).toEqual(antes);
    });

    it('la fecha futura se compara con el reloj: al avanzar el día, la misma fecha pasa a ser válida', async () => {
      esperarError(await crear({ ...NUEVA, fechaNacimiento: '2030-01-15' }), 400, 'VALIDATION_ERROR');

      moverReloj(new Date('2030-01-15T00:00:00.000Z'));
      const data = esperarExito(await crear({ ...NUEVA, fechaNacimiento: '2030-01-15' }), 201);

      expect(data.fechaNacimiento).toBe('2030-01-15');
    });

    it('el mensaje de la fecha futura es explícito', async () => {
      const error = esperarError(await crear({ ...NUEVA, fechaNacimiento: '2030-01-15' }), 400, 'VALIDATION_ERROR');

      expect(error.details).toEqual([{ campo: 'fechaNacimiento', mensaje: 'La fecha de nacimiento no puede ser futura' }]);
    });

    it('body vacío: reúne los errores de los campos obligatorios (nombre y especie)', async () => {
      const error = esperarError(await crear({}), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(expect.arrayContaining(['nombre', 'especie']));
    });

    it('varios campos inválidos a la vez se informan todos en una sola respuesta', async () => {
      const error = esperarError(
        await crear({ nombre: '', especie: 'P', fechaNacimiento: '2030-02-31' }),
        400,
        'VALIDATION_ERROR'
      );

      expect(campos(error)).toEqual(expect.arrayContaining(['nombre', 'especie', 'fechaNacimiento']));
    });

    it('petición sin cuerpo -> 400 VALIDATION_ERROR', async () => {
      esperarError(await pedir('POST', RUTA, esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
    });

    it('JSON roto -> 400 JSON_INVALIDO', async () => {
      const res = await api().post(RUTA).set('Authorization', bearer(esc.usuarios.cliente1)).set('Content-Type', 'application/json').send('{"nombre":');

      esperarError(res, 400, 'JSON_INVALIDO');
    });

    it('la validación ocurre antes de tocar la BD (no se inserta nada)', async () => {
      const insertar = jest.spyOn(db.mascota, 'create');

      await crear({ ...NUEVA, fechaNacimiento: '2099-01-01' });

      expect(insertar).not.toHaveBeenCalled();
    });
  });

  describe('errores de la BD', () => {
    it('un error inesperado al crear -> 500 ERROR_INTERNO sin filtrar el detalle y sin fila', async () => {
      silenciarConsola();
      const antes = mascotas();
      db.$failNext('mascota', 'create', new Error('disco lleno'));

      const res = await crear({ ...NUEVA });

      const error = esperarError(res, 500, 'ERROR_INTERNO');
      expect(error.details).toBeUndefined();
      expect(res.text).not.toContain('disco lleno');
      expect(mascotas()).toEqual(antes);
    });
  });
});

// =============================================================================================
// LECTURA: GET /api/mascotas/:id
// =============================================================================================
describe('GET /api/mascotas/:id', () => {
  const leer = (id, quien = esc.usuarios.cliente1) => pedir('GET', `${RUTA}/${id}`, quien);

  describe('cliente (dueño)', () => {
    it('200 "Mascota obtenida" con los 8 campos de su mascota', async () => {
      const res = await leer(esc.mascotas.firulais.id);

      const data = esperarExito(res);
      expect(res.body.message).toBe('Mascota obtenida');
      expect(data).toEqual({
        id: esc.mascotas.firulais.id,
        usuarioId: esc.usuarios.cliente1.id,
        nombre: 'Firulais',
        especie: 'Perro',
        raza: 'Mestizo',
        fechaNacimiento: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(Object.keys(data).sort()).toEqual(CAMPOS_MASCOTA);
    });

    it('la lee aunque no tenga citas, y no consulta la tabla de citas', async () => {
      const buscarCitas = jest.spyOn(db.cita, 'findFirst');

      esperarExito(await leer(esc.mascotas.firulais.id));

      expect(buscarCitas).not.toHaveBeenCalled();
    });

    it('la búsqueda va acotada por id Y usuarioId (del token)', async () => {
      const buscar = jest.spyOn(db.mascota, 'findFirst');

      esperarExito(await leer(esc.mascotas.firulais.id));

      expect(buscar).toHaveBeenCalledWith({ where: { id: esc.mascotas.firulais.id, usuarioId: esc.usuarios.cliente1.id } });
    });

    it('UUID válido que no existe -> 404 MASCOTA_NO_ENCONTRADA', async () => {
      esperarError(await leer(idInexistente()), 404, 'MASCOTA_NO_ENCONTRADA');
    });

    it.each(['x', '123', '00000000-0000-0000-0000-00000000000g', "1' OR '1'='1"])(
      'id mal formado (%s) -> 400 VALIDATION_ERROR sobre el campo id',
      async (id) => {
        const error = esperarError(await leer(encodeURIComponent(id)), 400, 'VALIDATION_ERROR');

        expect(campos(error)).toEqual(['id']);
      }
    );
  });

  describe('aislamiento entre dueños: la mascota ajena es 404 (nunca 403)', () => {
    it('cliente2 pide la mascota de cliente1 -> 404 MASCOTA_NO_ENCONTRADA y la BD queda intacta', async () => {
      const antes = mascotas();

      const res = await leer(esc.mascotas.firulais.id, esc.usuarios.cliente2);

      const error = esperarError(res, 404, 'MASCOTA_NO_ENCONTRADA');
      expect(error.details).toBeUndefined();
      expect(res.text).not.toContain('Firulais');
      expect(mascotas()).toEqual(antes);
    });

    it('la respuesta es idéntica a la de un id inexistente (no revela que existe)', async () => {
      const ajena = await leer(esc.mascotas.firulais.id, esc.usuarios.cliente2);
      const inexistente = await leer(idInexistente(), esc.usuarios.cliente2);

      expect(ajena.status).toBe(inexistente.status);
      expect(ajena.body).toEqual(inexistente.body);
    });

    it('simétrico: cliente1 tampoco puede leer a Michi', async () => {
      esperarError(await leer(esc.mascotas.michi.id, esc.usuarios.cliente1), 404, 'MASCOTA_NO_ENCONTRADA');
    });

    it('una cita de la mascota en cualquier clínica NO abre la puerta a otro cliente', async () => {
      citaDe(esc.mascotas.firulais);

      esperarError(await leer(esc.mascotas.firulais.id, esc.usuarios.cliente2), 404, 'MASCOTA_NO_ENCONTRADA');
    });
  });

  describe('personal de clínica (ruta mixta: solo mascotas con alguna cita en su clínica)', () => {
    it('adminA ve a Firulais si tiene una cita en A: 200 con los 8 campos', async () => {
      citaDe(esc.mascotas.firulais);

      const data = esperarExito(await leer(esc.mascotas.firulais.id, esc.usuarios.adminA));

      expect(data).toEqual({
        id: esc.mascotas.firulais.id,
        usuarioId: esc.usuarios.cliente1.id,
        nombre: 'Firulais',
        especie: 'Perro',
        raza: 'Mestizo',
        fechaNacimiento: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it.each([
      ['vetA1 (el asignado a la cita)', 'vetA1'],
      ['vetA2 (otro veterinario de la clínica: basta con que haya cita en la clínica)', 'vetA2'],
    ])('%s -> 200', async (_nombre, clave) => {
      citaDe(esc.mascotas.firulais);

      expect(esperarExito(await leer(esc.mascotas.firulais.id, esc.usuarios[clave])).nombre).toBe('Firulais');
    });

    it.each(['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO'])(
      'una cita %s también da acceso (cuenta cualquier cita de la clínica)',
      async (estado) => {
        citaDe(esc.mascotas.firulais, { estado });

        esperarExito(await leer(esc.mascotas.firulais.id, esc.usuarios.adminA));
      }
    );

    it.each([
      ['adminB', 'adminB'],
      ['vetB1', 'vetB1'],
    ])('%s -> 404 si la única cita es de A (la clínica B no tiene relación con la mascota)', async (_nombre, clave) => {
      citaDe(esc.mascotas.firulais);
      const antes = mascotas();

      esperarError(await leer(esc.mascotas.firulais.id, esc.usuarios[clave]), 404, 'MASCOTA_NO_ENCONTRADA');
      expect(mascotas()).toEqual(antes);
    });

    it('si también tiene una cita en B, adminB pasa a verla (200) y adminA sigue viéndola', async () => {
      citaDe(esc.mascotas.firulais);
      citaEnB(esc.mascotas.firulais);

      esperarExito(await leer(esc.mascotas.firulais.id, esc.usuarios.adminB));
      esperarExito(await leer(esc.mascotas.firulais.id, esc.usuarios.adminA));
    });

    it('otro admin de la misma clínica A (sin relación con la cita) también la ve: el alcance es la clínica', async () => {
      citaDe(esc.mascotas.firulais);
      const otroAdmin = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: esc.clinicas.A.id });

      esperarExito(await leer(esc.mascotas.firulais.id, otroAdmin));
    });

    it('una cita de OTRA mascota en la clínica no da acceso a esta', async () => {
      citaDe(esc.mascotas.michi);

      esperarError(await leer(esc.mascotas.firulais.id, esc.usuarios.adminA), 404, 'MASCOTA_NO_ENCONTRADA');
      esperarExito(await leer(esc.mascotas.michi.id, esc.usuarios.adminA));
    });

    it('mascota sin ninguna cita -> 404 MASCOTA_NO_ENCONTRADA aunque el dueño exista', async () => {
      esperarError(await leer(esc.mascotas.firulais.id, esc.usuarios.adminA), 404, 'MASCOTA_NO_ENCONTRADA');
      esperarError(await leer(esc.mascotas.firulais.id, esc.usuarios.vetA1), 404, 'MASCOTA_NO_ENCONTRADA');
    });

    it('la mascota de un usuario no CLIENTE (RaraAvis, de adminA) tampoco se ve sin citas', async () => {
      esperarError(await leer(esc.mascotas.mascotaDeAdmin.id, esc.usuarios.adminA), 404, 'MASCOTA_NO_ENCONTRADA');
    });

    it('UUID válido que no existe -> 404 MASCOTA_NO_ENCONTRADA y la respuesta no distingue el motivo', async () => {
      const inexistente = await leer(idInexistente(), esc.usuarios.adminA);
      const sinCitas = await leer(esc.mascotas.firulais.id, esc.usuarios.adminA);

      esperarError(inexistente, 404, 'MASCOTA_NO_ENCONTRADA');
      expect(sinCitas.body).toEqual(inexistente.body);
    });

    it('el alcance se comprueba con cita.findFirst({ mascotaId, clinicaId }) de la clínica del token', async () => {
      citaDe(esc.mascotas.firulais);
      const buscar = jest.spyOn(db.cita, 'findFirst');

      esperarExito(await leer(esc.mascotas.firulais.id, esc.usuarios.adminA));

      expect(buscar).toHaveBeenCalledWith({
        where: { mascotaId: esc.mascotas.firulais.id, clinicaId: esc.clinicas.A.id },
        select: { id: true },
      });
    });

    it('un token con la clínica de A falsificada en el payload de un admin de B no da acceso (manda la BD)', async () => {
      citaDe(esc.mascotas.firulais);
      const falsificado = bearer(esc.usuarios.adminB, { payload: { clinicaId: esc.clinicas.A.id } });

      esperarError(await leer(esc.mascotas.firulais.id, falsificado), 404, 'MASCOTA_NO_ENCONTRADA');
    });

    it('lectura sin efectos: la BD (mascotas y citas) no cambia', async () => {
      citaDe(esc.mascotas.firulais);
      const antes = mascotas();
      const citasAntes = citas();

      esperarExito(await leer(esc.mascotas.firulais.id, esc.usuarios.adminA));

      expect(mascotas()).toEqual(antes);
      expect(citas()).toEqual(citasAntes);
    });

    it('id mal formado -> 400 VALIDATION_ERROR sobre id (el rol ya fue autorizado)', async () => {
      const error = esperarError(await leer('no-es-uuid', esc.usuarios.adminA), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['id']);
    });

    it('personal sin clínica asignada (dato inconsistente) -> 500 TENANT_REQUERIDO, nunca una lectura sin filtro', async () => {
      silenciarConsola();
      citaDe(esc.mascotas.firulais);
      const huerfano = crearUsuario(db, 'VETERINARIO', { clinicaId: null });

      const res = await leer(esc.mascotas.firulais.id, huerfano);

      const error = esperarError(res, 500, 'TENANT_REQUERIDO');
      expect(error.details).toBeUndefined();
      expect(res.text).not.toContain('Firulais');
    });

    it('personal de una clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
      esperarError(await leer(esc.mascotas.firulais.id, esc.usuarios.adminS), 403, 'CLINICA_SUSPENDIDA');
    });
  });

  describe('control de acceso', () => {
    it('super admin -> 403 ROL_NO_PERMITIDO (también antes de validar el id)', async () => {
      citaDe(esc.mascotas.firulais);

      const res = await leer(esc.mascotas.firulais.id, esc.usuarios.superAdmin);

      esperarError(res, 403, 'ROL_NO_PERMITIDO');
      expect(res.body).not.toHaveProperty('data');
      esperarError(await leer('no-es-uuid', esc.usuarios.superAdmin), 403, 'ROL_NO_PERMITIDO');
    });

    it('sin token -> 401 TOKEN_INVALIDO (antes de validar el id)', async () => {
      esperarError(await pedir('GET', `${RUTA}/${esc.mascotas.firulais.id}`), 401, 'TOKEN_INVALIDO');
      esperarError(await pedir('GET', `${RUTA}/no-es-uuid`), 401, 'TOKEN_INVALIDO');
    });

    it('cliente desactivado -> 401 USUARIO_INACTIVO', async () => {
      esperarError(await leer(esc.mascotas.firulais.id, esc.usuarios.clienteInactivo), 401, 'USUARIO_INACTIVO');
    });
  });
});

// =============================================================================================
// MODIFICACIÓN: PUT /api/mascotas/:id (reemplazo)
// =============================================================================================
describe('PUT /api/mascotas/:id (reemplazo)', () => {
  const reemplazar = (id, body, quien = esc.usuarios.cliente1) => pedir('PUT', `${RUTA}/${id}`, quien, body);
  const CAMBIO = Object.freeze({ nombre: 'Firu', especie: 'Lobo', raza: 'Husky', fechaNacimiento: '2020-05-17' });

  describe('caso feliz', () => {
    it('200 "Mascota actualizada": reemplaza todos los campos, conserva id/dueño/createdAt y no toca otras filas', async () => {
      const id = esc.mascotas.firulais.id;
      const antes = mascotas();
      moverReloj(new Date('2030-01-15T12:00:00.000Z'));

      const res = await reemplazar(id, { ...CAMBIO, nombre: '  Firu  ' });

      const data = esperarExito(res);
      expect(res.body.message).toBe('Mascota actualizada');
      expect(data).toEqual({
        id,
        usuarioId: esc.usuarios.cliente1.id,
        nombre: 'Firu',
        especie: 'Lobo',
        raza: 'Husky',
        fechaNacimiento: '2020-05-17',
        createdAt: expect.any(String),
        updatedAt: '2030-01-15T12:00:00.000Z',
      });
      expect(Object.keys(data).sort()).toEqual(CAMPOS_MASCOTA);

      const fila = filaDe(id);
      expect(fila).toMatchObject({ nombre: 'Firu', especie: 'Lobo', raza: 'Husky', usuarioId: esc.usuarios.cliente1.id });
      expect(fila.fechaNacimiento.toISOString()).toBe('2020-05-17T00:00:00.000Z');
      expect(fila.createdAt).toEqual(antes.find((m) => m.id === id).createdAt);
      expect(fila.updatedAt.toISOString()).toBe('2030-01-15T12:00:00.000Z');
      expect(mascotas().filter((m) => m.id !== id)).toEqual(antes.filter((m) => m.id !== id));
    });

    it('PUT es REEMPLAZO: los opcionales omitidos (raza, fechaNacimiento) quedan en null', async () => {
      const completa = crearMascota(db, esc.usuarios.cliente1.id, {
        nombre: 'Completa',
        raza: 'Con raza',
        fechaNacimiento: new Date('2019-01-01T00:00:00.000Z'),
      });

      const data = esperarExito(await reemplazar(completa.id, { nombre: 'Completa', especie: 'Gato' }));

      expect(data).toMatchObject({ raza: null, fechaNacimiento: null, especie: 'Gato' });
      expect(filaDe(completa.id)).toMatchObject({ raza: null, fechaNacimiento: null, especie: 'Gato' });
    });

    it.each([
      ['null', null],
      ['cadena vacía', ''],
      ['solo espacios', '    '],
    ])('raza %s la limpia (null)', async (_nombre, raza) => {
      const data = esperarExito(await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO, raza }));

      expect(data.raza).toBeNull();
      expect(filaDe(esc.mascotas.firulais.id).raza).toBeNull();
    });

    it('fechaNacimiento null la limpia', async () => {
      const conFecha = crearMascota(db, esc.usuarios.cliente1.id, { nombre: 'Datada', fechaNacimiento: new Date('2019-01-01T00:00:00.000Z') });

      const data = esperarExito(await reemplazar(conFecha.id, { nombre: 'Datada', especie: 'Perro', fechaNacimiento: null }));

      expect(data.fechaNacimiento).toBeNull();
      expect(filaDe(conFecha.id).fechaNacimiento).toBeNull();
    });

    it('conservar los mismos datos es válido (idempotente)', async () => {
      const id = esc.mascotas.firulais.id;

      esperarExito(await reemplazar(id, { nombre: 'Firulais', especie: 'Perro', raza: 'Mestizo' }));
      const data = esperarExito(await reemplazar(id, { nombre: 'Firulais', especie: 'Perro', raza: 'Mestizo' }));

      expect(data).toMatchObject({ nombre: 'Firulais', especie: 'Perro', raza: 'Mestizo' });
    });

    it('con citas asociadas también se puede editar (solo el borrado lo impide)', async () => {
      citaDe(esc.mascotas.firulais);

      esperarExito(await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO }));

      expect(citas()).toHaveLength(1);
      expect(filaDe(esc.mascotas.firulais.id).nombre).toBe('Firu');
    });

    it('el UPDATE va acotado por id Y usuarioId del token (segunda barrera)', async () => {
      const actualizar = jest.spyOn(db.mascota, 'updateMany');

      esperarExito(await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO }));

      expect(actualizar).toHaveBeenCalledWith({
        where: { id: esc.mascotas.firulais.id, usuarioId: esc.usuarios.cliente1.id },
        data: {
          nombre: 'Firu',
          especie: 'Lobo',
          raza: 'Husky',
          fechaNacimiento: new Date('2020-05-17T00:00:00.000Z'),
        },
      });
    });
  });

  describe('aislamiento entre dueños', () => {
    it('cliente2 intenta modificar a Firulais -> 404 MASCOTA_NO_ENCONTRADA y la fila (y la tabla) quedan intactas', async () => {
      const antes = mascotas();

      const res = await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO }, esc.usuarios.cliente2);

      esperarError(res, 404, 'MASCOTA_NO_ENCONTRADA');
      expect(filaDe(esc.mascotas.firulais.id)).toEqual(antes.find((m) => m.id === esc.mascotas.firulais.id));
      expect(filaDe(esc.mascotas.firulais.id)).toMatchObject({ nombre: 'Firulais', raza: 'Mestizo', usuarioId: esc.usuarios.cliente1.id });
      expect(mascotas()).toEqual(antes);
    });

    it('la respuesta es idéntica a la de un id inexistente', async () => {
      const ajena = await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO }, esc.usuarios.cliente2);
      const inexistente = await reemplazar(idInexistente(), { ...CAMBIO }, esc.usuarios.cliente2);

      expect(ajena.status).toBe(inexistente.status);
      expect(ajena.body).toEqual(inexistente.body);
    });

    it('el UPDATE de cliente2 sobre Firulais lleva SU usuarioId en el where (no puede arrastrar la fila ajena)', async () => {
      const actualizar = jest.spyOn(db.mascota, 'updateMany');

      await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO }, esc.usuarios.cliente2);

      expect(actualizar).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: esc.mascotas.firulais.id, usuarioId: esc.usuarios.cliente2.id } })
      );
    });

    it('UUID válido que no existe -> 404 MASCOTA_NO_ENCONTRADA y la tabla no cambia', async () => {
      const antes = mascotas();

      esperarError(await reemplazar(idInexistente(), { ...CAMBIO }), 404, 'MASCOTA_NO_ENCONTRADA');
      expect(mascotas()).toEqual(antes);
    });

    it('la mascota desaparece entre la comprobación y el UPDATE (count 0) -> 404 y nada cambia', async () => {
      const antes = mascotas();
      jest.spyOn(db.mascota, 'updateMany').mockResolvedValueOnce({ count: 0 });

      esperarError(await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO }), 404, 'MASCOTA_NO_ENCONTRADA');
      expect(mascotas()).toEqual(antes);
    });

    it('la mascota desaparece entre el UPDATE y la lectura posterior -> 404 MASCOTA_NO_ENCONTRADA', async () => {
      jest.spyOn(db.mascota, 'findFirst').mockResolvedValueOnce(null);

      esperarError(await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO }), 404, 'MASCOTA_NO_ENCONTRADA');
    });
  });

  describe('errores de la BD', () => {
    it('un error inesperado al actualizar -> 500 ERROR_INTERNO y la fila no cambia', async () => {
      silenciarConsola();
      const antes = mascotas();
      db.$failNext('mascota', 'updateMany', new Error('boom'));

      esperarError(await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO }), 500, 'ERROR_INTERNO');
      expect(mascotas()).toEqual(antes);
    });
  });

  describe('validación (400 VALIDATION_ERROR y la fila no cambia)', () => {
    it.each([
      ['nombre vacío', { nombre: '' }, 'nombre'],
      ['nombre de 81 caracteres', { nombre: 'N'.repeat(81) }, 'nombre'],
      ['nombre ausente', { nombre: undefined }, 'nombre'],
      ['especie de 1 carácter', { especie: 'P' }, 'especie'],
      ['especie de 41 caracteres', { especie: 'E'.repeat(41) }, 'especie'],
      ['especie ausente (PUT es reemplazo completo)', { especie: undefined }, 'especie'],
      ['raza de 81 caracteres', { raza: 'r'.repeat(81) }, 'raza'],
      ['fecha futura', { fechaNacimiento: '2030-01-15' }, 'fechaNacimiento'],
      ['fecha inexistente', { fechaNacimiento: '2030-02-31' }, 'fechaNacimiento'],
      ['formato dd/mm/aaaa', { fechaNacimiento: '15/03/2021' }, 'fechaNacimiento'],
      ['usuarioId en el body (otro cliente)', () => ({ usuarioId: esc.usuarios.cliente2.id }), 'usuarioId'],
      ['usuarioId en el body (el propio)', () => ({ usuarioId: esc.usuarios.cliente1.id }), 'usuarioId'],
      ['id en el body', () => ({ id: crypto.randomUUID() }), 'id'],
      ['campo desconocido', { activo: false }, 'activo'],
    ])('%s', async (_nombre, cambio, campo) => {
      const antes = mascotas();
      const extra = typeof cambio === 'function' ? cambio() : cambio;

      const res = await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO, ...extra });

      const error = esperarError(res, 400, 'VALIDATION_ERROR');
      expect(campos(error)).toContain(campo);
      expect(mascotas()).toEqual(antes);
    });

    it('id mal formado -> 400 sobre el campo id', async () => {
      const error = esperarError(await reemplazar('no-es-uuid', { ...CAMBIO }), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['id']);
    });

    it('id y body inválidos a la vez: se informan los errores de params y de body juntos', async () => {
      const error = esperarError(await reemplazar('no-es-uuid', { nombre: '', especie: 'P' }), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(expect.arrayContaining(['id', 'nombre', 'especie']));
    });

    it('petición sin cuerpo -> 400 VALIDATION_ERROR', async () => {
      esperarError(await pedir('PUT', `${RUTA}/${esc.mascotas.firulais.id}`, esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
    });

    it('la validación ocurre antes de tocar la BD (ni UPDATE ni lectura)', async () => {
      const actualizar = jest.spyOn(db.mascota, 'updateMany');

      await reemplazar(esc.mascotas.firulais.id, { ...CAMBIO, especie: 'P' });

      expect(actualizar).not.toHaveBeenCalled();
    });
  });
});

// =============================================================================================
// BORRADO: DELETE /api/mascotas/:id
// =============================================================================================
describe('DELETE /api/mascotas/:id', () => {
  const borrar = (id, quien = esc.usuarios.cliente1) => pedir('DELETE', `${RUTA}/${id}`, quien);

  describe('sin citas', () => {
    it('204 sin cuerpo: la fila desaparece y las demás (de otros dueños) quedan intactas', async () => {
      const id = esc.mascotas.firulais.id;
      const antes = mascotas();

      const res = await borrar(id);

      expect(esperarExito(res, 204)).toBeUndefined();
      expect(res.text).toBe('');
      expect(mascotas()).toEqual(antes.filter((m) => m.id !== id));
    });

    it('tras borrar ya no se puede leer (404) ni aparece en el listado', async () => {
      const id = esc.mascotas.firulais.id;

      esperarExito(await borrar(id), 204);

      esperarError(await pedir('GET', `${RUTA}/${id}`, esc.usuarios.cliente1), 404, 'MASCOTA_NO_ENCONTRADA');
      expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1))).toEqual([]);
    });

    it('borrar dos veces: la segunda -> 404 MASCOTA_NO_ENCONTRADA', async () => {
      esperarExito(await borrar(esc.mascotas.firulais.id), 204);

      esperarError(await borrar(esc.mascotas.firulais.id), 404, 'MASCOTA_NO_ENCONTRADA');
    });

    it('las citas de OTRA mascota no impiden el borrado de esta (y la cita ajena sigue)', async () => {
      const cita = citaDe(esc.mascotas.michi);

      esperarExito(await borrar(esc.mascotas.firulais.id), 204);

      expect(filaDe(esc.mascotas.firulais.id)).toBeUndefined();
      expect(filaDe(esc.mascotas.michi.id)).toBeDefined();
      expect(citas().map((c) => c.id)).toEqual([cita.id]);
    });

    it('el conteo de citas es por mascotaId y el borrado va acotado por id Y usuarioId', async () => {
      const contar = jest.spyOn(db.cita, 'count');
      const borrado = jest.spyOn(db.mascota, 'deleteMany');

      esperarExito(await borrar(esc.mascotas.firulais.id), 204);

      expect(contar).toHaveBeenCalledWith({ where: { mascotaId: esc.mascotas.firulais.id } });
      expect(borrado).toHaveBeenCalledWith({ where: { id: esc.mascotas.firulais.id, usuarioId: esc.usuarios.cliente1.id } });
    });
  });

  describe('con citas', () => {
    it.each(['PENDIENTE', 'CONFIRMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_ASISTIO'])(
      'una cita %s -> 409 MASCOTA_CON_CITAS: la fila y la cita siguen ahí',
      async (estado) => {
        const cita = citaDe(esc.mascotas.firulais, { estado });
        const antes = mascotas();

        const res = await borrar(esc.mascotas.firulais.id);

        const error = esperarError(res, 409, 'MASCOTA_CON_CITAS');
        expect(error.details).toBeUndefined();
        expect(mascotas()).toEqual(antes);
        expect(citas().map((c) => c.id)).toEqual([cita.id]);
      }
    );

    it('cuenta las citas de CUALQUIER clínica (una sola en B basta)', async () => {
      citaEnB(esc.mascotas.firulais);

      esperarError(await borrar(esc.mascotas.firulais.id), 409, 'MASCOTA_CON_CITAS');
      expect(filaDe(esc.mascotas.firulais.id)).toBeDefined();
    });

    it('el conteo previo corta el borrado: con citas ni siquiera se intenta el DELETE', async () => {
      citaDe(esc.mascotas.firulais);
      const borrado = jest.spyOn(db.mascota, 'deleteMany');

      esperarError(await borrar(esc.mascotas.firulais.id), 409, 'MASCOTA_CON_CITAS');

      expect(borrado).not.toHaveBeenCalled();
    });

    it('carrera: P2003 al borrar (inyectado) -> 409 MASCOTA_CON_CITAS (no el EN_USO genérico) y la fila sigue', async () => {
      const antes = mascotas();
      db.$failNext('mascota', 'deleteMany', errorPrisma('P2003', { constraint: 'citas_mascota_id_fkey' }));

      const res = await borrar(esc.mascotas.firulais.id);

      const error = esperarError(res, 409, 'MASCOTA_CON_CITAS');
      expect(error.details).toBeUndefined();
      expect(mascotas()).toEqual(antes);
    });

    it('carrera real: se crea una cita entre el conteo y el borrado y la FK (Restrict) lo impide -> 409 MASCOTA_CON_CITAS', async () => {
      citaDe(esc.mascotas.firulais);
      const antes = mascotas();
      jest.spyOn(db.cita, 'count').mockResolvedValueOnce(0); // el conteo "no vio" la cita nueva

      const res = await borrar(esc.mascotas.firulais.id);

      esperarError(res, 409, 'MASCOTA_CON_CITAS');
      expect(mascotas()).toEqual(antes);
      expect(citas()).toHaveLength(1);
    });

    it('un error inesperado al borrar (no P2003) -> 500 ERROR_INTERNO y la fila sigue', async () => {
      silenciarConsola();
      const antes = mascotas();
      db.$failNext('mascota', 'deleteMany', new Error('boom'));

      esperarError(await borrar(esc.mascotas.firulais.id), 500, 'ERROR_INTERNO');
      expect(mascotas()).toEqual(antes);
    });
  });

  describe('aislamiento entre dueños y errores', () => {
    it('cliente2 intenta borrar a Firulais -> 404 MASCOTA_NO_ENCONTRADA y toda la BD queda intacta', async () => {
      citaDe(esc.mascotas.michi);
      const antes = mascotas();
      const citasAntes = citas();
      const borrado = jest.spyOn(db.mascota, 'deleteMany');

      const res = await borrar(esc.mascotas.firulais.id, esc.usuarios.cliente2);

      esperarError(res, 404, 'MASCOTA_NO_ENCONTRADA');
      expect(borrado).not.toHaveBeenCalled();
      expect(mascotas()).toEqual(antes);
      expect(citas()).toEqual(citasAntes);
    });

    it('la respuesta es idéntica a la de un id inexistente', async () => {
      const ajena = await borrar(esc.mascotas.firulais.id, esc.usuarios.cliente2);
      const inexistente = await borrar(idInexistente(), esc.usuarios.cliente2);

      expect(ajena.status).toBe(inexistente.status);
      expect(ajena.body).toEqual(inexistente.body);
    });

    it('segunda barrera: si la comprobación previa dejara pasar la mascota ajena, el deleteMany no la borra', async () => {
      const antes = mascotas();
      jest.spyOn(db.mascota, 'findFirst').mockResolvedValueOnce({ id: esc.mascotas.firulais.id });
      const borrado = jest.spyOn(db.mascota, 'deleteMany');

      const res = await borrar(esc.mascotas.firulais.id, esc.usuarios.cliente2);

      expect(res.status).toBeLessThan(500);
      expect(borrado).toHaveBeenCalledWith({ where: { id: esc.mascotas.firulais.id, usuarioId: esc.usuarios.cliente2.id } });
      expect(mascotas()).toEqual(antes); // Firulais sigue en la BD
    });

    it('UUID válido que no existe -> 404 MASCOTA_NO_ENCONTRADA', async () => {
      const antes = mascotas();

      esperarError(await borrar(idInexistente()), 404, 'MASCOTA_NO_ENCONTRADA');
      expect(mascotas()).toEqual(antes);
    });

    it('id mal formado -> 400 sobre el campo id', async () => {
      const error = esperarError(await borrar('no-es-uuid'), 400, 'VALIDATION_ERROR');

      expect(campos(error)).toEqual(['id']);
    });
  });
});

// =============================================================================================
// CONTROL DE ACCESO EN GET /, POST, PUT Y DELETE (solo CLIENTE)
// =============================================================================================
const SOLO_CLIENTE = [
  ['GET', () => RUTA, () => undefined],
  ['POST', () => RUTA, () => ({ ...NUEVA })],
  ['PUT', () => `${RUTA}/${esc.mascotas.firulais.id}`, () => ({ nombre: 'Hackeada', especie: 'Gato' })],
  ['DELETE', () => `${RUTA}/${esc.mascotas.firulais.id}`, () => undefined],
];

describe.each(SOLO_CLIENTE)('control de acceso: %s', (metodo, ruta, cuerpo) => {
  const lanzar = (quien) => pedir(metodo, ruta(), quien, cuerpo());

  it.each([
    ['admin de la clínica', 'adminA'],
    ['admin de OTRA clínica', 'adminB'],
    ['veterinario', 'vetA1'],
    ['super admin', 'superAdmin'],
  ])('%s -> 403 ROL_NO_PERMITIDO y la BD no cambia', async (_nombre, clave) => {
    citaDe(esc.mascotas.firulais); // aunque la mascota tenga cita en su clínica
    const antes = mascotas();
    const citasAntes = citas();

    const res = await lanzar(esc.usuarios[clave]);

    esperarError(res, 403, 'ROL_NO_PERMITIDO');
    expect(res.body).not.toHaveProperty('data');
    expect(mascotas()).toEqual(antes);
    expect(citas()).toEqual(citasAntes);
  });

  it('sin token -> 401 TOKEN_INVALIDO y la BD no cambia', async () => {
    const antes = mascotas();

    esperarError(await lanzar(undefined), 401, 'TOKEN_INVALIDO');
    expect(mascotas()).toEqual(antes);
  });

  it('token inválido -> 401 TOKEN_INVALIDO', async () => {
    esperarError(await lanzar('Bearer basura'), 401, 'TOKEN_INVALIDO');
  });

  it('cliente desactivado -> 401 USUARIO_INACTIVO y la BD no cambia', async () => {
    const antes = mascotas();

    esperarError(await lanzar(esc.usuarios.clienteInactivo), 401, 'USUARIO_INACTIVO');
    expect(mascotas()).toEqual(antes);
  });

  it('el rol se lee de la BD: un cliente ascendido a admin pierde el acceso aunque su token siga vigente', async () => {
    const token = bearer(esc.usuarios.cliente1);
    await db.usuario.updateMany({ where: { id: esc.usuarios.cliente1.id }, data: { rol: 'ADMIN_CLINICA', clinicaId: esc.clinicas.A.id } });

    esperarError(await pedir(metodo, ruta(), token, cuerpo()), 403, 'ROL_NO_PERMITIDO');
  });
});

describe('orden de los middlewares: autenticar -> autorizar -> validar', () => {
  it('personal con body inválido -> 403 (no 400): el rol se comprueba antes que el body', async () => {
    esperarError(await pedir('POST', RUTA, esc.usuarios.adminA, { nombre: '' }), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('PUT', `${RUTA}/no-es-uuid`, esc.usuarios.vetA1, { nombre: '' }), 403, 'ROL_NO_PERMITIDO');
    esperarError(await pedir('DELETE', `${RUTA}/no-es-uuid`, esc.usuarios.superAdmin), 403, 'ROL_NO_PERMITIDO');
  });

  it('sin token con body inválido -> 401 (no 400)', async () => {
    esperarError(await pedir('POST', RUTA, undefined, { nombre: '' }), 401, 'TOKEN_INVALIDO');
  });
});

// =============================================================================================
// SERVICIO (llamadas directas): ramas defensivas que la API no deja alcanzar
// =============================================================================================
describe('mascota.service (llamadas directas)', () => {
  describe('assertTenant: sin dueño/clínica se falla en voz alta en vez de consultar sin filtro', () => {
    it.each([
      ['listar', () => mascotaService.listar(undefined), 'findMany'],
      ['crear', () => mascotaService.crear(null, { ...NUEVA }), 'create'],
      ['actualizar', () => mascotaService.actualizar('', idInexistente(), { ...NUEVA }), 'updateMany'],
      ['eliminar', () => mascotaService.eliminar(undefined, idInexistente()), 'findFirst'],
    ])('%s sin usuarioId -> 500 TENANT_REQUERIDO y no toca la BD', async (_nombre, llamar, operacion) => {
      const consulta = jest.spyOn(db.mascota, operacion);
      const antes = mascotas();

      await expect(llamar()).rejects.toMatchObject({ status: 500, code: 'TENANT_REQUERIDO' });

      expect(consulta).not.toHaveBeenCalled();
      expect(mascotas()).toEqual(antes);
    });

    it.each([
      ['super admin (sin clínica)', () => ({ id: esc.usuarios.superAdmin.id, rol: 'SUPER_ADMIN', clinicaId: null })],
      ['veterinario sin clínica', () => ({ id: esc.usuarios.vetA1.id, rol: 'VETERINARIO', clinicaId: null })],
      ['admin con clinicaId undefined', () => ({ id: esc.usuarios.adminA.id, rol: 'ADMIN_CLINICA' })],
    ])('obtener como %s -> 500 TENANT_REQUERIDO sin consultar mascotas ni citas', async (_nombre, usuario) => {
      citaDe(esc.mascotas.firulais);
      const buscarMascota = jest.spyOn(db.mascota, 'findFirst');
      const buscarCita = jest.spyOn(db.cita, 'findFirst');

      await expect(mascotaService.obtener(usuario(), esc.mascotas.firulais.id)).rejects.toMatchObject({
        status: 500,
        code: 'TENANT_REQUERIDO',
      });

      expect(buscarMascota).not.toHaveBeenCalled();
      expect(buscarCita).not.toHaveBeenCalled();
    });
  });

  describe('obtener con el usuario tal como lo deja authenticate', () => {
    it('cliente: devuelve la suya y 404 con la ajena', async () => {
      const cliente = { id: esc.usuarios.cliente1.id, rol: 'CLIENTE', clinicaId: null };

      await expect(mascotaService.obtener(cliente, esc.mascotas.firulais.id)).resolves.toMatchObject({ nombre: 'Firulais' });
      await expect(mascotaService.obtener(cliente, esc.mascotas.michi.id)).rejects.toMatchObject({
        status: 404,
        code: 'MASCOTA_NO_ENCONTRADA',
      });
    });

    it('personal: 404 sin citas en su clínica, objeto serializado con ellas', async () => {
      const admin = { id: esc.usuarios.adminA.id, rol: 'ADMIN_CLINICA', clinicaId: esc.clinicas.A.id };

      await expect(mascotaService.obtener(admin, esc.mascotas.firulais.id)).rejects.toMatchObject({ code: 'MASCOTA_NO_ENCONTRADA' });

      citaDe(esc.mascotas.firulais);
      await expect(mascotaService.obtener(admin, esc.mascotas.firulais.id)).resolves.toMatchObject({
        id: esc.mascotas.firulais.id,
        usuarioId: esc.usuarios.cliente1.id,
      });
    });
  });

  describe('serializeMascota', () => {
    it('devuelve exactamente 8 campos: ignora cualquier otro (p. ej. un campo interno) y la fecha va como YYYY-MM-DD', () => {
      const creada = new Date('2030-01-14T12:00:00.000Z');

      const salida = mascotaService.serializeMascota({
        id: 'id-1',
        usuarioId: 'u-1',
        nombre: 'Luna',
        especie: 'Gato',
        raza: 'Siamés',
        fechaNacimiento: new Date('2021-03-15T00:00:00.000Z'),
        createdAt: creada,
        updatedAt: creada,
        password: 'secreto',
        clinicaId: 'no-debe-salir',
      });

      expect(Object.keys(salida).sort()).toEqual(CAMPOS_MASCOTA);
      expect(salida).toEqual({
        id: 'id-1',
        usuarioId: 'u-1',
        nombre: 'Luna',
        especie: 'Gato',
        raza: 'Siamés',
        fechaNacimiento: '2021-03-15',
        createdAt: creada,
        updatedAt: creada,
      });
    });

    it('sin fecha de nacimiento -> null', () => {
      const salida = mascotaService.serializeMascota({ ...esc.mascotas.firulais, fechaNacimiento: null });

      expect(salida.fechaNacimiento).toBeNull();
    });
  });
});
