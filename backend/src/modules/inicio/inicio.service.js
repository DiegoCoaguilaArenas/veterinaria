'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { ESTADO_CLINICA } = require('../../constants/estados');
const { BANNERS_PUBLICOS_MAX, DESTACADAS_PUBLICAS_DEFECTO } = require('../../constants/inicio');
const { SELECT_PUBLICA, serializeClinicaPublica } = require('../clinicas/clinica.service');
const { serializarBanner } = require('./inicio.rules');

// Contenido de la portada: no pertenece a ninguna clínica (lo gestionan SUPER_ADMIN y EDITOR_CONTENIDO), así que no hay tenant.

const ORDEN_BANNERS = [{ orden: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }];
const bannerNoEncontrado = () => new AppError(404, 'BANNER_NO_ENCONTRADO', 'El banner no existe');

// ---------------------------------------------------------------------------
// Banners
// ---------------------------------------------------------------------------

/** GET /public/banners — los activos, por orden (máx. BANNERS_PUBLICOS_MAX). */
async function listarPublicos() {
  const filas = await prisma.banner.findMany({ where: { activo: true }, orderBy: ORDEN_BANNERS, take: BANNERS_PUBLICOS_MAX });
  return filas.map(serializarBanner);
}

/** GET /banners — todos (activos e inactivos), por orden. */
async function listar() {
  const filas = await prisma.banner.findMany({ orderBy: ORDEN_BANNERS });
  return filas.map(serializarBanner);
}

/** POST /banners — sin `orden`, va al final. */
async function crear(datos) {
  let { orden } = datos;
  if (orden === undefined) {
    const ultimo = await prisma.banner.findFirst({ orderBy: [{ orden: 'desc' }], select: { orden: true } });
    orden = ultimo ? ultimo.orden + 1 : 0;
  }
  const creado = await prisma.banner.create({
    data: {
      titulo: datos.titulo,
      texto: datos.texto ?? null,
      etiquetaBoton: datos.etiquetaBoton ?? null,
      enlace: datos.enlace ?? null,
      estilo: datos.estilo,
      orden,
      activo: datos.activo,
    },
  });
  return serializarBanner(creado);
}

/** PATCH /banners/:id — solo los campos enviados (`null` vacía los opcionales; Zod no añade las claves ausentes). */
async function actualizar(id, datos) {
  const { count } = await prisma.banner.updateMany({ where: { id }, data: datos });
  if (count === 0) throw bannerNoEncontrado();
  return serializarBanner(await prisma.banner.findFirst({ where: { id } }));
}

async function eliminar(id) {
  const { count } = await prisma.banner.deleteMany({ where: { id } });
  if (count === 0) throw bannerNoEncontrado();
}

// ---------------------------------------------------------------------------
// Clínicas destacadas
// ---------------------------------------------------------------------------

/**
 * GET /public/clinicas/destacadas — las fijadas a mano que sigan ACTIVAS, en su orden; si no hay ninguna, la selección
 * automática (las primeras clínicas activas por nombre).
 */
async function listarDestacadasPublicas({ limite = DESTACADAS_PUBLICAS_DEFECTO }) {
  const filas = await prisma.clinicaDestacada.findMany({ orderBy: [{ orden: 'asc' }, { id: 'asc' }] });
  if (filas.length > 0) {
    const activas = await prisma.clinica.findMany({
      where: { id: { in: filas.map((f) => f.clinicaId) }, estado: ESTADO_CLINICA.ACTIVA },
      select: SELECT_PUBLICA,
    });
    const porId = new Map(activas.map((c) => [c.id, c]));
    const ordenadas = filas.map((f) => porId.get(f.clinicaId)).filter(Boolean);
    if (ordenadas.length > 0) return ordenadas.slice(0, limite).map(serializeClinicaPublica);
  }
  const automaticas = await prisma.clinica.findMany({
    where: { estado: ESTADO_CLINICA.ACTIVA },
    select: SELECT_PUBLICA,
    orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
    take: limite,
  });
  return automaticas.map(serializeClinicaPublica);
}

/** GET /destacados/clinicas — la lista manual (con el estado de cada clínica, por si alguna se suspendió). */
async function listarDestacadas() {
  const filas = await prisma.clinicaDestacada.findMany({ orderBy: [{ orden: 'asc' }, { id: 'asc' }] });
  if (filas.length === 0) return [];
  const clinicas = await prisma.clinica.findMany({
    where: { id: { in: filas.map((f) => f.clinicaId) } },
    select: { id: true, nombre: true, slug: true, estado: true },
  });
  const porId = new Map(clinicas.map((c) => [c.id, c]));
  return filas.map((f) => {
    const c = porId.get(f.clinicaId);
    return { orden: f.orden, clinica: { id: c.id, nombre: c.nombre, slug: c.slug }, estado: c.estado };
  });
}

/** PUT /destacados/clinicas — reemplaza la lista completa (el orden del arreglo es el orden en el inicio). */
async function guardarDestacadas({ clinicaIds }) {
  if (clinicaIds.length > 0) {
    const activas = await prisma.clinica.findMany({
      where: { id: { in: clinicaIds }, estado: ESTADO_CLINICA.ACTIVA },
      select: { id: true },
    });
    if (activas.length !== clinicaIds.length) {
      throw new AppError(422, 'CLINICA_NO_DISPONIBLE', 'Alguna de las clínicas no existe o no está activa');
    }
  }
  await prisma.$transaction(async (tx) => {
    await tx.clinicaDestacada.deleteMany({});
    for (const [orden, clinicaId] of clinicaIds.entries()) {
      await tx.clinicaDestacada.create({ data: { clinicaId, orden } });
    }
  });
  return listarDestacadas();
}

module.exports = {
  listarPublicos,
  listar,
  crear,
  actualizar,
  eliminar,
  listarDestacadasPublicas,
  listarDestacadas,
  guardarDestacadas,
};
