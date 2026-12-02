'use strict';

// Concurrencia REAL contra PostgreSQL de la ADOPCIÓN (fase 7 del plan de tienda y adopción).
//
// Qué se comprueba (el fake en memoria NO puede: sus transacciones son secuenciales):
//  1. Aprobar a la vez DOS solicitudes de la misma mascota: exactamente una gana (200) y la otra recibe 409
//     MASCOTA_NO_DISPONIBLE (candado pg_advisory_xact_lock('adopcion:<id>')). La mascota queda ADOPTADA UNA vez y
//     solo el ganador recibe la Mascota (mejora C3); la perdedora NO se rechaza sola (queda PENDIENTE «en conflicto»).
//  2. Aprobar la MISMA solicitud a la vez (veterinario y administrador): nunca dos 200 ni dos Mascotas.
//  3. El mismo cliente solicita la misma mascota 3 veces a la vez: se crea UNA (201) y las demás reciben 409
//     SOLICITUD_ADOPCION_DUPLICADA.
//  4. Seis fotos subidas a la vez a una mascota (el tope es 4): se guardan exactamente 4, con órdenes 0..3 sin
//     repetir, y las demás reciben 409 LIMITE_FOTOS.
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: app y Prisma reales.

const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { PNG_VALIDO } = require('../helpers/imagenes');
const { limpiarBd } = require('./limpiarBd');
const { crearEscenarioBd, crearMascotaAdopcion, crearSolicitudAdopcion } = require('./datos');

const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;

const REPETICIONES = 5;

describeDb('Concurrencia real (PostgreSQL): adopción', () => {
  let prisma;
  let esc;

  beforeAll(async () => {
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

  const aprobar = (usuario, id) =>
    api().patch(`/api/solicitudes-adopcion/${id}/estado`).set('Authorization', bearer(usuario)).send({ estado: 'APROBADA' });
  const solicitar = (cliente, mascotaId) =>
    api()
      .post(`/api/adopciones/${mascotaId}/solicitudes`)
      .set('Authorization', bearer(cliente))
      .send({ mensaje: 'Tengo jardín y mucho tiempo para dedicarle.' });
  const subirFoto = (usuario, mascotaId) =>
    api()
      .post(`/api/adopciones/${mascotaId}/fotos`)
      .set('Authorization', bearer(usuario))
      .attach('foto', PNG_VALIDO, { filename: 'f.png', contentType: 'image/png' });
  const mascotasDe = (cliente) => prisma.mascota.findMany({ where: { usuarioId: cliente.id } });

  it(`dos solicitudes de la misma mascota aprobadas a la vez: una gana, la otra 409 MASCOTA_NO_DISPONIBLE y solo el ganador recibe la Mascota (${REPETICIONES} repeticiones)`, async () => {
    for (let repeticion = 1; repeticion <= REPETICIONES; repeticion += 1) {
      const nombre = `Rocky ${repeticion}`;
      const mascota = await crearMascotaAdopcion(prisma, esc.clinica.id, { nombre, raza: 'Mestizo', edadMeses: 24 });
      const s1 = await crearSolicitudAdopcion(prisma, mascota.id, esc.cliente1.id);
      const s2 = await crearSolicitudAdopcion(prisma, mascota.id, esc.cliente2.id);

      const [r1, r2] = await Promise.all([aprobar(esc.vet, s1.id), aprobar(esc.admin, s2.id)]);

      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      const [ganadora, perdedora] = r1.status === 200 ? [s1, s2] : [s2, s1];
      esperarError(r1.status === 409 ? r1 : r2, 409, 'MASCOTA_NO_DISPONIBLE');
      expect((await prisma.mascotaAdopcion.findUnique({ where: { id: mascota.id } })).estado).toBe('ADOPTADA');
      expect((await prisma.solicitudAdopcion.findUnique({ where: { id: ganadora.id } })).estado).toBe('APROBADA');
      // La perdedora NO se rechaza sola: queda PENDIENTE (en la bandeja sale «en conflicto»).
      expect((await prisma.solicitudAdopcion.findUnique({ where: { id: perdedora.id } })).estado).toBe('PENDIENTE');

      // Mejora C3: la Mascota se creó UNA vez y solo para el ganador (dueño de la solicitud aprobada).
      const ganador = ganadora.id === s1.id ? esc.cliente1 : esc.cliente2;
      const otro = ganador === esc.cliente1 ? esc.cliente2 : esc.cliente1;
      const creadas = (await mascotasDe(ganador)).filter((m) => m.nombre === nombre);
      expect(creadas).toHaveLength(1);
      expect(creadas[0]).toMatchObject({ especie: 'Perro', raza: 'Mestizo' });
      expect((await mascotasDe(otro)).filter((m) => m.nombre === nombre)).toHaveLength(0);
    }
  });

  it('aprobar la MISMA solicitud a la vez (veterinario y administrador): nunca dos 200 ni dos Mascotas', async () => {
    const mascota = await crearMascotaAdopcion(prisma, esc.clinica.id, { nombre: 'Michi' });
    const solicitud = await crearSolicitudAdopcion(prisma, mascota.id, esc.cliente1.id);

    const [r1, r2] = await Promise.all([aprobar(esc.vet, solicitud.id), aprobar(esc.admin, solicitud.id)]);

    expect([r1.status, r2.status].filter((s) => s === 200)).toHaveLength(1);
    expect([r1.status, r2.status].filter((s) => s !== 200)[0]).toBeGreaterThanOrEqual(409);
    expect((await mascotasDe(esc.cliente1)).filter((m) => m.nombre === 'Michi')).toHaveLength(1);
  });

  it('el mismo cliente solicita la misma mascota 3 veces a la vez: una se crea y las demás 409 SOLICITUD_ADOPCION_DUPLICADA', async () => {
    const mascota = await crearMascotaAdopcion(prisma, esc.clinica.id);

    const respuestas = await Promise.all([solicitar(esc.cliente1, mascota.id), solicitar(esc.cliente1, mascota.id), solicitar(esc.cliente1, mascota.id)]);

    expect(respuestas.filter((r) => r.status === 201)).toHaveLength(1);
    for (const r of respuestas.filter((x) => x.status !== 201)) esperarError(r, 409, 'SOLICITUD_ADOPCION_DUPLICADA');
    expect(await prisma.solicitudAdopcion.count({ where: { mascotaAdopcionId: mascota.id, clienteId: esc.cliente1.id } })).toBe(1);
  });

  it('seis fotos subidas a la vez (tope 4): se guardan exactamente 4 con órdenes 0..3 y las demás 409 LIMITE_FOTOS', async () => {
    const mascota = await crearMascotaAdopcion(prisma, esc.clinica.id);

    const respuestas = await Promise.all(Array.from({ length: 6 }, () => subirFoto(esc.vet, mascota.id)));

    expect(respuestas.filter((r) => r.status === 200)).toHaveLength(4);
    for (const r of respuestas.filter((x) => x.status !== 200)) esperarError(r, 409, 'LIMITE_FOTOS');
    const fotos = await prisma.fotoAdopcion.findMany({ where: { mascotaAdopcionId: mascota.id }, orderBy: { orden: 'asc' } });
    expect(fotos.map((f) => f.orden)).toEqual([0, 1, 2, 3]);
    expect(new Set(fotos.map((f) => f.clave)).size).toBe(4);
    // El detalle del personal confirma las 4 fotos con la portada de orden 0.
    const detalle = esperarExito(await api().get(`/api/adopciones/${mascota.id}`).set('Authorization', bearer(esc.admin)));
    expect(detalle.fotos).toHaveLength(4);
    expect(detalle.portadaUrl).toBe(detalle.fotos[0].url);
  });
});
