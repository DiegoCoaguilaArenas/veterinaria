jest.mock('../../src/config/prisma', () => require('../helpers/fakePrisma').createFakePrisma());

// Integración de los listados públicos GENERALES (sin clínica en la ruta): clínicas activas, consejos y productos de
// todas las clínicas activas y el detalle de un producto. Solo muestran clínicas ACTIVAS y lo que está publicado.

const crypto = require('crypto');
const db = require('../../src/config/prisma');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { crearEscenario } = require('../helpers/escenario');
const { crearProducto, crearRecomendacion } = require('../helpers/factories');

let esc;
beforeEach(() => {
  db.$reset();
  esc = crearEscenario(db);
});

describe('GET /api/public/clinicas', () => {
  it('lista solo las clínicas ACTIVAS, por nombre, con la vista pública y meta de paginación', async () => {
    const res = await api().get('/api/public/clinicas');
    const datos = esperarExito(res);
    expect(datos.map((c) => c.nombre)).toEqual(['Clínica Norte', 'Clínica Sur']);
    expect(datos[0]).toEqual(
      expect.objectContaining({ id: esc.clinicas.A.id, slug: 'clinica-norte', plantilla: expect.any(String), colorPrimario: '#0F766E' })
    );
    expect(res.text).not.toContain('Clínica Suspendida');
    expect(res.text).not.toContain('latitud');
    expect(res.body.meta).toEqual({ total: 2, pagina: 1, limite: 12, paginas: 1 });
  });

  it('pagina con limite y pagina; una query inválida o con campos extra -> 400', async () => {
    const dos = esperarExito(await api().get('/api/public/clinicas?limite=1&pagina=2'));
    expect(dos.map((c) => c.nombre)).toEqual(['Clínica Sur']);
    esperarError(await api().get('/api/public/clinicas?limite=500'), 400, 'VALIDATION_ERROR');
    esperarError(await api().get('/api/public/clinicas?estado=SUSPENDIDA'), 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/public/recomendaciones', () => {
  it('reúne los consejos activos de las clínicas activas, con la clínica y sin autor, los más recientes primero', async () => {
    const vieja = crearRecomendacion(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { titulo: 'Vieja' });
    await db.recomendacion.updateMany({ where: { id: vieja.id }, data: { updatedAt: new Date('2026-01-01T00:00:00Z') } });
    crearRecomendacion(db, esc.clinicas.B.id, esc.usuarios.vetB1.id, { titulo: 'Reciente' });
    crearRecomendacion(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { titulo: 'Inactiva', activa: false });
    crearRecomendacion(db, esc.clinicas.S.id, esc.usuarios.adminS.id, { titulo: 'De suspendida' });

    const res = await api().get('/api/public/recomendaciones');
    const datos = esperarExito(res);
    expect(datos.map((r) => r.titulo)).toEqual(['Reciente', 'Vieja']);
    expect(datos[0]).toEqual(
      expect.objectContaining({
        especie: 'PERRO',
        categoria: 'CUIDADO',
        especieNombre: expect.any(String),
        categoriaNombre: expect.any(String),
        clinica: { id: esc.clinicas.B.id, nombre: 'Clínica Sur', slug: 'clinica-sur' },
      })
    );
    expect(res.text).not.toContain('autorId');
    expect(res.text).not.toContain(esc.usuarios.vetB1.nombre);
    expect(res.body.meta).toEqual({ total: 2, pagina: 1, limite: 12, paginas: 1 });
  });

  it('filtra por especie y categoría, pagina y valida la query', async () => {
    crearRecomendacion(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { titulo: 'Perro cuidado', especie: 'PERRO', categoria: 'CUIDADO' });
    crearRecomendacion(db, esc.clinicas.A.id, esc.usuarios.vetA1.id, { titulo: 'Gato limpieza', especie: 'GATO', categoria: 'LIMPIEZA' });
    const titulos = async (q) => esperarExito(await api().get(`/api/public/recomendaciones?${q}`)).map((r) => r.titulo);
    expect(await titulos('especie=GATO')).toEqual(['Gato limpieza']);
    expect(await titulos('categoria=CUIDADO')).toEqual(['Perro cuidado']);
    expect(await titulos('limite=1&pagina=2')).toHaveLength(1);
    esperarError(await api().get('/api/public/recomendaciones?especie=DRAGON'), 400, 'VALIDATION_ERROR');
    esperarError(await api().get('/api/public/recomendaciones?limite=500'), 400, 'VALIDATION_ERROR');
  });

  it('sin consejos devuelve una lista vacía (no un error)', async () => {
    const res = await api().get('/api/public/recomendaciones');
    expect(esperarExito(res)).toEqual([]);
    expect(res.body.meta.total).toBe(0);
  });
});

describe('GET /api/public/productos', () => {
  it('reúne los productos activos de las clínicas activas, con su clínica, sin datos internos', async () => {
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Collar', precio: 12.5, categoria: 'ACCESORIO' });
    crearProducto(db, esc.clinicas.B.id, { nombre: 'Alimento', precio: 80, categoria: 'ALIMENTO' });
    crearProducto(db, esc.clinicas.A.id, { nombre: 'Oculto', activo: false });
    crearProducto(db, esc.clinicas.S.id, { nombre: 'De suspendida' });

    const res = await api().get('/api/public/productos');
    const datos = esperarExito(res);
    expect(datos.map((p) => p.nombre).sort()).toEqual(['Alimento', 'Collar']);
    const alimento = datos.find((p) => p.nombre === 'Alimento');
    expect(alimento).toEqual(
      expect.objectContaining({
        precio: 80,
        categoria: 'ALIMENTO',
        categoriaNombre: expect.any(String),
        clinica: { id: esc.clinicas.B.id, nombre: 'Clínica Sur', slug: 'clinica-sur' },
      })
    );
    expect(res.text).not.toContain('imagenClave');
    expect(res.text).not.toContain('Oculto');
    expect(res.text).not.toContain('De suspendida');
    expect(res.body.meta).toEqual({ total: 2, pagina: 1, limite: 12, paginas: 1 });
  });

  it('filtros por categoría y texto, paginación y query inválida', async () => {
    for (const [nombre, categoria] of [['Alimento A', 'ALIMENTO'], ['Alimento B', 'ALIMENTO'], ['Collar', 'ACCESORIO']]) {
      crearProducto(db, esc.clinicas.A.id, { nombre, categoria });
    }
    const nombres = async (q) => esperarExito(await api().get(`/api/public/productos?${q}`)).map((p) => p.nombre).sort();
    expect(await nombres('categoria=ACCESORIO')).toEqual(['Collar']);
    expect(await nombres('q=alimento')).toEqual(['Alimento A', 'Alimento B']);
    expect(await nombres('limite=1&pagina=3')).toHaveLength(1);
    esperarError(await api().get('/api/public/productos?categoria=JUGUETE'), 400, 'VALIDATION_ERROR');
    esperarError(await api().get('/api/public/productos?clinicaId=x'), 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/public/productos/:id', () => {
  it('devuelve el producto activo con su clínica', async () => {
    const p = crearProducto(db, esc.clinicas.A.id, { nombre: 'Collar', precio: 12.5, stock: 3 });
    const dato = esperarExito(await api().get(`/api/public/productos/${p.id}`));
    expect(dato).toEqual({
      id: p.id,
      nombre: 'Collar',
      descripcion: null,
      precio: 12.5,
      stock: 3,
      categoria: expect.any(String),
      categoriaNombre: expect.any(String),
      imagenUrl: null,
      clinica: { id: esc.clinicas.A.id, nombre: 'Clínica Norte', slug: 'clinica-norte' },
    });
  });

  it('inactivo, de una clínica suspendida o inexistente -> 404; id que no es UUID -> 400', async () => {
    const oculto = crearProducto(db, esc.clinicas.A.id, { nombre: 'Oculto', activo: false });
    const deSuspendida = crearProducto(db, esc.clinicas.S.id, { nombre: 'De suspendida' });
    for (const id of [oculto.id, deSuspendida.id, crypto.randomUUID()]) {
      esperarError(await api().get(`/api/public/productos/${id}`), 404, 'PRODUCTO_NO_ENCONTRADO');
    }
    esperarError(await api().get('/api/public/productos/no-es-uuid'), 400, 'VALIDATION_ERROR');
  });
});
