'use strict';

// Concurrencia REAL contra PostgreSQL de las solicitudes de cita (plan de mejoras, secciones B y G).
//
// Qué se comprueba:
//  1. Aceptar (PENDIENTE -> CONFIRMADA) dos solicitudes SOLAPADAS del mismo veterinario a la vez (una por el
//     veterinario y otra por el administrador): exactamente UNA se confirma (200) y la otra recibe
//     409 HORARIO_NO_DISPONIBLE. cita.service.cambiarEstado revalida el solape dentro de una transacción con
//     pg_advisory_xact_lock(hash(veterinarioId)): la segunda espera a la primera y ve su CONFIRMADA.
//  2. Aceptar la MISMA solicitud a la vez (veterinario y administrador): solo una gana; la otra ve 409
//     CONFLICTO_ESTADO (el UPDATE está condicionado a que siga PENDIENTE) o 422 TRANSICION_INVALIDA (si ya
//     leyó CONFIRMADA). Nunca dos 200.
//  3. Dos clientes simultáneos piden el mismo hueco: ambas solicitudes se crean (201), porque una PENDIENTE
//     NO ocupa el horario.
// El fake en memoria NO puede probar esto (sus transacciones son secuenciales); aquí hay transacciones reales.
//
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: app y Prisma reales.
// Sin reloj falso: las fechas se calculan con Date.now() + días a una hora UTC fija.

const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { limpiarBd } = require('./limpiarBd');
const { crearEscenarioBd, crearCita, fechaFutura } = require('./datos');

const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;

const MS_MIN = 60 * 1000;

// 5 repeticiones, cada una con un horario distinto: [repetición, días desde hoy, hora UTC, minutos].
const REPETICIONES = [
  [1, 2, 10, 0],
  [2, 3, 11, 30],
  [3, 4, 9, 0],
  [4, 5, 15, 30],
  [5, 6, 8, 0],
];

describeDb('Concurrencia real (PostgreSQL): solicitudes de cita', () => {
  let prisma;
  let esc;

  beforeAll(async () => {
    // require diferido: sin DATABASE_URL_TEST este código no se ejecuta (la suite está omitida).
    prisma = require('../../src/config/prisma');
    await prisma.$connect(); // conexión ya abierta: la carrera empieza con las dos peticiones a la vez
  });

  beforeEach(async () => {
    await limpiarBd(prisma);
    esc = await crearEscenarioBd(prisma);
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  // Solicitud PENDIENTE (origen CLIENTE por defecto) del veterinario del escenario con la mascota indicada.
  const solicitud = (mascota, fechaHora) =>
    crearCita(prisma, {
      clinicaId: esc.clinica.id,
      servicioId: esc.servicio.id,
      veterinarioId: esc.vet.id,
      mascotaId: mascota.id,
      fechaHora,
      estado: 'PENDIENTE',
    });

  const aceptar = (usuario, id) =>
    api().patch(`/api/citas/${id}/estado`).set('Authorization', bearer(usuario)).send({ estado: 'CONFIRMADA' });

  const solicitar = (cliente, mascota, fechaHora) =>
    api()
      .post('/api/citas')
      .set('Authorization', bearer(cliente))
      .send({
        clinicaId: esc.clinica.id,
        servicioId: esc.servicio.id,
        veterinarioId: esc.vet.id,
        mascotaId: mascota.id,
        fechaHora,
        modalidad: 'PRESENCIAL',
      });

  const resumir = (respuestas) =>
    JSON.stringify(respuestas.map((r) => ({ status: r.status, body: r.body }))).slice(0, 1200);

  it.each(REPETICIONES)(
    'repetición %i: aceptar a la vez dos solicitudes solapadas (vet + admin) -> [200, 409] y una sola CONFIRMADA',
    async (_repeticion, dias, hh, mm) => {
      const inicio = fechaFutura(dias, hh, mm);
      const solapada = new Date(Date.parse(inicio) + 15 * MS_MIN).toISOString(); // 15 min dentro de la primera
      const primera = await solicitud(esc.mascota1, inicio);
      const segunda = await solicitud(esc.mascota2, solapada);

      const respuestas = await Promise.all([aceptar(esc.vet, primera.id), aceptar(esc.admin, segunda.id)]);

      const estados = respuestas.map((r) => r.status).sort((a, b) => a - b);
      if (estados[0] !== 200 || estados[1] !== 409) {
        // Mensaje con los cuerpos: un 500 (p. ej. deadlock) o un doble 200 se entienden de un vistazo.
        throw new Error(`Se esperaba [200, 409] y llegó [${estados.join(', ')}]. Respuestas: ${resumir(respuestas)}`);
      }

      const ganadora = respuestas.find((r) => r.status === 200);
      const perdedora = respuestas.find((r) => r.status === 409);
      expect(esperarExito(ganadora).estado).toBe('CONFIRMADA');
      esperarError(perdedora, 409, 'HORARIO_NO_DISPONIBLE');

      // En la BD: exactamente una CONFIRMADA (la que devolvió el 200) y la otra sigue PENDIENTE, sin responder.
      const enBd = await prisma.cita.findMany({ where: { veterinarioId: esc.vet.id }, orderBy: { fechaHora: 'asc' } });
      expect(enBd.filter((c) => c.estado === 'CONFIRMADA')).toHaveLength(1);
      const pendientes = enBd.filter((c) => c.estado === 'PENDIENTE');
      expect(pendientes).toHaveLength(1);
      expect(pendientes[0].respondidaEn).toBeNull();
      expect(enBd.find((c) => c.estado === 'CONFIRMADA').id).toBe(esperarExito(ganadora).id);
    }
  );

  it.each(REPETICIONES)(
    'repetición %i: aceptar a la vez LA MISMA solicitud (vet + admin) -> un solo 200 y el otro 409/422',
    async (_repeticion, dias, hh, mm) => {
      const cita = await solicitud(esc.mascota1, fechaFutura(dias, hh, mm));

      const respuestas = await Promise.all([aceptar(esc.vet, cita.id), aceptar(esc.admin, cita.id)]);

      const estados = respuestas.map((r) => r.status).sort((a, b) => a - b);
      if (estados[0] !== 200 || ![409, 422].includes(estados[1])) {
        throw new Error(`Se esperaba [200, 409|422] y llegó [${estados.join(', ')}]. Respuestas: ${resumir(respuestas)}`);
      }
      const perdedora = respuestas.find((r) => r.status !== 200);
      expect(['CONFLICTO_ESTADO', 'TRANSICION_INVALIDA']).toContain(perdedora.body.error.code);

      const enBd = await prisma.cita.findUnique({ where: { id: cita.id } });
      expect(enBd.estado).toBe('CONFIRMADA');
      expect(enBd.respondidaEn).not.toBeNull();
      expect(enBd.leidaEn).not.toBeNull();
    }
  );

  it.each(REPETICIONES)(
    'repetición %i: dos clientes piden a la vez el mismo hueco -> [201, 201] (una PENDIENTE no ocupa el horario)',
    async (_repeticion, dias, hh, mm) => {
      const fechaHora = fechaFutura(dias, hh, mm);

      const respuestas = await Promise.all([
        solicitar(esc.cliente1, esc.mascota1, fechaHora),
        solicitar(esc.cliente2, esc.mascota2, fechaHora),
      ]);

      const estados = respuestas.map((r) => r.status);
      if (estados[0] !== 201 || estados[1] !== 201) {
        throw new Error(`Se esperaba [201, 201] y llegó [${estados.join(', ')}]. Respuestas: ${resumir(respuestas)}`);
      }
      for (const r of respuestas) {
        expect(esperarExito(r, 201)).toMatchObject({ estado: 'PENDIENTE', origen: 'CLIENTE' });
      }

      const enBd = await prisma.cita.findMany({ where: { veterinarioId: esc.vet.id } });
      expect(enBd).toHaveLength(2);
      expect(enBd.map((c) => c.estado)).toEqual(['PENDIENTE', 'PENDIENTE']);
    }
  );

  it('tras confirmar una de dos solicitudes solapadas, un cliente que pide ese hueco recibe 409 HORARIO_NO_DISPONIBLE', async () => {
    const [, dias, hh, mm] = REPETICIONES[0];
    const fechaHora = fechaFutura(dias, hh, mm);
    const primera = await solicitud(esc.mascota1, fechaHora);
    esperarExito(await aceptar(esc.vet, primera.id));

    const res = await solicitar(esc.cliente2, esc.mascota2, fechaHora);

    esperarError(res, 409, 'HORARIO_NO_DISPONIBLE');
  });
});
