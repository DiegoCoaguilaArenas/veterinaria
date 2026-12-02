'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { ROLES } = require('../../constants/roles');
const { enmascararEmail } = require('../citas/cita.rules');
const rules = require('./paciente.rules');

// Reglas del módulo:
//  - Los pacientes son CLIENTES (globales, sin clínica). El personal solo ve de ellos lo mínimo:
//    nombre, sus mascotas (id, nombre, especie) y, en el listado, el email ENMASCARADO. Nunca el
//    teléfono ni el correo completo.
//  - Listado: clientes con al menos una cita en la clínica del personal (toda la clínica, no solo
//    los del veterinario). Búsqueda por correo exacto: cualquier cliente activo, aunque aún no tenga
//    citas en la clínica (decisión del usuario, para poder programarle la primera cita).
//  - El fake de pruebas no soporta distinct/skip/take/contains: se agrupa y recorta en memoria.

const MASCOTAS_SELECT = { id: true, usuarioId: true, nombre: true, especie: true };

const resumenMascota = ({ id, nombre, especie }) => ({ id, nombre, especie });

/** GET /api/pacientes?q= — clientes con citas en la clínica, por nombre, máximo LIMITE_PACIENTES. */
async function listar(tenantId, { q }) {
  assertTenant(tenantId);

  // Dueños de las mascotas que han tenido alguna cita en esta clínica.
  const citas = await prisma.cita.findMany({
    where: { clinicaId: tenantId },
    select: { mascota: { select: { usuarioId: true } } },
  });
  const duenos = [...new Set(citas.map((c) => c.mascota.usuarioId))];
  if (duenos.length === 0) return [];

  const clientes = await prisma.usuario.findMany({
    where: { id: { in: duenos }, rol: ROLES.CLIENTE },
    select: { id: true, nombre: true, email: true },
    orderBy: { nombre: 'asc' },
  });
  const visibles = clientes.filter((c) => rules.coincideNombre(c.nombre, q)).slice(0, rules.LIMITE_PACIENTES);
  if (visibles.length === 0) return [];

  const mascotas = await prisma.mascota.findMany({
    where: { usuarioId: { in: visibles.map((c) => c.id) } },
    select: MASCOTAS_SELECT,
    orderBy: { nombre: 'asc' },
  });

  return visibles.map((cliente) => ({
    id: cliente.id,
    nombre: cliente.nombre,
    emailEnmascarado: enmascararEmail(cliente.email),
    mascotas: mascotas.filter((m) => m.usuarioId === cliente.id).map(resumenMascota),
  }));
}

/** GET /api/pacientes/buscar?email= — correo exacto. 404 PACIENTE_NO_ENCONTRADO si no hay un cliente activo. */
async function buscarPorEmail(tenantId, email) {
  assertTenant(tenantId);

  const cliente = await prisma.usuario.findFirst({
    where: { email, rol: ROLES.CLIENTE, activo: true },
    select: { id: true, nombre: true },
  });
  if (!cliente) throw new AppError(404, 'PACIENTE_NO_ENCONTRADO', 'No hay ningún cliente con ese correo');

  const mascotas = await prisma.mascota.findMany({
    where: { usuarioId: cliente.id },
    select: MASCOTAS_SELECT,
    orderBy: { nombre: 'asc' },
  });
  return { id: cliente.id, nombre: cliente.nombre, mascotas: mascotas.map(resumenMascota) };
}

module.exports = { listar, buscarPorEmail };
