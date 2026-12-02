'use strict';

// Restricciones y comportamiento REAL de PostgreSQL de las recomendaciones por especie (Fase C de
// docs/PLAN_HORARIOS_RECOMENDACIONES.md).
//
//   (a) CHECK de la migración `recomendaciones`: título y contenido no pueden ser solo espacios
//   (b) enum `categoria_recomendacion`: un valor desconocido se rechaza y el orden del enum manda al ordenar
//   (c) FK Restrict: no se borra un autor ni una clínica con recomendaciones
//   (d) la API crea, lista (paginada), modifica y borra con tipos reales; el veterinario solo toca las suyas
//   (e) la vista pública solo trae las activas de una clínica activa y no filtra el autor
//
// OJO sobre los CHECK: `prisma db push` (lo que usa el globalSetup) NO crea los CHECK; viven solo en el SQL de las
// migraciones. Este archivo aplica a la base de pruebas los `ADD CONSTRAINT ... CHECK` que encuentra en prisma/migrations.
// Sin DATABASE_URL_TEST la suite se omite (describe.skip). Sin jest.mock: app y Prisma reales.

const fs = require('fs');
const path = require('path');
const { api, esperarExito, esperarError } = require('../helpers/http');
const { bearer } = require('../helpers/auth');
const { limpiarBd } = require('./limpiarBd');
const { crearEscenarioBd, crearUsuario } = require('./datos');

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

// Esta comprobación no necesita base de datos: el SQL de la migración trae el CHECK.
describe('migración recomendaciones (SQL)', () => {
  it('incluye el CHECK que Prisma no expresa, en una sola línea', () => {
    const nombres = sentenciasCheck().map((s) => /ADD CONSTRAINT "([^"]+)"/.exec(s)[1]);
    expect(nombres).toContain('recomendaciones_texto_no_vacio');
  });
});

describeDb('Restricciones reales de PostgreSQL: recomendaciones por especie', () => {
  let prisma;
  let esc;
  let vet2;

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
    vet2 = await crearUsuario(prisma, 'VETERINARIO', { clinicaId: esc.clinica.id });
  });

  afterAll(async () => {
    if (prisma) await prisma.$disconnect();
  });

  const datos = (over = {}) => ({
    clinicaId: esc.clinica.id,
    autorId: esc.vet.id,
    especie: 'PERRO',
    categoria: 'CUIDADO',
    titulo: 'Paseos diarios',
    contenido: 'Un perro adulto necesita al menos dos paseos al día.',
    ...over,
  });
  const crear = (over) => prisma.recomendacion.create({ data: datos(over) });
  const comoVet = (usuario) => ({ Authorization: bearer(usuario) });

  describe('(a) CHECK', () => {
    it('un título o un contenido de solo espacios se rechaza (recomendaciones_texto_no_vacio)', async () => {
      await expect(crear({ titulo: '   ' })).rejects.toThrow(/recomendaciones_texto_no_vacio/);
      await expect(crear({ contenido: '     ' })).rejects.toThrow(/recomendaciones_texto_no_vacio/);
      await expect(crear()).resolves.toMatchObject({ activa: true });
    });
  });

  describe('(b) enum', () => {
    it('una categoría desconocida se rechaza', async () => {
      await expect(crear({ categoria: 'JUEGO' })).rejects.toThrow();
    });

    it('ordenar por categoría sigue el orden del enum: LIMPIEZA, CUIDADO, ALIMENTACION, COMPORTAMIENTO', async () => {
      for (const categoria of ['COMPORTAMIENTO', 'ALIMENTACION', 'CUIDADO', 'LIMPIEZA']) await crear({ categoria, titulo: `T ${categoria}` });
      const filas = await prisma.recomendacion.findMany({ orderBy: { categoria: 'asc' } });
      expect(filas.map((f) => f.categoria)).toEqual(['LIMPIEZA', 'CUIDADO', 'ALIMENTACION', 'COMPORTAMIENTO']);
    });
  });

  describe('(c) FK Restrict', () => {
    it('un autor o una clínica con recomendaciones no se borran (P2003)', async () => {
      await crear();
      await expect(prisma.usuario.delete({ where: { id: esc.vet.id } })).rejects.toMatchObject({ code: 'P2003' });
      await expect(prisma.clinica.delete({ where: { id: esc.clinica.id } })).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  describe('(d) API con tipos reales', () => {
    it('crea, lista con meta, modifica y borra; el compañero no puede tocar la de otro pero el administrador sí', async () => {
      const cuerpo = { especie: 'GATO', categoria: 'LIMPIEZA', titulo: 'Limpieza del arenero', contenido: 'Retira los residuos del arenero a diario.' };
      const creada = esperarExito(await api().post('/api/recomendaciones').set(comoVet(esc.vet)).send(cuerpo), 201);
      expect(creada).toMatchObject({ esMia: true, puedeModificar: true });

      const lista = await api().get('/api/recomendaciones?limite=1').set(comoVet(vet2));
      expect(esperarExito(lista)).toHaveLength(1);
      expect(lista.body.meta).toMatchObject({ total: 1, paginas: 1 });
      expect(lista.body.data[0]).toMatchObject({ esMia: false, puedeModificar: false });

      esperarError(await api().patch(`/api/recomendaciones/${creada.id}`).set(comoVet(vet2)).send({ activa: false }), 403, 'RECOMENDACION_AJENA');
      esperarExito(await api().patch(`/api/recomendaciones/${creada.id}`).set(comoVet(esc.admin)).send({ activa: false }));
      expect((await prisma.recomendacion.findUnique({ where: { id: creada.id } })).activa).toBe(false);

      esperarExito(await api().delete(`/api/recomendaciones/${creada.id}`).set(comoVet(esc.vet)), 204);
      expect(await prisma.recomendacion.count()).toBe(0);
    });
  });

  describe('(e) vista pública', () => {
    it('solo trae las activas de una clínica activa y no filtra el autor', async () => {
      await crear({ titulo: 'Visible' });
      await crear({ titulo: 'Oculta', activa: false });

      const res = await api().get(`/api/public/clinicas/${esc.clinica.id}/recomendaciones`);
      const data = esperarExito(res);
      expect(data.map((r) => r.titulo)).toEqual(['Visible']);
      expect(res.text).not.toContain(esc.vet.id);

      await prisma.clinica.update({ where: { id: esc.clinica.id }, data: { estado: 'SUSPENDIDA' } });
      esperarError(await api().get(`/api/public/clinicas/${esc.clinica.id}/recomendaciones`), 404, 'CLINICA_NO_ENCONTRADA');
    });
  });
});
