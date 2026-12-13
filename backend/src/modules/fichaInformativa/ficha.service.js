'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { ESTADO_CLINICA } = require('../../constants/estados');
const { CAMPOS_FICHA, serializarFicha } = require('./ficha.rules');

const clinicaNoEncontrada = () => new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');

/** Ficha de una clínica. `soloActivas` (vista pública): una suspendida o inexistente responde 404. */
async function obtener(clinicaId, { soloActivas }) {
  const clinica = await prisma.clinica.findFirst({
    where: { id: clinicaId, ...(soloActivas ? { estado: ESTADO_CLINICA.ACTIVA } : {}) },
    select: { id: true },
  });
  if (!clinica) throw clinicaNoEncontrada();
  const fila = await prisma.fichaInformativa.findFirst({ where: { clinicaId } });
  return serializarFicha(fila);
}

/** PUT: reemplaza la ficha completa (lo que no se envía queda en null). Solo SUPER_ADMIN (sin tenant). */
async function guardar(clinicaId, datos) {
  const clinica = await prisma.clinica.findFirst({ where: { id: clinicaId }, select: { id: true } });
  if (!clinica) throw clinicaNoEncontrada();

  const valores = {};
  for (const campo of CAMPOS_FICHA) valores[campo] = datos[campo] ?? null;

  const { count } = await prisma.fichaInformativa.updateMany({ where: { clinicaId }, data: valores });
  if (count === 0) {
    try {
      await prisma.fichaInformativa.create({ data: { clinicaId, ...valores } });
    } catch (err) {
      // Dos primeras escrituras simultáneas: la segunda choca con la clave primaria; se aplica como actualización.
      if (err.code !== 'P2002') throw err;
      await prisma.fichaInformativa.updateMany({ where: { clinicaId }, data: valores });
    }
  }
  return serializarFicha(await prisma.fichaInformativa.findFirst({ where: { clinicaId } }));
}

module.exports = { obtener, guardar };
