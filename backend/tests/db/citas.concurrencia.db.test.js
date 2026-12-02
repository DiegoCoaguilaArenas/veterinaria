'use strict';

// Concurrencia REAL contra PostgreSQL (plan de pruebas, sección 2).
//
// Qué se comprueba: dos citas SIMULTÁNEAS DEL PERSONAL (administrador y veterinario) del mismo veterinario y
// el mismo horario nunca crean dos citas confirmadas. cita.service.crear serializa por veterinario con
// pg_advisory_xact_lock dentro de una transacción: la segunda espera, ve la cita recién creada y responde
// 409 HORARIO_NO_DISPONIBLE. (Las SOLICITUDES de clientes son PENDIENTE y no ocupan horario: su concurrencia,
// y la de aceptarlas, está en solicitudes.aceptar.concurrencia.db.test.js.)
// El fake en memoria NO puede probar esto (es secuencial); aquí sí hay transacciones reales.
//
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: app y Prisma reales.
// Sin reloj falso: las fechas se calculan con Date.now() + días a una hora UTC fija.

const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { limpiarBd } = require('./limpiarBd');
const { crearEscenarioBd, fechaFutura } = require('./datos');

const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;

// 5 repeticiones, cada una con un horario distinto: [repetición, días desde hoy, hora UTC, minutos].
const REPETICIONES = [
  [1, 2, 10, 0],
  [2, 3, 11, 30],
  [3, 4, 9, 0],
  [4, 5, 15, 30],
  [5, 6, 8, 0],
];

describeDb('Concurrencia real (PostgreSQL): dos citas simultáneas del personal para el mismo veterinario', () => {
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

  // El administrador (indica el veterinario) y el propio veterinario (agenda para sí mismo) programan una cita
  // para pacientes distintos: el choque es solo por veterinario y horario.
  const programar = (usuario, mascota, fechaHora) =>
    api()
      .post('/api/citas')
      .set('Authorization', bearer(usuario))
      .send({
        ...(usuario.rol === 'ADMIN_CLINICA' ? { veterinarioId: esc.vet.id } : {}),
        servicioId: esc.servicio.id,
        mascotaId: mascota.id,
        fechaHora,
        modalidad: 'PRESENCIAL',
      });

  it.each(REPETICIONES)(
    'repetición %i: Promise.all de 2 POST /api/citas del personal (admin + vet) -> [201, 409] y una sola cita en la BD',
    async (_repeticion, dias, hh, mm) => {
      const fechaHora = fechaFutura(dias, hh, mm);

      const respuestas = await Promise.all([
        programar(esc.admin, esc.mascota1, fechaHora),
        programar(esc.vet, esc.mascota2, fechaHora),
      ]);

      const estados = respuestas.map((r) => r.status).sort((a, b) => a - b);
      if (estados[0] !== 201 || estados[1] !== 409) {
        // Mensaje con los cuerpos: un 500 (p. ej. deadlock) o un doble 201 se entienden de un vistazo.
        throw new Error(
          `Se esperaba [201, 409] y llegó [${estados.join(', ')}]. ` +
            `Respuestas: ${JSON.stringify(respuestas.map((r) => ({ status: r.status, body: r.body }))).slice(0, 1200)}`
        );
      }

      const ganadora = respuestas.find((r) => r.status === 201);
      const perdedora = respuestas.find((r) => r.status === 409);
      const cita = esperarExito(ganadora, 201);
      esperarError(perdedora, 409, 'HORARIO_NO_DISPONIBLE');

      // Una sola cita del veterinario en ese horario, y es la que devolvió el 201.
      const enBd = await prisma.cita.findMany({ where: { veterinarioId: esc.vet.id } });
      expect(enBd).toHaveLength(1);
      expect(enBd[0].id).toBe(cita.id);
      expect(enBd[0].fechaHora.toISOString()).toBe(fechaHora);
      expect(enBd[0].estado).toBe('CONFIRMADA'); // las citas del personal nacen confirmadas (origen CLINICA)
      expect(enBd[0].origen).toBe('CLINICA');
    }
  );
});
