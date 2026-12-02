jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de los FAVORITOS (mejora C4) sobre la app completa con el Prisma falso: el CLIENTE marca, quita y lista
// SUS clínicas favoritas (solo ACTIVAS, idempotente, sin ver las de otros) y los demás roles no pueden. Siempre se
// verifica también el estado de la BD falsa.

const crypto = require('crypto');
const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { crearEscenario } = require('../helpers/escenario');
const { crearClinica, crearFavoritoClinica } = require('../helpers/factories');
const { errorPrisma } = require('../helpers/fakePrisma');
const { espiarErrores } = require('../helpers/logs');
const { LIMITE_FAVORITOS } = require('../../src/constants/tienda');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

const RUTA = '/api/favoritos';

function pedir(metodo, ruta, quien, body) {
  let req = api()[metodo.toLowerCase()](ruta);
  if (quien) req = req.set('Authorization', bearer(quien));
  return body === undefined ? req : req.send(body);
}

const favoritos = () => db.$tabla('favoritoClinica');
const de = (cliente) => favoritos().filter((f) => f.clienteId === cliente.id);
const CAMPOS_PUBLICOS = ['id', 'nombre', 'slug', 'direccion', 'telefono', 'logoUrl', 'logoArchivoUrl', 'plantilla', 'colorPrimario', 'colorSecundario'];

describe('GET /api/favoritos', () => {
  it('sin favoritos devuelve una lista vacía', async () => {
    expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1))).toEqual([]);
  });

  it('devuelve SOLO las del cliente, con la forma pública de la clínica y la más reciente primero', async () => {
    crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.A.id, { createdAt: new Date('2030-01-01T10:00:00Z') });
    crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.B.id, { createdAt: new Date('2030-02-01T10:00:00Z') });
    crearFavoritoClinica(db, esc.usuarios.cliente2.id, esc.clinicas.A.id);

    const lista = esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1));
    expect(lista.map((c) => c.id)).toEqual([esc.clinicas.B.id, esc.clinicas.A.id]);
    expect(Object.keys(lista[0]).sort()).toEqual([...CAMPOS_PUBLICOS].sort());
    expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente2)).map((c) => c.id)).toEqual([esc.clinicas.A.id]);
  });

  it('una clínica suspendida deja de aparecer, pero el favorito se conserva', async () => {
    crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.A.id);
    crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.S.id);
    expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1)).map((c) => c.id)).toEqual([esc.clinicas.A.id]);
    expect(de(esc.usuarios.cliente1)).toHaveLength(2);
  });

  it('devuelve como máximo LIMITE_FAVORITOS clínicas', async () => {
    expect(LIMITE_FAVORITOS).toBe(100);
    for (let i = 0; i < LIMITE_FAVORITOS + 3; i += 1) {
      const clinica = crearClinica(db);
      crearFavoritoClinica(db, esc.usuarios.cliente1.id, clinica.id);
    }
    expect(esperarExito(await pedir('GET', RUTA, esc.usuarios.cliente1))).toHaveLength(LIMITE_FAVORITOS);
  });
});

describe('POST /api/favoritos/:clinicaId', () => {
  it('marca la clínica como favorita (200), devuelve la clínica y el cliente sale del token', async () => {
    const res = await pedir('POST', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente1);
    const clinica = esperarExito(res);
    expect(clinica).toMatchObject({ id: esc.clinicas.A.id, nombre: esc.clinicas.A.nombre, slug: esc.clinicas.A.slug });
    expect(Object.keys(clinica).sort()).toEqual([...CAMPOS_PUBLICOS].sort());
    expect(de(esc.usuarios.cliente1).map((f) => f.clinicaId)).toEqual([esc.clinicas.A.id]);
    expect(favoritos()).toHaveLength(1);
  });

  it('es idempotente: repetirlo no falla ni duplica', async () => {
    for (let i = 0; i < 3; i += 1) esperarExito(await pedir('POST', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente1));
    expect(favoritos()).toHaveLength(1);
  });

  it('cada cliente tiene el suyo: el de otro no se toca', async () => {
    esperarExito(await pedir('POST', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente1));
    esperarExito(await pedir('POST', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente2));
    expect(favoritos()).toHaveLength(2);
  });

  it('una clínica suspendida o inexistente -> 404 CLINICA_NO_ENCONTRADA', async () => {
    esperarError(await pedir('POST', `${RUTA}/${esc.clinicas.S.id}`, esc.usuarios.cliente1), 404, 'CLINICA_NO_ENCONTRADA');
    esperarError(await pedir('POST', `${RUTA}/${crypto.randomUUID()}`, esc.usuarios.cliente1), 404, 'CLINICA_NO_ENCONTRADA');
    expect(favoritos()).toHaveLength(0);
  });

  it('un id que no es UUID -> 400 VALIDATION_ERROR', async () => {
    const error = esperarError(await pedir('POST', `${RUTA}/no-es-uuid`, esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
    expect(error.details.map((d) => d.campo)).toEqual(['clinicaId']);
  });

  it('si otra petición lo creó justo antes (P2002) igual responde 200 sin duplicar', async () => {
    db.$failNext('favoritoClinica', 'create', errorPrisma('P2002', { target: ['cliente_id', 'clinica_id'] }));
    const res = await pedir('POST', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente1);
    expect(esperarExito(res).id).toBe(esc.clinicas.A.id);
    expect(favoritos()).toHaveLength(0); // el fallo simulado no llegó a insertar; en la realidad la otra petición ya lo hizo
  });

  it('otro error de la base de datos -> 500 sin filtrar detalles', async () => {
    const errores = espiarErrores();
    db.$failNext('favoritoClinica', 'create', new Error('se cayó la base'));
    const res = await pedir('POST', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente1);
    esperarError(res, 500, 'ERROR_INTERNO');
    expect(JSON.stringify(res.body)).not.toContain('se cayó la base');
    expect(errores).toHaveBeenCalled();
    errores.mockRestore();
  });
});

describe('DELETE /api/favoritos/:clinicaId', () => {
  it('quita el favorito (204 sin cuerpo)', async () => {
    crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.A.id);
    const res = await pedir('DELETE', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente1);
    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect(favoritos()).toHaveLength(0);
  });

  it('es idempotente: si no estaba, también 204', async () => {
    expect((await pedir('DELETE', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente1)).status).toBe(204);
    expect((await pedir('DELETE', `${RUTA}/${crypto.randomUUID()}`, esc.usuarios.cliente1)).status).toBe(204);
  });

  it('no toca el favorito de otro cliente ni el de otras clínicas', async () => {
    crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.A.id);
    crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.B.id);
    crearFavoritoClinica(db, esc.usuarios.cliente2.id, esc.clinicas.A.id);
    await pedir('DELETE', `${RUTA}/${esc.clinicas.A.id}`, esc.usuarios.cliente1);
    expect(favoritos().map((f) => [f.clienteId, f.clinicaId])).toEqual([
      [esc.usuarios.cliente1.id, esc.clinicas.B.id],
      [esc.usuarios.cliente2.id, esc.clinicas.A.id],
    ]);
  });

  it('se puede quitar el favorito de una clínica que luego se suspendió', async () => {
    crearFavoritoClinica(db, esc.usuarios.cliente1.id, esc.clinicas.S.id);
    expect((await pedir('DELETE', `${RUTA}/${esc.clinicas.S.id}`, esc.usuarios.cliente1)).status).toBe(204);
    expect(favoritos()).toHaveLength(0);
  });

  it('un id que no es UUID -> 400', async () => {
    esperarError(await pedir('DELETE', `${RUTA}/xyz`, esc.usuarios.cliente1), 400, 'VALIDATION_ERROR');
  });
});

describe('autenticación y roles', () => {
  const llamadas = [
    ['GET', RUTA],
    ['POST', `${RUTA}/${crypto.randomUUID()}`],
    ['DELETE', `${RUTA}/${crypto.randomUUID()}`],
  ];

  it.each(llamadas)('%s sin token -> 401', async (metodo, ruta) => {
    expect((await pedir(metodo, ruta, null)).status).toBe(401);
  });

  it.each(['adminA', 'vetA1', 'superAdmin'])('%s -> 403 ROL_NO_PERMITIDO en las tres operaciones (solo el CLIENTE tiene favoritos)', async (clave) => {
    for (const [metodo, ruta] of llamadas) {
      esperarError(await pedir(metodo, ruta, esc.usuarios[clave]), 403, 'ROL_NO_PERMITIDO');
    }
    expect(favoritos()).toHaveLength(0);
  });
});
