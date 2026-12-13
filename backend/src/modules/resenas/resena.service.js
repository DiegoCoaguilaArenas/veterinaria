'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { paginar, metaPaginacion } = require('../../utils/paginacion');
const { ESTADO_CLINICA, ESTADO_CITA } = require('../../constants/estados');
const { POPULARES_DEFECTO } = require('../../constants/resenas');
const { SELECT_PUBLICA, serializeClinicaPublica } = require('../clinicas/clinica.service');
const rules = require('./resena.rules');

// Reglas del módulo:
//  - Reseñar es cosa del CLIENTE sobre SU cita COMPLETADA (una reseña por cita). La clínica sale de la cita, nunca del cuerpo.
//  - Una reseña de otro cliente responde 404 (no se revela que existe). Las escrituras llevan clienteId en el where.
//  - La popularidad se calcula al consultar (promedio y cantidad de reseñas); no hay contadores que mantener.

const noEncontrada = () => new AppError(404, 'RESENA_NO_ENCONTRADA', 'La reseña no existe');
const citaNoEncontrada = () => new AppError(404, 'CITA_NO_ENCONTRADA', 'La cita no existe');
const clinicaNoEncontrada = () => new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');
const duplicada = () => new AppError(409, 'RESENA_DUPLICADA', 'Ya calificaste esta cita');

const ORDEN = [{ createdAt: 'desc' }, { id: 'desc' }];
const INCLUIR_CLINICA = { clinica: { select: { id: true, nombre: true, slug: true } } };

// ---------------------------------------------------------------------------
// Cliente
// ---------------------------------------------------------------------------

/** POST /resenas — califica una cita COMPLETADA propia. */
async function crear(usuario, { citaId, calificacion, comentario }) {
  const cita = await prisma.cita.findFirst({ where: { id: citaId, mascota: { usuarioId: usuario.id } }, select: { id: true, clinicaId: true, estado: true } });
  if (!cita) throw citaNoEncontrada();
  if (cita.estado !== ESTADO_CITA.COMPLETADA) {
    throw new AppError(422, 'CITA_NO_COMPLETADA', 'Solo puedes calificar una cita que ya se completó');
  }
  if (await prisma.resena.findFirst({ where: { citaId }, select: { id: true } })) throw duplicada();

  let creada;
  try {
    creada = await prisma.resena.create({
      data: { clinicaId: cita.clinicaId, clienteId: usuario.id, citaId, calificacion, comentario: comentario ?? null },
      include: INCLUIR_CLINICA,
    });
  } catch (err) {
    if (err.code === 'P2002') throw duplicada(); // dos envíos simultáneos: la clave única de la cita lo impide
    throw err;
  }
  return rules.serializarResenaPropia(creada);
}

/** GET /resenas/mias — las del cliente, las más recientes primero. */
async function listarMias(usuario) {
  const filas = await prisma.resena.findMany({ where: { clienteId: usuario.id }, include: INCLUIR_CLINICA, orderBy: ORDEN });
  return filas.map(rules.serializarResenaPropia);
}

/** PATCH /resenas/:id — cambia calificación y/o comentario de una reseña propia (`null` quita el comentario). */
async function actualizar(usuario, id, datos) {
  const { count } = await prisma.resena.updateMany({ where: { id, clienteId: usuario.id }, data: datos });
  if (count === 0) throw noEncontrada();
  return rules.serializarResenaPropia(await prisma.resena.findFirst({ where: { id }, include: INCLUIR_CLINICA }));
}

async function eliminar(usuario, id) {
  const { count } = await prisma.resena.deleteMany({ where: { id, clienteId: usuario.id } });
  if (count === 0) throw noEncontrada();
}

// ---------------------------------------------------------------------------
// Público
// ---------------------------------------------------------------------------

/** GET /public/clinicas/:clinicaId/resenas — { resumen, resenas, meta } de una clínica ACTIVA. */
async function listarPublicas(clinicaId, { pagina, limite }) {
  const clinica = await prisma.clinica.findFirst({ where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA }, select: { id: true } });
  if (!clinica) throw clinicaNoEncontrada();
  const where = { clinicaId };
  const [todas, filas] = await Promise.all([
    prisma.resena.findMany({ where, select: { calificacion: true } }),
    prisma.resena.findMany({ where, include: { cliente: { select: { nombre: true } } }, orderBy: ORDEN, ...paginar({ pagina, limite }) }),
  ]);
  return {
    data: { resumen: rules.resumir(todas.map((r) => r.calificacion)), resenas: filas.map(rules.serializarResenaPublica) },
    meta: metaPaginacion(todas.length, { pagina, limite }),
  };
}

/** GET /public/clinicas/populares — clínicas ACTIVAS con reseñas, de mejor a peor promedio (y más reseñas primero). */
async function listarPopulares({ limite = POPULARES_DEFECTO }) {
  const filas = await prisma.resena.findMany({ select: { clinicaId: true, calificacion: true } });
  const porClinica = new Map();
  for (const { clinicaId, calificacion } of filas) {
    if (!porClinica.has(clinicaId)) porClinica.set(clinicaId, []);
    porClinica.get(clinicaId).push(calificacion);
  }
  if (porClinica.size === 0) return [];
  const clinicas = await prisma.clinica.findMany({
    where: { id: { in: [...porClinica.keys()] }, estado: ESTADO_CLINICA.ACTIVA },
    select: SELECT_PUBLICA,
  });
  return clinicas
    .map((clinica) => ({ clinica, ...rules.resumir(porClinica.get(clinica.id)) }))
    .sort((a, b) => b.promedio - a.promedio || b.total - a.total || a.clinica.nombre.localeCompare(b.clinica.nombre, 'es'))
    .slice(0, limite)
    .map(({ clinica, promedio, total }) => ({ clinica: serializeClinicaPublica(clinica), promedio, total }));
}

module.exports = { crear, listarMias, actualizar, eliminar, listarPublicas, listarPopulares };
