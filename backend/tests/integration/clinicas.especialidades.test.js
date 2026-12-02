jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de PUT /api/clinicas/mia/especialidades sobre la app completa con el Prisma falso en memoria:
// reemplazo del conjunto (delete de las que sobran + create de las nuevas, en una transacción), validación
// (máx. 5, sin repetidas, solo claves del catálogo), roles y aislamiento entre clínicas (el tenant sale del token).

const crypto = require('crypto');
const db = require('../../src/config/prisma'); // misma instancia (el fake) que usa la app
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearClinicaEspecialidad } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const { CLAVES_ETIQUETAS } = require('../../src/constants/etiquetas');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

// --- utilidades locales -------------------------------------------------------------------

const RUTA = '/api/clinicas/mia/especialidades';

/** PUT. `quien`: undefined (sin Authorization), un string (cabecera cruda) o un usuario del escenario. */
function poner(quien, body) {
  let req = api().put(RUTA);
  if (typeof quien === 'string') req = req.set('Authorization', quien);
  else if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const filas = () => db.$tabla('clinicaEspecialidad');
const de = (clinica) => filas().filter((f) => f.clinicaId === clinica.id).map((f) => f.etiqueta).sort();
const campos = (error) => error.details.map((d) => d.campo);
const silenciarConsola = () => jest.spyOn(console, 'error').mockImplementation(() => {});

// =============================================================================================
describe('PUT /api/clinicas/mia/especialidades: reemplazo del conjunto', () => {
  it('desde cero: crea las etiquetas y responde 200 con las claves en el orden del catálogo', async () => {
    const res = await poner(esc.usuarios.adminA, { etiquetas: ['CIRUGIA', 'DERMATOLOGIA'] });

    expect(esperarExito(res)).toEqual(['DERMATOLOGIA', 'CIRUGIA']); // orden del catálogo, no el enviado
    expect(res.body.message).toBe('Especialidades actualizadas');
    expect(de(esc.clinicas.A)).toEqual(['CIRUGIA', 'DERMATOLOGIA']);
  });

  it('reemplaza: quita las que sobran, añade las nuevas y conserva las que se repiten (misma fila)', async () => {
    const conservada = crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'ODONTOLOGIA' });

    const data = esperarExito(await poner(esc.usuarios.adminA, { etiquetas: ['DERMATOLOGIA', 'FELINOS'] }));

    expect(data).toEqual(['DERMATOLOGIA', 'FELINOS']);
    expect(de(esc.clinicas.A)).toEqual(['DERMATOLOGIA', 'FELINOS']);
    expect(filas().find((f) => f.id === conservada.id)).toBeDefined(); // no se borra y recrea lo que ya estaba
  });

  it('lista vacía: las quita todas y responde []', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });

    expect(esperarExito(await poner(esc.usuarios.adminA, { etiquetas: [] }))).toEqual([]);
    expect(de(esc.clinicas.A)).toEqual([]);
  });

  it('es idempotente: repetir el mismo conjunto da el mismo resultado y no duplica filas', async () => {
    const cuerpo = { etiquetas: ['CIRUGIA', 'FELINOS'] };

    const primera = esperarExito(await poner(esc.usuarios.adminA, cuerpo));
    const segunda = esperarExito(await poner(esc.usuarios.adminA, cuerpo));

    expect(segunda).toEqual(primera);
    expect(filas()).toHaveLength(2);
  });

  it('admite exactamente 5 etiquetas (el máximo)', async () => {
    const cinco = CLAVES_ETIQUETAS.slice(0, 5);

    const data = esperarExito(await poner(esc.usuarios.adminA, { etiquetas: cinco }));

    expect(data).toEqual(cinco);
    expect(de(esc.clinicas.A)).toHaveLength(5);
  });

  it('se ve en GET /clinicas/mia y en la ficha pública por slug', async () => {
    await poner(esc.usuarios.adminA, { etiquetas: ['CIRUGIA', 'DERMATOLOGIA'] });

    const mia = esperarExito(await api().get('/api/clinicas/mia').set('Authorization', bearer(esc.usuarios.vetA1)));
    const ficha = esperarExito(await api().get('/api/public/clinicas/clinica-norte'));

    expect(mia.especialidades).toEqual(['DERMATOLOGIA', 'CIRUGIA']);
    expect(ficha.especialidades).toEqual(['DERMATOLOGIA', 'CIRUGIA']);
  });

  it('alimenta la búsqueda por necesidad', async () => {
    await poner(esc.usuarios.adminA, { etiquetas: ['DERMATOLOGIA'] });

    const res = await api().get('/api/public/clinicas/buscar?q=se%20rasca%20mucho');

    expect(esperarExito(res).map((c) => c.slug)).toEqual(['clinica-norte']);
  });

  it('usa una transacción con candado por clínica y NO usa upsert ni createMany', async () => {
    const crear = jest.spyOn(db.clinicaEspecialidad, 'create');
    const upsert = jest.spyOn(db.clinicaEspecialidad, 'upsert');
    const createMany = jest.spyOn(db.clinicaEspecialidad, 'createMany');

    esperarExito(await poner(esc.usuarios.adminA, { etiquetas: ['CIRUGIA'] }));

    expect(db.$calls.transaction).toBe(1);
    expect(db.$calls.queryRaw.some((q) => /pg_advisory_xact_lock/.test(q.sql))).toBe(true);
    expect(crear).toHaveBeenCalledTimes(1);
    expect(upsert).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
  });

  it('si una creación falla, la transacción se revierte (rollback): no queda a medias', async () => {
    silenciarConsola();
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'ODONTOLOGIA' });
    db.$failNext('clinicaEspecialidad', 'create', new Error('boom'));

    const res = await poner(esc.usuarios.adminA, { etiquetas: ['CIRUGIA', 'FELINOS'] });

    esperarError(res, 500, 'ERROR_INTERNO');
    expect(res.text).not.toContain('boom');
    expect(de(esc.clinicas.A)).toEqual(['ODONTOLOGIA']); // el delete de ODONTOLOGIA también se deshizo
  });

  it('una carrera con otra petición (P2002 al crear) responde el 409 DUPLICADO genérico y no deja filas de más', async () => {
    silenciarConsola();
    db.$failNext('clinicaEspecialidad', 'create', errorPrisma('P2002', { target: ['clinica_id', 'etiqueta'] }));

    esperarError(await poner(esc.usuarios.adminA, { etiquetas: ['CIRUGIA'] }), 409, 'DUPLICADO');

    expect(de(esc.clinicas.A)).toEqual([]);
  });
});

// =============================================================================================
describe('PUT /api/clinicas/mia/especialidades: validación', () => {
  const sinCambios = () => expect(de(esc.clinicas.A)).toEqual(['CIRUGIA', 'DERMATOLOGIA']);
  beforeEach(() => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'CIRUGIA' });
  });

  it.each([
    ['sin cuerpo', undefined, ['etiquetas']],
    ['cuerpo vacío', {}, ['etiquetas']],
    ['etiquetas no es una lista', { etiquetas: 'CIRUGIA' }, ['etiquetas']],
    ['etiquetas es null', { etiquetas: null }, ['etiquetas']],
    ['una clave que no existe', { etiquetas: ['NO_EXISTE'] }, ['etiquetas.0']],
    ['una clave en minúsculas', { etiquetas: ['cirugia'] }, ['etiquetas.0']],
    ['una clave que no es texto', { etiquetas: [7] }, ['etiquetas.0']],
    ['etiquetas repetidas', { etiquetas: ['CIRUGIA', 'CIRUGIA'] }, ['etiquetas']],
    ['6 etiquetas (más del máximo)', { etiquetas: CLAVES_ETIQUETAS.slice(0, 6) }, ['etiquetas']],
    ['18 etiquetas', { etiquetas: [...CLAVES_ETIQUETAS] }, ['etiquetas']],
    ['un campo no permitido', { etiquetas: [], extra: 1 }, ['extra']],
  ])('400 VALIDATION_ERROR: %s (y la BD no cambia)', async (_nombre, body, esperados) => {
    const error = esperarError(await poner(esc.usuarios.adminA, body), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(esperados);
    sinCambios();
  });

  it('un clinicaId en el body se rechaza (el tenant sale del token) y no toca a otra clínica', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'ODONTOLOGIA' });

    const error = esperarError(await poner(esc.usuarios.adminA, { etiquetas: [], clinicaId: esc.clinicas.B.id }), 400, 'VALIDATION_ERROR');

    expect(campos(error)).toEqual(['clinicaId']);
    expect(de(esc.clinicas.B)).toEqual(['ODONTOLOGIA']);
    sinCambios();
  });

  it('JSON roto: 400 JSON_INVALIDO', async () => {
    const res = await api().put(RUTA).set('Authorization', bearer(esc.usuarios.adminA)).set('Content-Type', 'application/json').send('{ "etiquetas": [');

    esperarError(res, 400, 'JSON_INVALIDO');
    sinCambios();
  });
});

// =============================================================================================
describe('PUT /api/clinicas/mia/especialidades: roles y autenticación', () => {
  beforeEach(() => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
  });

  it.each([['vetA1'], ['vetB1'], ['cliente1'], ['superAdmin']])('%s: 403 ROL_NO_PERMITIDO y la BD no cambia', async (quien) => {
    esperarError(await poner(esc.usuarios[quien], { etiquetas: ['CIRUGIA'] }), 403, 'ROL_NO_PERMITIDO');

    expect(de(esc.clinicas.A)).toEqual(['DERMATOLOGIA']);
    expect(de(esc.clinicas.B)).toEqual([]);
  });

  it('el rol se comprueba antes que el cuerpo: un veterinario con cuerpo inválido recibe 403, no 400', async () => {
    esperarError(await poner(esc.usuarios.vetA1, { etiquetas: ['NO_EXISTE'], clinicaId: 'x' }), 403, 'ROL_NO_PERMITIDO');
  });

  it('administrador de una clínica SUSPENDIDA: 403 CLINICA_SUSPENDIDA', async () => {
    esperarError(await poner(esc.usuarios.adminS, { etiquetas: ['CIRUGIA'] }), 403, 'CLINICA_SUSPENDIDA');

    expect(de(esc.clinicas.S)).toEqual([]);
  });

  it('sin token o con token inválido: 401 TOKEN_INVALIDO', async () => {
    esperarError(await poner(undefined, { etiquetas: [] }), 401, 'TOKEN_INVALIDO');
    esperarError(await poner('Bearer basura', { etiquetas: [] }), 401, 'TOKEN_INVALIDO');
    expect(de(esc.clinicas.A)).toEqual(['DERMATOLOGIA']);
  });
});

// =============================================================================================
describe('PUT /api/clinicas/mia/especialidades: aislamiento entre clínicas (tenant)', () => {
  it('el administrador de A solo cambia las de A: las de B quedan intactas aunque compartan etiquetas', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.A.id, { etiqueta: 'DERMATOLOGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'DERMATOLOGIA' });
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'ODONTOLOGIA' });
    const antesB = filas().filter((f) => f.clinicaId === esc.clinicas.B.id);

    await poner(esc.usuarios.adminA, { etiquetas: [] }); // quita DERMATOLOGIA de A: la de B con la misma etiqueta NO

    expect(de(esc.clinicas.A)).toEqual([]);
    expect(filas().filter((f) => f.clinicaId === esc.clinicas.B.id)).toEqual(antesB);
  });

  it('crear en A una etiqueta que B ya tiene no choca con la restricción única (es por clínica)', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'CIRUGIA' });

    expect(esperarExito(await poner(esc.usuarios.adminA, { etiquetas: ['CIRUGIA'] }))).toEqual(['CIRUGIA']);

    expect(de(esc.clinicas.A)).toEqual(['CIRUGIA']);
    expect(de(esc.clinicas.B)).toEqual(['CIRUGIA']);
  });

  it('cada administrador ve en la respuesta solo las suyas', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'ODONTOLOGIA' });

    expect(esperarExito(await poner(esc.usuarios.adminA, { etiquetas: ['CIRUGIA'] }))).toEqual(['CIRUGIA']);
    expect(esperarExito(await poner(esc.usuarios.adminB, { etiquetas: ['ODONTOLOGIA', 'FELINOS'] }))).toEqual(['ODONTOLOGIA', 'FELINOS']);
  });

  it('el tenant sale del usuario en la BD, no del token: un token con otra clínica falsificada se ignora', async () => {
    crearClinicaEspecialidad(db, esc.clinicas.B.id, { etiqueta: 'ODONTOLOGIA' });
    const falsificado = bearer(esc.usuarios.adminA, { payload: { clinicaId: esc.clinicas.B.id } });

    esperarExito(await poner(falsificado, { etiquetas: ['CIRUGIA'] }));

    expect(de(esc.clinicas.A)).toEqual(['CIRUGIA']);
    expect(de(esc.clinicas.B)).toEqual(['ODONTOLOGIA']);
  });

  it('el servicio sin tenant falla en voz alta (500 TENANT_REQUERIDO), nunca consulta sin filtro', async () => {
    silenciarConsola();
    const clinicaService = require('../../src/modules/clinicas/clinica.service');

    await expect(clinicaService.actualizarEspecialidades(undefined, ['CIRUGIA'])).rejects.toMatchObject({ status: 500, code: 'TENANT_REQUERIDO' });
    expect(filas()).toHaveLength(0);
  });

  it('un id de clínica inexistente en el servicio no se puede inventar por la API (el id no viaja en la ruta)', async () => {
    const res = await api().put(`/api/clinicas/${crypto.randomUUID()}/especialidades`).set('Authorization', bearer(esc.usuarios.adminA)).send({ etiquetas: [] });

    esperarError(res, 404, 'RUTA_NO_ENCONTRADA');
  });
});
