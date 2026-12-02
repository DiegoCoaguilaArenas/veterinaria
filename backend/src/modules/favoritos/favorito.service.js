'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { ESTADO_CLINICA } = require('../../constants/estados');
const { LIMITE_FAVORITOS } = require('../../constants/tienda');
const { serializeClinicaPublica } = require('../clinicas/clinica.service');

// Reglas del módulo (mejora C4: clínicas favoritas del CLIENTE):
//  - Los favoritos son del cliente autenticado (clienteId SIEMPRE del token): nunca se consulta ni se toca el de otro.
//  - Solo se puede marcar una clínica ACTIVA (inexistente o suspendida: 404). Si luego se suspende, deja de aparecer en
//    el listado (el favorito se conserva por si vuelve a activarse) y el cliente igual puede quitarlo.
//  - Marcar y desmarcar son IDEMPOTENTES: repetirlos no falla ni duplica (hay unicidad cliente + clínica).
//  - El listado devuelve como máximo LIMITE_FAVORITOS clínicas, de la más reciente a la más antigua.

const SELECT_CLINICA = {
  id: true,
  nombre: true,
  slug: true,
  direccion: true,
  telefono: true,
  logoUrl: true,
  logoClave: true,
  plantilla: true,
  colorPrimario: true,
  colorSecundario: true,
};

const clinicaNoEncontrada = () => new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');

/** GET /api/favoritos — las clínicas ACTIVAS favoritas del cliente (forma pública de la clínica), la más reciente primero. */
async function listar(clienteId) {
  const favoritos = await prisma.favoritoClinica.findMany({
    where: { clienteId, clinica: { estado: ESTADO_CLINICA.ACTIVA } },
    include: { clinica: { select: SELECT_CLINICA } },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: LIMITE_FAVORITOS,
  });
  return favoritos.map((f) => serializeClinicaPublica(f.clinica));
}

/** POST /api/favoritos/:clinicaId — marca la clínica como favorita (idempotente) y la devuelve. 404 si no existe o está suspendida. */
async function agregar(clienteId, clinicaId) {
  const clinica = await prisma.clinica.findFirst({ where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA }, select: SELECT_CLINICA });
  if (!clinica) throw clinicaNoEncontrada();

  const existente = await prisma.favoritoClinica.findFirst({ where: { clienteId, clinicaId }, select: { id: true } });
  if (!existente) {
    try {
      await prisma.favoritoClinica.create({ data: { clienteId, clinicaId } });
    } catch (err) {
      // Dos peticiones a la vez: la otra ya lo creó (unicidad cliente + clínica). El resultado es el mismo.
      if (err.code !== 'P2002') throw err;
    }
  }
  return serializeClinicaPublica(clinica);
}

/** DELETE /api/favoritos/:clinicaId — quita el favorito (idempotente: si no estaba, no pasa nada). */
async function quitar(clienteId, clinicaId) {
  await prisma.favoritoClinica.deleteMany({ where: { clienteId, clinicaId } });
}

module.exports = { listar, agregar, quitar };
