'use strict';

const prisma = require('../config/prisma');
const { ESTADO_CLINICA } = require('../constants/estados');

/**
 * Resumen de las clínicas ACTIVAS (`Map` id -> { id, nombre, slug }) para los listados públicos que reúnen datos de toda
 * la plataforma (consejos y tienda generales). Clinica es el tenant raíz, no un recurso de tenant: se consulta directo.
 */
async function resumenClinicasActivas() {
  const filas = await prisma.clinica.findMany({
    where: { estado: ESTADO_CLINICA.ACTIVA },
    select: { id: true, nombre: true, slug: true },
  });
  return new Map(filas.map((c) => [c.id, { id: c.id, nombre: c.nombre, slug: c.slug }]));
}

module.exports = { resumenClinicasActivas };
