'use strict';

/**
 * Crea el primer SUPER_ADMIN de un despliegue (producción o demo) SIN cargar los datos de prueba del seed.
 *
 * El seed (prisma/seed.js) publica la contraseña Demo1234 y la restablece en cada ejecución: no debe usarse
 * en producción. Este script, en cambio, es idempotente y seguro de repetir:
 *  - si no existe un usuario con ese email, lo crea (rol SUPER_ADMIN, sin clínica, activo);
 *  - si ya existe como SUPER_ADMIN, no cambia nada (NO restablece la contraseña);
 *  - si existe con otro rol, falla sin modificar nada.
 *
 * Variables de entorno: SUPERADMIN_EMAIL, SUPERADMIN_PASSWORD (8-72 caracteres) y, opcional, SUPERADMIN_NOMBRE.
 * Nunca imprime la contraseña.
 *
 * Uso (local):  SUPERADMIN_EMAIL=... SUPERADMIN_PASSWORD=... npm run prisma:superadmin
 * Uso (Docker): docker compose exec -e SUPERADMIN_EMAIL=... -e SUPERADMIN_PASSWORD=... api node prisma/crear-superadmin.js
 */

const bcrypt = require('bcryptjs');

const NOMBRE_POR_DEFECTO = 'Super Administrador';
const COSTE_BCRYPT = 10;
const MIN_PASSWORD = 8;
// bcrypt solo usa los primeros 72 bytes de la contraseña: se rechaza lo que quedaría truncado.
const MAX_PASSWORD = 72;
const MAX_EMAIL = 254;
const MAX_NOMBRE = 100;
const PATRON_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * @param {object} prisma  PrismaClient (o un doble con `usuario.findUnique` y `usuario.create`).
 * @param {{ email: string, password: string, nombre?: string }} datos
 * @returns {Promise<{ creado: boolean }>}
 */
async function crearSuperAdmin(prisma, { email, password, nombre } = {}) {
  const emailNormalizado = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!emailNormalizado || emailNormalizado.length > MAX_EMAIL || !PATRON_EMAIL.test(emailNormalizado)) {
    throw new Error('El email del super administrador no es válido.');
  }

  if (typeof password !== 'string' || password.length < MIN_PASSWORD || Buffer.byteLength(password, 'utf8') > MAX_PASSWORD) {
    throw new Error(`La contraseña debe tener entre ${MIN_PASSWORD} y ${MAX_PASSWORD} caracteres.`);
  }

  const nombreFinal = typeof nombre === 'string' && nombre.trim() ? nombre.trim() : NOMBRE_POR_DEFECTO;
  if (nombreFinal.length > MAX_NOMBRE) {
    throw new Error(`El nombre no puede superar ${MAX_NOMBRE} caracteres.`);
  }

  const existente = await prisma.usuario.findUnique({
    where: { email: emailNormalizado },
    select: { id: true, rol: true },
  });

  if (existente) {
    if (existente.rol !== 'SUPER_ADMIN') {
      throw new Error(`Ya existe un usuario con ese email y el rol ${existente.rol}; no se modifica.`);
    }
    return { creado: false };
  }

  await prisma.usuario.create({
    data: {
      nombre: nombreFinal,
      email: emailNormalizado,
      password: await bcrypt.hash(password, COSTE_BCRYPT),
      rol: 'SUPER_ADMIN',
      clinicaId: null,
      activo: true,
    },
  });
  return { creado: true };
}

module.exports = { crearSuperAdmin };

// Ejecución directa: node prisma/crear-superadmin.js
if (require.main === module) {
  const path = require('path');
  require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
  const { PrismaClient } = require('@prisma/client');

  const prisma = new PrismaClient();

  crearSuperAdmin(prisma, {
    email: process.env.SUPERADMIN_EMAIL,
    password: process.env.SUPERADMIN_PASSWORD,
    nombre: process.env.SUPERADMIN_NOMBRE,
  })
    .then(({ creado }) => {
      console.log(
        creado
          ? 'SUPER_ADMIN creado correctamente.'
          : 'El SUPER_ADMIN ya existía: no se modificó nada (la contraseña no se restablece).'
      );
    })
    .catch((err) => {
      console.error(`No se pudo crear el SUPER_ADMIN: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
