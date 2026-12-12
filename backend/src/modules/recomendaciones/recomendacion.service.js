'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { paginar, metaPaginacion } = require('../../utils/paginacion');
const { resumenClinicasActivas } = require('../../utils/clinicasActivas');
const { ESTADO_CLINICA } = require('../../constants/estados');
const rules = require('./recomendacion.rules');

// Reglas del módulo:
//  - Toda función con datos de tenant recibe `tenantId` como PRIMER parámetro y llama a assertTenant.
//  - Las recomendaciones se buscan SIEMPRE con findFirst({ where: { id, clinicaId: tenantId } }): una de otra clínica
//    responde 404 (no se revela que existe). Las escrituras usan updateMany/deleteMany con clinicaId en el where.
//  - Todo el personal VE las de su clínica; solo el autor (VETERINARIO) y el ADMIN_CLINICA las modifican o borran.
//  - El autor (autorId) sale del token, nunca del cuerpo, y nunca se muestra en la vista pública.

const INCLUIR_AUTOR = { autor: { select: { id: true, nombre: true } } };
const ORDEN = [{ especie: 'asc' }, { categoria: 'asc' }, { titulo: 'asc' }, { id: 'asc' }];

const noEncontrada = () => new AppError(404, 'RECOMENDACION_NO_ENCONTRADA', 'La recomendación no existe en tu clínica');
const ajena = () =>
  new AppError(403, 'RECOMENDACION_AJENA', 'Solo su autor o el administrador de la clínica pueden modificar esta recomendación');
const clinicaNoEncontrada = () => new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');

/** Busca una recomendación de la clínica y exige que el usuario pueda modificarla (404 y luego 403). */
async function obtenerModificable(tenantId, usuario, id) {
  const actual = await prisma.recomendacion.findFirst({ where: { id, clinicaId: tenantId }, include: INCLUIR_AUTOR });
  if (!actual) throw noEncontrada();
  if (!rules.puedeModificar(usuario, actual)) throw ajena();
  return actual;
}

// ---------------------------------------------------------------------------
// Personal (ADMIN_CLINICA y VETERINARIO)
// ---------------------------------------------------------------------------

/** GET /recomendaciones — { recomendaciones, meta }: las de la clínica (activas o no), por especie y categoría. */
async function listar(tenantId, usuario, { especie, categoria, activa, mias, pagina, limite }) {
  assertTenant(tenantId);
  const where = {
    clinicaId: tenantId,
    ...(especie ? { especie } : {}),
    ...(categoria ? { categoria } : {}),
    ...(activa !== undefined ? { activa } : {}),
    ...(mias ? { autorId: usuario.id } : {}),
  };
  const [total, filas] = await Promise.all([
    prisma.recomendacion.count({ where }),
    prisma.recomendacion.findMany({ where, include: INCLUIR_AUTOR, orderBy: ORDEN, ...paginar({ pagina, limite }) }),
  ]);
  return {
    recomendaciones: filas.map((r) => rules.serializarRecomendacion(r, usuario)),
    meta: metaPaginacion(total, { pagina, limite }),
  };
}

async function crear(tenantId, usuario, datos) {
  assertTenant(tenantId);
  const creada = await prisma.recomendacion.create({
    data: {
      clinicaId: tenantId,
      autorId: usuario.id,
      especie: datos.especie,
      categoria: datos.categoria,
      titulo: datos.titulo,
      contenido: datos.contenido,
      activa: datos.activa,
    },
    include: INCLUIR_AUTOR,
  });
  return rules.serializarRecomendacion(creada, usuario);
}

/** PATCH /recomendaciones/:id — cambia solo los campos enviados. 404 si no es de la clínica; 403 si no es suya. */
async function actualizar(tenantId, usuario, id, datos) {
  assertTenant(tenantId);
  await obtenerModificable(tenantId, usuario, id);

  const cambios = {};
  for (const campo of ['especie', 'categoria', 'titulo', 'contenido', 'activa']) {
    if (datos[campo] !== undefined) cambios[campo] = datos[campo];
  }
  const { count } = await prisma.recomendacion.updateMany({ where: { id, clinicaId: tenantId }, data: cambios });
  if (count === 0) throw noEncontrada();
  const actualizada = await prisma.recomendacion.findFirst({ where: { id, clinicaId: tenantId }, include: INCLUIR_AUTOR });
  return rules.serializarRecomendacion(actualizada, usuario);
}

/** DELETE /recomendaciones/:id — borrado real (nada la referencia). Mismos permisos que PATCH. */
async function eliminar(tenantId, usuario, id) {
  assertTenant(tenantId);
  await obtenerModificable(tenantId, usuario, id);
  const { count } = await prisma.recomendacion.deleteMany({ where: { id, clinicaId: tenantId } });
  if (count === 0) throw noEncontrada();
}

// ---------------------------------------------------------------------------
// Público (sin token): solo clínicas ACTIVAS y recomendaciones activas, sin autor
// ---------------------------------------------------------------------------

/** GET /public/clinicas/:clinicaId/recomendaciones — { recomendaciones, meta }, paginado. */
async function listarPublicas(clinicaId, { especie, categoria, pagina, limite }) {
  assertTenant(clinicaId);
  // Clinica es el tenant raíz (no un recurso de tenant): se busca por su propio id.
  const clinica = await prisma.clinica.findFirst({
    where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA },
    select: { id: true },
  });
  if (!clinica) throw clinicaNoEncontrada();

  const where = {
    clinicaId,
    activa: true,
    ...(especie ? { especie } : {}),
    ...(categoria ? { categoria } : {}),
  };
  const [total, filas] = await Promise.all([
    prisma.recomendacion.count({ where }),
    prisma.recomendacion.findMany({ where, orderBy: ORDEN, ...paginar({ pagina, limite }) }),
  ]);
  return {
    recomendaciones: filas.map(rules.serializarRecomendacionPublica),
    meta: metaPaginacion(total, { pagina, limite }),
  };
}


// Más recientes primero: la página general de consejos muestra lo último que publicaron las clínicas.
const ORDEN_RECIENTES = [{ updatedAt: 'desc' }, { id: 'asc' }];

/**
 * GET /public/recomendaciones — consejos activos de TODAS las clínicas activas (los más recientes primero), con la
 * clínica que los publicó. Nunca incluye al autor.
 */
async function listarGenerales({ especie, categoria, pagina, limite }) {
  const clinicas = await resumenClinicasActivas();
  const where = {
    clinicaId: { in: [...clinicas.keys()] },
    activa: true,
    ...(especie ? { especie } : {}),
    ...(categoria ? { categoria } : {}),
  };
  const [total, filas] = await Promise.all([
    prisma.recomendacion.count({ where }),
    prisma.recomendacion.findMany({ where, orderBy: ORDEN_RECIENTES, ...paginar({ pagina, limite }) }),
  ]);
  return {
    recomendaciones: filas.map((f) => ({ ...rules.serializarRecomendacionPublica(f), clinica: clinicas.get(f.clinicaId) })),
    meta: metaPaginacion(total, { pagina, limite }),
  };
}

module.exports = { listar, crear, actualizar, eliminar, listarPublicas, listarGenerales };
