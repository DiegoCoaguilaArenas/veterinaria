'use strict';

// Datos de prueba para la suite con PostgreSQL REAL (tests/db). Equivalente a helpers/factories.js,
// pero con el cliente Prisma real: usa prisma.<modelo>.create (las factories del fake usan $insert y
// no sirven aquí). Los IDs (uuid), createdAt/updatedAt y los defaults los genera Prisma/PostgreSQL.
//
// Todas las funciones reciben `prisma` (el cliente real, require('../../src/config/prisma') dentro
// de beforeAll) y un objeto `over` para sobrescribir campos. Devuelven la fila creada, que ya sirve
// para tokenDe()/bearer() de helpers/auth.js (necesitan id, rol y clinicaId).

const crypto = require('crypto');
const bcrypt = require('bcryptjs');

const PASSWORD = 'Demo1234';
const ROLES_CON_CLINICA = ['ADMIN_CLINICA', 'VETERINARIO'];
const MS_MIN = 60 * 1000;
const MS_DIA = 24 * 60 * MS_MIN;

// bcrypt con coste 4 (rápido): se calcula una sola vez por proceso.
let hashDemo = null;
function hashPassword() {
  if (hashDemo === null) hashDemo = bcrypt.hashSync(PASSWORD, 4);
  return hashDemo;
}

// Sufijo único (emails y slugs son únicos): aunque la BD se vacíe entre tests, nunca se repite.
let contador = 0;
function unico() {
  contador += 1;
  return `${contador}-${crypto.randomBytes(3).toString('hex')}`;
}

function crearClinica(prisma, over = {}) {
  const n = unico();
  return prisma.clinica.create({
    data: {
      nombre: `Clínica de pruebas ${n}`,
      slug: `clinica-${n}`,
      direccion: 'Av. Larco 1150, Miraflores, Lima',
      latitud: -12.1219,
      longitud: -77.0297,
      ...over,
    },
  });
}

/** `rol` ADMIN_CLINICA/VETERINARIO exige over.clinicaId; SUPER_ADMIN/CLIENTE no tienen clínica. */
function crearUsuario(prisma, rol, over = {}) {
  if (ROLES_CON_CLINICA.includes(rol) && !over.clinicaId) {
    throw new Error(`crearUsuario: el rol ${rol} necesita over.clinicaId`);
  }
  const n = unico();
  return prisma.usuario.create({
    data: {
      nombre: `${rol} ${n}`,
      email: `${rol.toLowerCase()}-${n}@vetsaas.test`,
      password: hashPassword(),
      rol,
      ...over,
    },
  });
}

function crearServicio(prisma, clinicaId, over = {}) {
  return prisma.servicio.create({
    data: {
      clinicaId,
      nombre: `Servicio ${unico()}`,
      nombreIcono: 'Stethoscope',
      duracionMin: 30,
      precio: 60,
      ...over,
    },
  });
}

function crearMascota(prisma, usuarioId, over = {}) {
  return prisma.mascota.create({
    data: { usuarioId, nombre: `Mascota ${unico()}`, especie: 'Perro', ...over },
  });
}

/** Inserta una cita calculando fechaFin = fechaHora + duracionMin (como hace la app al reservar). */
function crearCita(
  prisma,
  { clinicaId, servicioId, veterinarioId, mascotaId, fechaHora, duracionMin = 30, modalidad = 'PRESENCIAL', estado = 'PENDIENTE', linkReunion = null }
) {
  const inicio = new Date(fechaHora);
  return prisma.cita.create({
    data: {
      clinicaId,
      servicioId,
      veterinarioId,
      mascotaId,
      fechaHora: inicio,
      fechaFin: new Date(inicio.getTime() + duracionMin * MS_MIN),
      modalidad,
      estado,
      linkReunion,
    },
  });
}

/** Producto activo de la tienda (S/ 10.10, stock 5 por defecto). */
function crearProducto(prisma, clinicaId, over = {}) {
  return prisma.producto.create({
    data: { clinicaId, nombre: `Producto ${unico()}`, precio: 10.1, stock: 5, ...over },
  });
}

/** Mascota en adopción DISPONIBLE (perro macho mediano de 30 meses). */
function crearMascotaAdopcion(prisma, clinicaId, over = {}) {
  return prisma.mascotaAdopcion.create({
    data: {
      clinicaId,
      nombre: `Adoptable ${unico()}`,
      especie: 'PERRO',
      sexo: 'MACHO',
      edadMeses: 30,
      tamano: 'MEDIANO',
      descripcion: 'Cariñoso y juguetón, busca un hogar.',
      ...over,
    },
  });
}

/** Solicitud de adopción PENDIENTE. */
function crearSolicitudAdopcion(prisma, mascotaAdopcionId, clienteId, over = {}) {
  return prisma.solicitudAdopcion.create({
    data: { mascotaAdopcionId, clienteId, mensaje: 'Tengo jardín y mucho tiempo para dedicarle.', ...over },
  });
}

/**
 * Escenario mínimo: una clínica con admin, un veterinario y un servicio de 30 min, más dos clientes
 * (cada uno con una mascota) para poder simular dos reservas simultáneas de personas distintas.
 */
async function crearEscenarioBd(prisma) {
  const clinica = await crearClinica(prisma);
  const admin = await crearUsuario(prisma, 'ADMIN_CLINICA', { clinicaId: clinica.id });
  const vet = await crearUsuario(prisma, 'VETERINARIO', { clinicaId: clinica.id });
  const servicio = await crearServicio(prisma, clinica.id, { nombre: 'Consulta general' });
  const cliente1 = await crearUsuario(prisma, 'CLIENTE');
  const cliente2 = await crearUsuario(prisma, 'CLIENTE');
  const mascota1 = await crearMascota(prisma, cliente1.id);
  const mascota2 = await crearMascota(prisma, cliente2.id);
  return { clinica, admin, vet, servicio, cliente1, cliente2, mascota1, mascota2 };
}

/**
 * ISO 8601 (UTC) de "hoy + `dias` días" a las hh:mm UTC. Sin reloj falso: con dias >= 2 la fecha
 * siempre queda en el futuro (> ahora + 15 min) y dentro de los 90 días que admite la reserva.
 */
function fechaFutura(dias, hh = 10, mm = 0) {
  const fecha = new Date(Date.now() + dias * MS_DIA);
  fecha.setUTCHours(hh, mm, 0, 0);
  return fecha.toISOString();
}

module.exports = {
  PASSWORD,
  crearClinica,
  crearUsuario,
  crearServicio,
  crearMascota,
  crearCita,
  crearProducto,
  crearMascotaAdopcion,
  crearSolicitudAdopcion,
  crearEscenarioBd,
  fechaFutura,
};
