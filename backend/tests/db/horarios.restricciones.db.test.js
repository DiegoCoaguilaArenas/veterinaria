'use strict';

// Restricciones y comportamiento REAL de PostgreSQL de la disponibilidad del veterinario (Fase B de
// docs/PLAN_HORARIOS_RECOMENDACIONES.md).
//
//   (a) CHECK de la migración `horarios_veterinario`: bloque de semana XOR de fecha, día 0–6, «libre» sin horas,
//       bloque con 0 <= inicio < fin <= 1440
//   (b) FK Restrict: no se borra un veterinario ni una clínica con horario
//   (c) la API guarda y lee el horario con tipos reales (columna DATE) y reemplaza todo en una transacción
//   (d) dos guardados simultáneos del mismo veterinario no se mezclan (candado `horario:<id>`)
//   (e) un cliente fuera de horario recibe 422 FUERA_DE_HORARIO y el personal puede programar igualmente
//
// OJO sobre los CHECK: `prisma db push` (lo que usa el globalSetup) NO crea los CHECK; viven solo en el SQL de las
// migraciones. Este archivo aplica a la base de pruebas los `ADD CONSTRAINT ... CHECK` que encuentra en prisma/migrations.
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: app y Prisma reales.

const fs = require('fs');
const path = require('path');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { limpiarBd } = require('./limpiarBd');
const { crearEscenarioBd, fechaFutura } = require('./datos');

const describeDb = process.env.DATABASE_URL_TEST ? describe : describe.skip;

const MIGRACIONES = path.resolve(__dirname, '../../prisma/migrations');

/** Sentencias `ALTER TABLE ... ADD CONSTRAINT ... CHECK (...)` de todas las migraciones (una por línea). */
function sentenciasCheck() {
  const sentencias = [];
  for (const carpeta of fs.readdirSync(MIGRACIONES).sort()) {
    const archivo = path.join(MIGRACIONES, carpeta, 'migration.sql');
    if (!fs.existsSync(archivo)) continue;
    for (const linea of fs.readFileSync(archivo, 'utf8').split(/\r?\n/)) {
      if (/^ALTER TABLE .+ ADD CONSTRAINT .+ CHECK \(.+\);\s*$/.test(linea)) sentencias.push(linea.trim().replace(/;$/, ''));
    }
  }
  return sentencias;
}

// Esta comprobación no necesita base de datos: el SQL de la migración trae los 3 CHECK.
describe('migración horarios_veterinario (SQL)', () => {
  it('incluye los 3 CHECK que Prisma no expresa, uno por línea', () => {
    const nombres = sentenciasCheck().map((s) => /ADD CONSTRAINT "([^"]+)"/.exec(s)[1]);
    expect(nombres).toEqual(
      expect.arrayContaining(['horarios_veterinario_dia_o_fecha', 'horarios_veterinario_dia_valido', 'horarios_veterinario_libre_o_bloque'])
    );
  });
});

describeDb('Restricciones reales de PostgreSQL: horario del veterinario', () => {
  let prisma;
  let esc;

  beforeAll(async () => {
    prisma = require('../../src/config/prisma');
    await prisma.$connect();
    for (const sql of sentenciasCheck()) {
      try {
        await prisma.$executeRawUnsafe(sql);
      } catch (err) {
        if (!/already exists|ya existe/i.test(String(err.message))) throw err;
      }
    }
  });

  beforeEach(async () => {
    await limpiarBd(prisma);
    esc = await crearEscenarioBd(prisma);
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  const bloque = (over) => ({ clinicaId: esc.clinica.id, veterinarioId: esc.vet.id, ...over });
  const crear = (over) => prisma.horarioVeterinario.create({ data: bloque(over) });
  const guardar = (usuario, id, body) => api().put(`/api/disponibilidad/veterinarios/${id}`).set('Authorization', bearer(usuario)).send(body);

  describe('(a) CHECK', () => {
    it('un bloque de la semana tipo válido y uno de fecha válido se aceptan', async () => {
      await expect(crear({ diaSemana: 1, inicioMin: 540, finMin: 780 })).resolves.toMatchObject({ diaSemana: 1, fecha: null });
      await expect(crear({ fecha: new Date('2030-02-05T00:00:00Z'), inicioMin: 0, finMin: 1440 })).resolves.toMatchObject({ diaSemana: null });
      await expect(crear({ fecha: new Date('2030-02-06T00:00:00Z'), libre: true })).resolves.toMatchObject({ libre: true, inicioMin: null });
    });

    it('un bloque con día de la semana Y fecha, o con ninguno, se rechaza (horarios_veterinario_dia_o_fecha)', async () => {
      await expect(crear({ diaSemana: 1, fecha: new Date('2030-02-05T00:00:00Z'), inicioMin: 540, finMin: 600 })).rejects.toThrow(/horarios_veterinario_dia_o_fecha/);
      await expect(crear({ inicioMin: 540, finMin: 600 })).rejects.toThrow(/horarios_veterinario_dia_o_fecha/);
    });

    it.each([[-1], [7]])('el día de la semana %s se rechaza (horarios_veterinario_dia_valido)', async (diaSemana) => {
      await expect(crear({ diaSemana, inicioMin: 540, finMin: 600 })).rejects.toThrow(/horarios_veterinario_dia_valido/);
    });

    it('«libre» solo en una fecha y sin horas; un bloque normal exige inicio y fin (horarios_veterinario_libre_o_bloque)', async () => {
      await expect(crear({ diaSemana: 1, libre: true })).rejects.toThrow(/horarios_veterinario_libre_o_bloque/); // libre sin fecha
      await expect(crear({ fecha: new Date('2030-02-05T00:00:00Z'), libre: true, inicioMin: 540, finMin: 600 })).rejects.toThrow(/horarios_veterinario_libre_o_bloque/);
      await expect(crear({ diaSemana: 1 })).rejects.toThrow(/horarios_veterinario_libre_o_bloque/); // sin horas
      await expect(crear({ diaSemana: 1, inicioMin: 540 })).rejects.toThrow(/horarios_veterinario_libre_o_bloque/);
    });

    it.each([
      ['fin igual al inicio', 600, 600],
      ['fin antes del inicio', 700, 600],
      ['inicio negativo', -5, 60],
      ['fin pasada la medianoche', 0, 1441],
    ])('%s se rechaza', async (_nombre, inicioMin, finMin) => {
      await expect(crear({ diaSemana: 1, inicioMin, finMin })).rejects.toThrow(/horarios_veterinario_libre_o_bloque/);
    });
  });

  describe('(b) FK Restrict', () => {
    it('un veterinario o una clínica con horario no se borran (P2003)', async () => {
      await crear({ diaSemana: 1, inicioMin: 540, finMin: 600 });
      await expect(prisma.usuario.delete({ where: { id: esc.vet.id } })).rejects.toMatchObject({ code: 'P2003' });
      await expect(prisma.clinica.delete({ where: { id: esc.clinica.id } })).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  describe('(c) API con tipos reales', () => {
    it('guarda semana y excepciones (columna DATE) y los devuelve igual; guardar de nuevo reemplaza todo', async () => {
      const body = {
        semana: [{ diaSemana: 1, inicio: '09:00', fin: '13:00' }, { diaSemana: 1, inicio: '15:00', fin: '19:00' }],
        excepciones: [{ fecha: '2099-02-05', libre: true }, { fecha: '2099-02-06', bloques: [{ inicio: '10:00', fin: '12:00' }] }],
      };
      const data = esperarExito(await guardar(esc.admin, esc.vet.id, body));
      expect(data.semana).toEqual(body.semana);
      expect(data.excepciones).toEqual([
        { fecha: '2099-02-05', libre: true, bloques: [] },
        { fecha: '2099-02-06', libre: false, bloques: [{ inicio: '10:00', fin: '12:00' }] },
      ]);
      expect(await prisma.horarioVeterinario.count()).toBe(4);

      esperarExito(await guardar(esc.vet, esc.vet.id, { semana: [{ diaSemana: 3, inicio: '08:00', fin: '09:00' }], excepciones: [] }));
      expect(await prisma.horarioVeterinario.count()).toBe(1);
    });
  });

  describe('(d) guardados simultáneos', () => {
    it('cinco guardados a la vez del mismo veterinario dejan EXACTAMENTE el horario de uno solo (sin mezclar filas)', async () => {
      const cuerpos = [1, 2, 3, 4, 5].map((n) => ({
        semana: [{ diaSemana: n, inicio: '09:00', fin: '10:00' }, { diaSemana: n, inicio: '11:00', fin: '12:00' }],
        excepciones: [],
      }));
      const respuestas = await Promise.all(cuerpos.map((b) => guardar(esc.admin, esc.vet.id, b)));
      for (const r of respuestas) esperarExito(r);

      const filas = await prisma.horarioVeterinario.findMany({ where: { veterinarioId: esc.vet.id } });
      expect(filas).toHaveLength(2);
      expect(new Set(filas.map((f) => f.diaSemana)).size).toBe(1); // las dos filas son del mismo guardado
    });
  });

  describe('(e) reservas frente al horario', () => {
    it('el cliente fuera de horario recibe 422 FUERA_DE_HORARIO; el personal programa igualmente', async () => {
      // Horario: solo el día de la semana de la fecha elegida, de 09:00 a 10:00 (hora de Lima).
      const inicio = fechaFutura(3, 22, 0); // 17:00 en Lima
      const diaLima = new Date(Date.parse(inicio) - 5 * 3600 * 1000).getUTCDay();
      await crear({ diaSemana: diaLima, inicioMin: 540, finMin: 600 });

      const cuerpo = { clinicaId: esc.clinica.id, veterinarioId: esc.vet.id, mascotaId: esc.mascota1.id, servicioId: esc.servicio.id, fechaHora: inicio };
      esperarError(await api().post('/api/citas').set('Authorization', bearer(esc.cliente1)).send(cuerpo), 422, 'FUERA_DE_HORARIO');
      expect(await prisma.cita.count()).toBe(0);

      const staff = esperarExito(await api().post('/api/citas').set('Authorization', bearer(esc.admin)).send(cuerpo), 201);
      expect(staff.estado).toBe('CONFIRMADA');
    });
  });
});
