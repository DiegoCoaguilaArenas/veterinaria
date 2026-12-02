jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// GET /api/citas (listado) y GET /api/citas/:id (detalle): alcance por rol, rango de fechas,
// aislamiento entre clínicas y ocultación del enlace de la reunión al cliente.
// Reloj congelado: AHORA = lunes 2030-01-14T12:00:00Z (la semana por defecto es 14-ene -> 21-ene).

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const citaService = require('../../src/modules/citas/cita.service');
const { api, esperarExito, esperarError, noFiltraPassword } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearCita, crearUsuario } = require('../helpers/factories');
const { congelarReloj, moverReloj, restaurarReloj } = require('../helpers/reloj');

const casos = (claves, datos) => datos.map((fila) => Object.fromEntries(claves.map((c, i) => [c, fila[i]])));
const LINK = 'https://meet.jit.si/vetsaas-6f1c1c52-8a4e-4b7e-9d3a-1f2e3d4c5b6a';
const RANGO = { desde: '2030-01-14', hasta: '2030-01-21' };

let esc;
let c; // citas sembradas, por nombre
beforeEach(() => {
  congelarReloj();
  db.$reset();
  esc = crearEscenario(db);
  c = sembrar();
});
afterEach(() => restaurarReloj());

/**
 * Citas de prueba. Se insertan A PROPÓSITO fuera de orden cronológico para comprobar el orderBy.
 * (A = Clínica Norte, B = Clínica Sur; firulais es de cliente1 y michi de cliente2.)
 *
 *   cruzaInicio  A vetA1 firulais  2030-01-13 23:30 (90 min -> termina 01:00 del lunes 14: cruza el inicio del rango)
 *   martes9      A vetA2 michi     2030-01-15 09:00 CONFIRMADA
 *   martes10     A vetA1 firulais  2030-01-15 10:00 PENDIENTE
 *   surMartes    B vetB1 firulais  2030-01-15 11:00
 *   miercoles    A vetA1 michi     2030-01-16 08:00 (90 min) VIRTUAL CONFIRMADA con link
 *   surJueves    B vetB1 michi     2030-01-17 10:00
 *   cruzaFin     A vetA2 michi     2030-01-20 23:45 (30 min -> termina 00:15 del lunes 21: cruza el fin del rango)
 *   siguiente    A vetA1 firulais  2030-01-22 10:00 (fuera del rango)
 *   anterior     A vetA1 firulais  2030-01-08 10:00 (fuera del rango)
 */
function sembrar() {
  const A = esc.clinicas.A.id;
  const B = esc.clinicas.B.id;
  const { vetA1, vetA2, vetB1 } = esc.usuarios;
  const { firulais, michi } = esc.mascotas;
  const { consultaA, cirugiaA, peluqueriaB } = esc.servicios;
  const mk = (over) => crearCita(db, over);
  return {
    surJueves: mk({ clinicaId: B, servicioId: peluqueriaB.id, veterinarioId: vetB1.id, mascotaId: michi.id, fechaHora: '2030-01-17T10:00:00Z' }),
    martes10: mk({ clinicaId: A, servicioId: consultaA.id, veterinarioId: vetA1.id, mascotaId: firulais.id, fechaHora: '2030-01-15T10:00:00Z', motivo: 'Control' }),
    cruzaFin: mk({ clinicaId: A, servicioId: consultaA.id, veterinarioId: vetA2.id, mascotaId: michi.id, fechaHora: '2030-01-20T23:45:00Z' }),
    miercoles: mk({
      clinicaId: A,
      servicioId: cirugiaA.id,
      veterinarioId: vetA1.id,
      mascotaId: michi.id,
      fechaHora: '2030-01-16T08:00:00Z',
      duracionMin: 90,
      modalidad: 'VIRTUAL',
      estado: 'CONFIRMADA',
      linkReunion: LINK,
    }),
    siguiente: mk({ clinicaId: A, servicioId: consultaA.id, veterinarioId: vetA1.id, mascotaId: firulais.id, fechaHora: '2030-01-22T10:00:00Z' }),
    cruzaInicio: mk({ clinicaId: A, servicioId: cirugiaA.id, veterinarioId: vetA1.id, mascotaId: firulais.id, fechaHora: '2030-01-13T23:30:00Z', duracionMin: 90 }),
    surMartes: mk({ clinicaId: B, servicioId: peluqueriaB.id, veterinarioId: vetB1.id, mascotaId: firulais.id, fechaHora: '2030-01-15T11:00:00Z' }),
    martes9: mk({ clinicaId: A, servicioId: consultaA.id, veterinarioId: vetA2.id, mascotaId: michi.id, fechaHora: '2030-01-15T09:00:00Z', estado: 'CONFIRMADA' }),
    anterior: mk({ clinicaId: A, servicioId: consultaA.id, veterinarioId: vetA1.id, mascotaId: firulais.id, fechaHora: '2030-01-08T10:00:00Z' }),
  };
}

const ids = (...nombres) => nombres.map((n) => c[n].id);
const listar = (usuario, query = {}) => api().get('/api/citas').query(query).set('Authorization', bearer(usuario));
const obtener = (usuario, id) => api().get(`/api/citas/${id}`).set('Authorization', bearer(usuario));
const idsDe = (res) => esperarExito(res).map((x) => x.id);
const campos = (error) => error.details.map((d) => d.campo);

describe('GET /api/citas - alcance por rol (rango 14-ene a 21-ene)', () => {
  // Orden cronológico global dentro del rango:
  //   cruzaInicio, martes9, martes10, surMartes, miercoles, surJueves, cruzaFin
  it.each(
    casos(['rol', 'usuario', 'esperadas'], [
      ['ADMIN_CLINICA de A: solo las de A', 'adminA', ['cruzaInicio', 'martes9', 'martes10', 'miercoles', 'cruzaFin']],
      ['ADMIN_CLINICA de B: solo las de B', 'adminB', ['surMartes', 'surJueves']],
      ['VETERINARIO vetA1: solo las asignadas a él', 'vetA1', ['cruzaInicio', 'martes10', 'miercoles']],
      ['VETERINARIO vetA2: solo las suyas', 'vetA2', ['martes9', 'cruzaFin']],
      ['VETERINARIO de B: solo las suyas', 'vetB1', ['surMartes', 'surJueves']],
      ['CLIENTE cliente1: las de SUS mascotas en TODAS las clínicas', 'cliente1', ['cruzaInicio', 'martes10', 'surMartes']],
      ['CLIENTE cliente2: las de sus mascotas (A y B)', 'cliente2', ['martes9', 'miercoles', 'surJueves', 'cruzaFin']],
      ['SUPER_ADMIN: todas (lectura global)', 'superAdmin', ['cruzaInicio', 'martes9', 'martes10', 'surMartes', 'miercoles', 'surJueves', 'cruzaFin']],
    ])
  )('$rol', async ({ usuario, esperadas }) => {
    const res = await listar(esc.usuarios[usuario], RANGO);

    // mismas citas y EN ORDEN por fechaHora
    expect(idsDe(res)).toEqual(ids(...esperadas));
    expect(res.body.meta.total).toBe(esperadas.length);
    noFiltraPassword(res);
  });

  it('cada cita trae servicio, veterinario, mascota y clínica con el contrato del plan', async () => {
    const res = await listar(esc.usuarios.adminA, RANGO);

    const martes10 = esperarExito(res).find((x) => x.id === c.martes10.id);
    expect(martes10).toMatchObject({
      estado: 'PENDIENTE',
      modalidad: 'PRESENCIAL',
      fechaHora: '2030-01-15T10:00:00.000Z',
      fechaFin: '2030-01-15T10:30:00.000Z',
      motivo: 'Control',
      linkReunion: null,
      clinicaId: esc.clinicas.A.id,
    });
    expect(martes10.servicio).toEqual({ id: esc.servicios.consultaA.id, nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 });
    expect(martes10.veterinario).toEqual({ id: esc.usuarios.vetA1.id, nombre: 'Vet A1' });
    expect(martes10.mascota).toEqual({ id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' });
    expect(martes10.clinica).toEqual({ id: esc.clinicas.A.id, nombre: 'Clínica Norte', slug: 'clinica-norte' });
  });

  it('respuesta con meta { desde, hasta, total } y mensaje de éxito', async () => {
    const res = await listar(esc.usuarios.adminA, RANGO);

    esperarExito(res);
    expect(res.body.meta).toEqual({
      desde: '2030-01-14T00:00:00.000Z',
      hasta: '2030-01-21T00:00:00.000Z',
      total: 5,
    });
  });

  it('sin resultados: 200 con arreglo vacío y total 0 (no es un error)', async () => {
    const res = await listar(esc.usuarios.adminB, { desde: '2031-01-01', hasta: '2031-01-08' });

    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });

  it('un cliente sin citas ve una lista vacía', async () => {
    const sinCitas = crearUsuario(db, 'CLIENTE', {});
    const res = await listar(sinCitas, RANGO);
    expect(esperarExito(res)).toEqual([]);
  });
});

describe('GET /api/citas - aislamiento y filtros opcionales', () => {
  it('el VETERINARIO con ?veterinarioId=<otro vet> NO amplía su alcance (el filtro se compone con AND)', async () => {
    const res = await listar(esc.usuarios.vetA1, { ...RANGO, veterinarioId: esc.usuarios.vetA2.id });

    expect(esperarExito(res)).toEqual([]); // nada de las de vetA2 (martes9, cruzaFin)
    expect(res.body.meta.total).toBe(0);
  });

  it('el VETERINARIO con su propio ?veterinarioId obtiene lo mismo que sin filtro', async () => {
    const res = await listar(esc.usuarios.vetA1, { ...RANGO, veterinarioId: esc.usuarios.vetA1.id });
    expect(idsDe(res)).toEqual(ids('cruzaInicio', 'martes10', 'miercoles'));
  });

  it('el ADMIN de A con ?veterinarioId=<vet de B> no ve nada de B', async () => {
    const res = await listar(esc.usuarios.adminA, { ...RANGO, veterinarioId: esc.usuarios.vetB1.id });
    expect(esperarExito(res)).toEqual([]);
  });

  it('el ADMIN de A filtra por uno de SUS veterinarios', async () => {
    const res = await listar(esc.usuarios.adminA, { ...RANGO, veterinarioId: esc.usuarios.vetA2.id });
    expect(idsDe(res)).toEqual(ids('martes9', 'cruzaFin'));
  });

  it('el ADMIN de A con ?clinicaId=<B> sigue viendo SOLO lo de A (el parámetro se ignora para el personal)', async () => {
    const res = await listar(esc.usuarios.adminA, { ...RANGO, clinicaId: esc.clinicas.B.id });

    const data = esperarExito(res);
    expect(data.map((x) => x.id)).toEqual(ids('cruzaInicio', 'martes9', 'martes10', 'miercoles', 'cruzaFin'));
    expect(data.some((x) => x.clinicaId === esc.clinicas.B.id)).toBe(false);
  });

  it('el VETERINARIO con ?clinicaId=<B> tampoco sale de su clínica', async () => {
    const res = await listar(esc.usuarios.vetA1, { ...RANGO, clinicaId: esc.clinicas.B.id });
    expect(idsDe(res)).toEqual(ids('cruzaInicio', 'martes10', 'miercoles'));
  });

  it('SUPER_ADMIN con ?clinicaId filtra por esa clínica', async () => {
    const soloB = await listar(esc.usuarios.superAdmin, { ...RANGO, clinicaId: esc.clinicas.B.id });
    expect(idsDe(soloB)).toEqual(ids('surMartes', 'surJueves'));

    const soloA = await listar(esc.usuarios.superAdmin, { ...RANGO, clinicaId: esc.clinicas.A.id });
    expect(idsDe(soloA)).toEqual(ids('cruzaInicio', 'martes9', 'martes10', 'miercoles', 'cruzaFin'));
  });

  it('CLIENTE con ?clinicaId filtra sus citas por clínica (y sigue sin ver las ajenas)', async () => {
    const enB = await listar(esc.usuarios.cliente1, { ...RANGO, clinicaId: esc.clinicas.B.id });
    expect(idsDe(enB)).toEqual(ids('surMartes'));

    const enA = await listar(esc.usuarios.cliente1, { ...RANGO, clinicaId: esc.clinicas.A.id });
    expect(idsDe(enA)).toEqual(ids('cruzaInicio', 'martes10'));
  });

  it('?estado filtra por estado dentro del alcance', async () => {
    const res = await listar(esc.usuarios.adminA, { ...RANGO, estado: 'CONFIRMADA' });
    expect(idsDe(res)).toEqual(ids('martes9', 'miercoles'));

    const pendientes = await listar(esc.usuarios.cliente2, { ...RANGO, estado: 'PENDIENTE' });
    expect(idsDe(pendientes)).toEqual(ids('surJueves', 'cruzaFin'));
  });

  it('los filtros se combinan con AND (estado + veterinarioId)', async () => {
    const res = await listar(esc.usuarios.adminA, { ...RANGO, estado: 'CONFIRMADA', veterinarioId: esc.usuarios.vetA1.id });
    expect(idsDe(res)).toEqual(ids('miercoles'));
  });

  it('las citas CANCELADAS también se listan (el calendario las muestra tachadas)', async () => {
    await db.cita.updateMany({ where: { id: c.martes10.id }, data: { estado: 'CANCELADA' } });

    const data = esperarExito(await listar(esc.usuarios.adminA, RANGO));
    expect(data.find((x) => x.id === c.martes10.id).estado).toBe('CANCELADA');
  });
});

describe('GET /api/citas - rango de fechas', () => {
  it('una cita que EMPIEZA antes del rango pero lo cruza aparece (cruzaInicio: 23:30 del domingo)', async () => {
    const data = esperarExito(await listar(esc.usuarios.adminA, RANGO));
    expect(data.map((x) => x.id)).toContain(c.cruzaInicio.id);
  });

  it('una cita que EMPIEZA dentro y termina después del fin del rango también aparece (cruzaFin)', async () => {
    const data = esperarExito(await listar(esc.usuarios.adminA, RANGO));
    expect(data.map((x) => x.id)).toContain(c.cruzaFin.id);
  });

  it('las citas fuera del rango no aparecen (semana anterior y siguiente)', async () => {
    const data = esperarExito(await listar(esc.usuarios.adminA, RANGO));
    expect(data.map((x) => x.id)).not.toContain(c.anterior.id);
    expect(data.map((x) => x.id)).not.toContain(c.siguiente.id);
  });

  it('intervalos semiabiertos: una cita que termina justo en "desde" o empieza justo en "hasta" NO aparece', async () => {
    const A = esc.clinicas.A.id;
    const base = { clinicaId: A, servicioId: esc.servicios.consultaA.id, veterinarioId: esc.usuarios.vetA1.id, mascotaId: esc.mascotas.firulais.id };
    const terminaEnDesde = crearCita(db, { ...base, fechaHora: '2030-02-09T23:30:00Z' }); // 23:30-00:00
    const empiezaEnHasta = crearCita(db, { ...base, fechaHora: '2030-02-17T00:00:00Z' });
    const empiezaUnMinutoAntes = crearCita(db, { ...base, fechaHora: '2030-02-16T23:59:00Z' });
    const terminaUnMinutoDespues = crearCita(db, { ...base, fechaHora: '2030-02-09T23:31:00Z' }); // 23:31-00:01

    const res = await listar(esc.usuarios.adminA, { desde: '2030-02-10', hasta: '2030-02-17' });

    const resultado = idsDe(res);
    expect(resultado).toContain(empiezaUnMinutoAntes.id);
    expect(resultado).toContain(terminaUnMinutoDespues.id);
    expect(resultado).not.toContain(terminaEnDesde.id);
    expect(resultado).not.toContain(empiezaEnHasta.id);
  });

  it('SIN rango: semana lunes-lunes de "ahora" (meta.desde = 2030-01-14T00:00:00.000Z)', async () => {
    const res = await listar(esc.usuarios.adminA); // sin desde ni hasta

    esperarExito(res);
    expect(res.body.meta.desde).toBe('2030-01-14T00:00:00.000Z');
    expect(res.body.meta.hasta).toBe('2030-01-21T00:00:00.000Z');
    expect(idsDe(res)).toEqual(ids('cruzaInicio', 'martes9', 'martes10', 'miercoles', 'cruzaFin'));
  });

  it.each(
    casos(['nombre', 'ahora', 'desde', 'hasta'], [
      ['domingo 23:00 UTC: sigue en la semana que empezó el lunes 14', '2030-01-20T23:00:00Z', '2030-01-14T00:00:00.000Z', '2030-01-21T00:00:00.000Z'],
      ['lunes 00:00 UTC exacto: empieza la semana nueva', '2030-01-21T00:00:00Z', '2030-01-21T00:00:00.000Z', '2030-01-28T00:00:00.000Z'],
      ['miércoles a mediodía', '2030-01-16T12:00:00Z', '2030-01-14T00:00:00.000Z', '2030-01-21T00:00:00.000Z'],
    ])
  )('semana por defecto con el reloj en: $nombre', async ({ ahora, desde, hasta }) => {
    moverReloj(new Date(ahora));
    const res = await listar(esc.usuarios.adminA); // el token se firma DESPUÉS de mover el reloj

    esperarExito(res);
    expect(res.body.meta).toMatchObject({ desde, hasta });
  });

  it('solo "desde": el rango dura 7 días', async () => {
    const res = await listar(esc.usuarios.adminA, { desde: '2030-01-15' });

    expect(res.body.meta).toMatchObject({ desde: '2030-01-15T00:00:00.000Z', hasta: '2030-01-22T00:00:00.000Z' });
    // [15-ene 00:00, 22-ene 00:00): no entra cruzaInicio (termina el 14) ni siguiente (22-ene 10:00)
    expect(idsDe(res)).toEqual(ids('martes9', 'martes10', 'miercoles', 'cruzaFin'));
  });

  it('solo "hasta": el rango son los 7 días anteriores', async () => {
    const res = await listar(esc.usuarios.adminA, { hasta: '2030-01-15' });

    expect(res.body.meta).toMatchObject({ desde: '2030-01-08T00:00:00.000Z', hasta: '2030-01-15T00:00:00.000Z' });
    expect(idsDe(res)).toEqual(ids('anterior', 'cruzaInicio'));
  });

  it('acepta fechas ISO con hora y offset (se normalizan a UTC)', async () => {
    const res = await listar(esc.usuarios.adminA, { desde: '2030-01-14T00:00:00-05:00', hasta: '2030-01-21T00:00:00-05:00' });

    esperarExito(res);
    expect(res.body.meta).toMatchObject({ desde: '2030-01-14T05:00:00.000Z', hasta: '2030-01-21T05:00:00.000Z' });
  });

  it('un rango de exactamente 366 días es válido', async () => {
    const res = await listar(esc.usuarios.adminA, { desde: '2030-01-01', hasta: '2031-01-02' }); // 366 días
    esperarExito(res);
    expect(res.body.meta.total).toBeGreaterThan(0);
  });

  it('un rango reduce el resultado: una ventana de 1 hora devuelve solo lo que la toca', async () => {
    const res = await listar(esc.usuarios.adminA, { desde: '2030-01-15T09:30:00Z', hasta: '2030-01-15T10:30:00Z' });
    // martes9 (09:00-09:30) termina justo en "desde": fuera; martes10 (10:00-10:30) dentro
    expect(idsDe(res)).toEqual(ids('martes10'));
  });
});

describe('GET /api/citas - parámetros inválidos (400)', () => {
  it.each(
    casos(['nombre', 'query', 'campo'], [
      ['desde que no es fecha', { desde: 'basura' }, 'desde'],
      ['hasta que no es fecha', { hasta: 'mañana' }, 'hasta'],
      ['desde con mes 13', { desde: '2030-13-01' }, 'desde'],
      ['desde con hora pero sin zona', { desde: '2030-01-14T00:00:00' }, 'desde'],
      ['estado fuera del enum', { estado: 'FINALIZADA' }, 'estado'],
      ['estado en minúsculas', { estado: 'pendiente' }, 'estado'],
      ['veterinarioId que no es UUID', { veterinarioId: '123' }, 'veterinarioId'],
      ['clinicaId que no es UUID', { clinicaId: 'abc' }, 'clinicaId'],
    ])
  )('$nombre -> 400 VALIDATION_ERROR en el campo $campo', async ({ query, campo }) => {
    const res = await listar(esc.usuarios.adminA, query);
    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toContain(campo);
  });

  it.each(
    casos(['nombre', 'query'], [
      ['desde posterior a hasta', { desde: '2030-01-21', hasta: '2030-01-14' }],
      ['desde igual a hasta', { desde: '2030-01-14', hasta: '2030-01-14' }],
      ['rango de 367 días (más de 366)', { desde: '2030-01-01', hasta: '2031-01-03' }],
      ['rango de varios años', { desde: '2030-01-01', hasta: '2035-01-01' }],
    ])
  )('rango inválido ($nombre) -> 400 VALIDATION_ERROR sobre "desde" (lo decide resolverRango)', async ({ query }) => {
    const res = await listar(esc.usuarios.adminA, query);

    const error = esperarError(res, 400, 'VALIDATION_ERROR');
    expect(error.details).toEqual([expect.objectContaining({ campo: 'desde' })]);
    expect(error.details[0].mensaje).toEqual(expect.any(String));
  });

  // Regresión: `new Date('2030-02-31')` NO es "Invalid Date" en V8 (desborda a 2030-03-03), así que
  // fechaFiltro aceptaba días inexistentes y consultaba otro rango sin avisar. Ahora es 400, como en fechaHora.
  it.each([
    ['desde', '2030-02-31'],
    ['hasta', '2030-04-31'],
    ['desde', '2029-02-29'], // 2029 no es bisiesto
  ])('%s con día inexistente (%s) -> 400 VALIDATION_ERROR', async (campo, valor) => {
    const espia = jest.spyOn(db.cita, 'findMany');
    const res = await listar(esc.usuarios.adminA, { [campo]: valor });
    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toContain(campo);
    expect(espia).not.toHaveBeenCalled();
  });

  it('desde con 29 de febrero de un año bisiesto (2032-02-29) se acepta', async () => {
    const res = await listar(esc.usuarios.adminA, { desde: '2032-02-29', hasta: '2032-03-07' });
    esperarExito(res);
    expect(res.body.meta.desde).toBe('2032-02-29T00:00:00.000Z');
  });

  it('una query inválida no llega a consultar la BD', async () => {
    const espia = jest.spyOn(db.cita, 'findMany');
    esperarError(await listar(esc.usuarios.adminA, { estado: 'NOPE' }), 400, 'VALIDATION_ERROR');
    expect(espia).not.toHaveBeenCalled();
  });
});

describe('GET /api/citas - autenticación y fallos', () => {
  it('sin token -> 401 TOKEN_INVALIDO', async () => {
    esperarError(await api().get('/api/citas'), 401, 'TOKEN_INVALIDO');
  });

  it('usuario desactivado -> 401 USUARIO_INACTIVO', async () => {
    esperarError(await listar(esc.usuarios.clienteInactivo, RANGO), 401, 'USUARIO_INACTIVO');
  });

  it('personal de una clínica suspendida -> 403 CLINICA_SUSPENDIDA', async () => {
    esperarError(await listar(esc.usuarios.adminS, RANGO), 403, 'CLINICA_SUSPENDIDA');
  });

  it('defensa: ADMIN sin clinicaId en la BD (dato inconsistente) -> 500 TENANT_REQUERIDO en vez de listar sin filtro', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const huerfano = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null });

    const res = await listar(huerfano, RANGO);

    esperarError(res, 500, 'TENANT_REQUERIDO');
    expect(res.text).not.toContain(c.martes10.id); // no se filtró ninguna cita
  });

  it('defensa: VETERINARIO sin clinicaId en la BD -> 500 TENANT_REQUERIDO', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const huerfano = crearUsuario(db, 'VETERINARIO', { clinicaId: null });

    esperarError(await listar(huerfano, RANGO), 500, 'TENANT_REQUERIDO');
  });

  it('un fallo inesperado de la BD al listar -> 500 ERROR_INTERNO genérico', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    db.$failNext('cita', 'findMany', new Error('timeout de consulta'));

    const res = await listar(esc.usuarios.adminA, RANGO);

    esperarError(res, 500, 'ERROR_INTERNO');
    expect(res.text).not.toContain('timeout');
  });
});

describe('GET /api/citas - el enlace de la reunión (linkReunion) según el rol', () => {
  it('el CLIENTE no ve el link de una virtual CONFIRMADA en el listado (la fila SÍ lo tiene)', async () => {
    const res = await listar(esc.usuarios.cliente2, RANGO);

    const miercoles = esperarExito(res).find((x) => x.id === c.miercoles.id);
    expect(miercoles.modalidad).toBe('VIRTUAL');
    expect(miercoles.linkReunion).toBeNull();
    expect(res.text).not.toContain('meet.jit.si'); // ni en ningún otro campo
    expect(db.$tabla('cita').find((f) => f.id === c.miercoles.id).linkReunion).toBe(LINK);
  });

  it.each([
    { rol: 'ADMIN_CLINICA', usuario: 'adminA' },
    { rol: 'VETERINARIO asignado', usuario: 'vetA1' },
    { rol: 'SUPER_ADMIN', usuario: 'superAdmin' },
  ])('el $rol sí ve el link de la virtual CONFIRMADA', async ({ usuario }) => {
    const miercoles = esperarExito(await listar(esc.usuarios[usuario], RANGO)).find((x) => x.id === c.miercoles.id);
    expect(miercoles.linkReunion).toBe(LINK);
  });

  it('cuando la cita pasa a EN_CURSO el CLIENTE ya ve el link en el listado', async () => {
    await db.cita.updateMany({ where: { id: c.miercoles.id }, data: { estado: 'EN_CURSO' } });

    const miercoles = esperarExito(await listar(esc.usuarios.cliente2, RANGO)).find((x) => x.id === c.miercoles.id);
    expect(miercoles.linkReunion).toBe(LINK);
  });

  it('una cita presencial siempre devuelve linkReunion null, también para el personal', async () => {
    const martes10 = esperarExito(await listar(esc.usuarios.adminA, RANGO)).find((x) => x.id === c.martes10.id);
    expect(martes10.linkReunion).toBeNull();
  });
});

describe('GET /api/citas/:id', () => {
  it.each(
    casos(['nombre', 'usuario', 'cita', 'status'], [
      ['ADMIN de la misma clínica', 'adminA', 'martes10', 200],
      ['ADMIN de OTRA clínica (no se revela que existe)', 'adminB', 'martes10', 404],
      ['VETERINARIO asignado', 'vetA1', 'martes10', 200],
      ['VETERINARIO de la misma clínica pero NO asignado', 'vetA2', 'martes10', 404],
      ['VETERINARIO de otra clínica', 'vetB1', 'martes10', 404],
      ['CLIENTE dueño de la mascota', 'cliente1', 'martes10', 200],
      ['CLIENTE ajeno', 'cliente2', 'martes10', 404],
      ['SUPER_ADMIN (lectura global) de una cita de A', 'superAdmin', 'martes10', 200],
      ['SUPER_ADMIN (lectura global) de una cita de B', 'superAdmin', 'surMartes', 200],
      ['ADMIN de B sobre una cita de B', 'adminB', 'surMartes', 200],
      ['ADMIN de A sobre una cita de B', 'adminA', 'surMartes', 404],
      ['CLIENTE dueño ve su cita de OTRA clínica (B)', 'cliente1', 'surMartes', 200],
      ['VETERINARIO de B sobre la suya', 'vetB1', 'surMartes', 200],
    ])
  )('$nombre -> $status', async ({ usuario, cita, status }) => {
    const res = await obtener(esc.usuarios[usuario], c[cita].id);

    if (status === 200) {
      const data = esperarExito(res);
      expect(data.id).toBe(c[cita].id);
      noFiltraPassword(res);
    } else {
      esperarError(res, 404, 'CITA_NO_ENCONTRADA');
    }
  });

  it('devuelve la cita con servicio, veterinario, mascota y clínica', async () => {
    const data = esperarExito(await obtener(esc.usuarios.cliente1, c.martes10.id));

    expect(data).toMatchObject({
      id: c.martes10.id,
      estado: 'PENDIENTE',
      fechaHora: '2030-01-15T10:00:00.000Z',
      fechaFin: '2030-01-15T10:30:00.000Z',
      servicio: { nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
      veterinario: { id: esc.usuarios.vetA1.id, nombre: 'Vet A1' },
      mascota: { id: esc.mascotas.firulais.id, nombre: 'Firulais', especie: 'Perro' },
      clinica: { id: esc.clinicas.A.id, slug: 'clinica-norte' },
    });
  });

  it('id inexistente (UUID válido) -> 404 CITA_NO_ENCONTRADA', async () => {
    esperarError(await obtener(esc.usuarios.adminA, crypto.randomUUID()), 404, 'CITA_NO_ENCONTRADA');
  });

  it('id que no es UUID -> 400 VALIDATION_ERROR en el campo id', async () => {
    const res = await api().get('/api/citas/no-es-uuid').set('Authorization', bearer(esc.usuarios.adminA));
    expect(campos(esperarError(res, 400, 'VALIDATION_ERROR'))).toEqual(['id']);
  });

  it('sin token -> 401 TOKEN_INVALIDO', async () => {
    esperarError(await api().get(`/api/citas/${c.martes10.id}`), 401, 'TOKEN_INVALIDO');
  });

  it('un 404 por tenant no se distingue de un id inexistente (mismo código y mismo mensaje)', async () => {
    const ajena = await obtener(esc.usuarios.adminB, c.martes10.id);
    const inexistente = await obtener(esc.usuarios.adminB, crypto.randomUUID());

    expect(ajena.status).toBe(inexistente.status);
    expect(ajena.body).toEqual(inexistente.body);
  });

  it('defensa: ADMIN sin clinicaId en la BD -> 500 TENANT_REQUERIDO (no devuelve la cita)', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const huerfano = crearUsuario(db, 'ADMIN_CLINICA', { clinicaId: null });

    const res = await obtener(huerfano, c.martes10.id);

    esperarError(res, 500, 'TENANT_REQUERIDO');
    expect(res.text).not.toContain(c.martes10.id);
  });

  describe('linkReunion en el detalle', () => {
    it('el CLIENTE no ve el link de una virtual CONFIRMADA, aunque la fila lo tenga', async () => {
      const res = await obtener(esc.usuarios.cliente2, c.miercoles.id);

      const data = esperarExito(res);
      expect(data.estado).toBe('CONFIRMADA');
      expect(data.modalidad).toBe('VIRTUAL');
      expect(data.linkReunion).toBeNull();
      expect(res.text).not.toContain('meet.jit.si');
      expect(db.$tabla('cita').find((f) => f.id === c.miercoles.id).linkReunion).toBe(LINK);
    });

    it.each([
      { rol: 'ADMIN_CLINICA', usuario: 'adminA' },
      { rol: 'VETERINARIO asignado', usuario: 'vetA1' },
      { rol: 'SUPER_ADMIN', usuario: 'superAdmin' },
    ])('el $rol ve el link de la virtual CONFIRMADA', async ({ usuario }) => {
      expect(esperarExito(await obtener(esc.usuarios[usuario], c.miercoles.id)).linkReunion).toBe(LINK);
    });

    it('PENDIENTE virtual: el cliente tampoco lo ve', async () => {
      await db.cita.updateMany({ where: { id: c.miercoles.id }, data: { estado: 'PENDIENTE' } });
      expect(esperarExito(await obtener(esc.usuarios.cliente2, c.miercoles.id)).linkReunion).toBeNull();
    });

    it('EN_CURSO: el cliente ya lo ve', async () => {
      await db.cita.updateMany({ where: { id: c.miercoles.id }, data: { estado: 'EN_CURSO' } });
      expect(esperarExito(await obtener(esc.usuarios.cliente2, c.miercoles.id)).linkReunion).toBe(LINK);
    });

    it.each(['COMPLETADA', 'CANCELADA', 'NO_ASISTIO'])('%s: el cliente vuelve a no verlo', async (estado) => {
      await db.cita.updateMany({ where: { id: c.miercoles.id }, data: { estado } });
      expect(esperarExito(await obtener(esc.usuarios.cliente2, c.miercoles.id)).linkReunion).toBeNull();
    });

    it('virtual EN_CURSO sin link guardado: linkReunion null (no "undefined")', async () => {
      await db.cita.updateMany({ where: { id: c.miercoles.id }, data: { estado: 'EN_CURSO', linkReunion: null } });

      const res = await obtener(esc.usuarios.cliente2, c.miercoles.id);

      expect(esperarExito(res).linkReunion).toBeNull();
      expect(JSON.parse(res.text).data).toHaveProperty('linkReunion', null);
    });
  });
});

describe('cita.service invocado directamente (la ruta ya filtra los roles: defensa en profundidad)', () => {
  const desconocido = () => ({ id: esc.usuarios.vetA1.id, rol: 'INVITADO', clinicaId: esc.clinicas.A.id });

  it('listar con un rol desconocido -> AppError 403 ROL_NO_PERMITIDO (no devuelve citas)', async () => {
    await expect(citaService.listar(desconocido(), {})).rejects.toMatchObject({ status: 403, code: 'ROL_NO_PERMITIDO' });
  });

  it('obtener con un rol desconocido -> AppError 403 ROL_NO_PERMITIDO', async () => {
    await expect(citaService.obtener(desconocido(), c.martes10.id)).rejects.toMatchObject({ status: 403, code: 'ROL_NO_PERMITIDO' });
  });

  it('listar con el reloj congelado y sin rango devuelve { citas, meta } de la semana del lunes 14', async () => {
    const resultado = await citaService.listar({ id: esc.usuarios.superAdmin.id, rol: 'SUPER_ADMIN', clinicaId: null }, {});

    expect(resultado.meta.desde).toBe('2030-01-14T00:00:00.000Z');
    expect(resultado.meta.hasta).toBe('2030-01-21T00:00:00.000Z');
    expect(resultado.meta.total).toBe(7);
    expect(resultado.citas.map((x) => x.id)).toEqual(ids('cruzaInicio', 'martes9', 'martes10', 'surMartes', 'miercoles', 'surJueves', 'cruzaFin'));
  });
});
