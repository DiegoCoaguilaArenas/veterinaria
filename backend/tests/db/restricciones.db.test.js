'use strict';

// Restricciones y tipos REALES de PostgreSQL (plan de pruebas, sección 2): lo que el fake en memoria
// solo replica "a mano" (unicidad insensible a mayúsculas, FK Restrict, Decimal(10,2)).
//
//   (a) nombre de servicio duplicado con otra capitalización -> 409 SERVICIO_DUPLICADO
//   (b) unicidad (clinicaId, nombre) de la BD -> P2002
//   (c) FK Restrict servicio-citas -> P2003 en Prisma y 409 SERVICIO_CON_CITAS en la API
//   (d) precio Decimal(10,2) -> la API lo devuelve como número
//
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: app y Prisma reales.

const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { limpiarBd } = require('./limpiarBd');
const { crearEscenarioBd, crearServicio, crearCita, fechaFutura } = require('./datos');

const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;

describeDb('Restricciones reales de PostgreSQL (unicidad, FK Restrict, Decimal)', () => {
  let prisma;
  let esc; // esc.servicio se llama 'Consulta general' (ver datos.crearEscenarioBd)

  beforeAll(async () => {
    // require diferido: sin DATABASE_URL_TEST este código no se ejecuta (la suite está omitida).
    prisma = require('../../src/config/prisma');
    await prisma.$connect();
  });

  beforeEach(async () => {
    await limpiarBd(prisma);
    esc = await crearEscenarioBd(prisma);
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  const comoAdmin = () => ({ Authorization: bearer(esc.admin) });

  it("(a) 'consulta GENERAL' duplicado -> 409 SERVICIO_DUPLICADO (comparación insensible a mayúsculas en PostgreSQL)", async () => {
    // Ya existe 'Consulta general' en la clínica; se intenta crear el mismo nombre con otra capitalización.
    const res = await api()
      .post('/api/servicios')
      .set(comoAdmin())
      .send({ nombre: 'consulta GENERAL', nombreIcono: 'Stethoscope', duracionMin: 30, precio: 60 });

    esperarError(res, 409, 'SERVICIO_DUPLICADO');
    // No se creó ninguna fila nueva.
    expect(await prisma.servicio.count({ where: { clinicaId: esc.clinica.id } })).toBe(1);
  });

  it('(b) dos prisma.servicio.create con el mismo nombre en la misma clínica -> la 2.ª falla con P2002', async () => {
    await crearServicio(prisma, esc.clinica.id, { nombre: 'Vacunación' });

    const segunda = crearServicio(prisma, esc.clinica.id, { nombre: 'Vacunación' });
    // errorHandler y servicio.service reconocen este error por `code` (P2002) y `name`.
    await expect(segunda).rejects.toMatchObject({ code: 'P2002', name: 'PrismaClientKnownRequestError' });

    expect(await prisma.servicio.count({ where: { clinicaId: esc.clinica.id, nombre: 'Vacunación' } })).toBe(1);
  });

  it('(c) servicio con citas: prisma.servicio.delete -> P2003 y DELETE /api/servicios/:id -> 409 SERVICIO_CON_CITAS', async () => {
    await crearCita(prisma, {
      clinicaId: esc.clinica.id,
      servicioId: esc.servicio.id,
      veterinarioId: esc.vet.id,
      mascotaId: esc.mascota1.id,
      fechaHora: fechaFutura(3),
    });

    // Restricción real: la FK citas.servicio_id (ON DELETE RESTRICT) impide borrar el servicio.
    await expect(prisma.servicio.delete({ where: { id: esc.servicio.id } })).rejects.toMatchObject({ code: 'P2003' });

    // La API lo traduce a 409 SERVICIO_CON_CITAS (aconseja desactivarlo en lugar de borrarlo).
    const res = await api().delete(`/api/servicios/${esc.servicio.id}`).set(comoAdmin());
    esperarError(res, 409, 'SERVICIO_CON_CITAS');

    // El servicio y su cita siguen en la BD.
    expect(await prisma.servicio.findUnique({ where: { id: esc.servicio.id } })).not.toBeNull();
    expect(await prisma.cita.count({ where: { servicioId: esc.servicio.id } })).toBe(1);
  });

  it('(d) precio 19.99 se guarda en Decimal(10,2) y la API lo devuelve como número', async () => {
    const creado = await api()
      .post('/api/servicios')
      .set(comoAdmin())
      .send({ nombre: 'Baño medicado', nombreIcono: 'Bath', duracionMin: 45, precio: 19.99 });
    const servicio = esperarExito(creado, 201);
    expect(servicio.precio).toBe(19.99);
    expect(typeof servicio.precio).toBe('number');

    // La columna es numeric(10,2): el valor sale de PostgreSQL con 2 decimales.
    const [{ precio: textoBd }] = await prisma.$queryRaw`SELECT precio::text AS precio FROM servicios WHERE id::text = ${servicio.id}`;
    expect(textoBd).toBe('19.99');

    // Prisma devuelve un Decimal (objeto), no un number: serializeServicio lo convierte con Number().
    const fila = await prisma.servicio.findUnique({ where: { id: servicio.id } });
    expect(typeof fila.precio).toBe('object');
    expect(fila.precio.toString()).toBe('19.99');

    // También en el listado.
    const lista = esperarExito(await api().get('/api/servicios').set(comoAdmin()));
    const delListado = lista.find((s) => s.id === servicio.id);
    expect(delListado.precio).toBe(19.99);
    expect(typeof delListado.precio).toBe('number');
  });
});
