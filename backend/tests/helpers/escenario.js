'use strict';

/**
 * Escenario base multi-clínica. Úsalo en `beforeEach(() => { db.$reset(); esc = crearEscenario(db); })`.
 *
 *   esc.clinicas.A            clínica ACTIVA "Clínica Norte"   (slug clinica-norte)
 *   esc.clinicas.B            clínica ACTIVA "Clínica Sur"     (slug clinica-sur)
 *   esc.clinicas.S            clínica SUSPENDIDA               (slug clinica-suspendida)
 *
 *   esc.usuarios.superAdmin        SUPER_ADMIN (sin clínica)
 *   esc.usuarios.adminA/adminB/adminS      ADMIN_CLINICA de A / B / S
 *   esc.usuarios.vetA1, vetA2      VETERINARIO activos de A
 *   esc.usuarios.vetAInactivo      VETERINARIO de A con activo:false
 *   esc.usuarios.vetB1             VETERINARIO de B
 *   esc.usuarios.cliente1/cliente2 CLIENTE (globales, sin clínica)
 *   esc.usuarios.clienteInactivo   CLIENTE con activo:false
 *
 *   esc.servicios.consultaA        "Consulta general"  A, 30 min, S/ 60, activo
 *   esc.servicios.vacunaAInactiva  "Vacunación"        A, 20 min, S/ 45.5, INACTIVO
 *   esc.servicios.cirugiaA         "Cirugía"           A, 90 min, S/ 350, activo
 *   esc.servicios.peluqueriaB      "Peluquería"        B, 30 min, S/ 40, activo
 *
 *   esc.mascotas.firulais          de cliente1 (Perro)
 *   esc.mascotas.michi             de cliente2 (Gato)
 *   esc.mascotas.mascotaDeAdmin    de adminA (su dueño NO es CLIENTE: no se puede reservar con ella)
 *
 * Todos los usuarios tienen la contraseña PASSWORD ('Demo1234', exportada por factories.js) y un
 * email predecible (ver EMAILS). No hay citas: créalas con crearCita o por la API.
 */

const {
  crearClinica,
  crearUsuario,
  crearServicio,
  crearMascota,
} = require('./factories');

/** Emails fijos por clave, para las pruebas de login. */
const EMAILS = Object.freeze({
  superAdmin: 'superadmin@vet.test',
  adminA: 'admin.a@vet.test',
  adminB: 'admin.b@vet.test',
  adminS: 'admin.s@vet.test',
  vetA1: 'vet.a1@vet.test',
  vetA2: 'vet.a2@vet.test',
  vetAInactivo: 'vet.a.inactivo@vet.test',
  vetB1: 'vet.b1@vet.test',
  cliente1: 'cliente1@vet.test',
  cliente2: 'cliente2@vet.test',
  clienteInactivo: 'cliente.inactivo@vet.test',
});

function crearEscenario(db) {
  const clinicas = {
    A: crearClinica(db, { nombre: 'Clínica Norte', slug: 'clinica-norte', colorPrimario: '#0F766E', colorSecundario: '#F59E0B' }),
    B: crearClinica(db, { nombre: 'Clínica Sur', slug: 'clinica-sur', colorPrimario: '#1D4ED8', colorSecundario: '#F97316', latitud: -13.5319, longitud: -71.9675 }),
    S: crearClinica(db, { nombre: 'Clínica Suspendida', slug: 'clinica-suspendida', estado: 'SUSPENDIDA' }),
  };

  const u = (clave, nombre, rol, over = {}) => crearUsuario(db, rol, { nombre, email: EMAILS[clave], ...over });

  const usuarios = {
    superAdmin: u('superAdmin', 'Super Admin', 'SUPER_ADMIN'),
    adminA: u('adminA', 'Admin A', 'ADMIN_CLINICA', { clinicaId: clinicas.A.id }),
    adminB: u('adminB', 'Admin B', 'ADMIN_CLINICA', { clinicaId: clinicas.B.id }),
    adminS: u('adminS', 'Admin S', 'ADMIN_CLINICA', { clinicaId: clinicas.S.id }),
    vetA1: u('vetA1', 'Vet A1', 'VETERINARIO', { clinicaId: clinicas.A.id }),
    vetA2: u('vetA2', 'Vet A2', 'VETERINARIO', { clinicaId: clinicas.A.id }),
    vetAInactivo: u('vetAInactivo', 'Vet A Inactivo', 'VETERINARIO', { clinicaId: clinicas.A.id, activo: false }),
    vetB1: u('vetB1', 'Vet B1', 'VETERINARIO', { clinicaId: clinicas.B.id }),
    cliente1: u('cliente1', 'Cliente Uno', 'CLIENTE'),
    cliente2: u('cliente2', 'Cliente Dos', 'CLIENTE'),
    clienteInactivo: u('clienteInactivo', 'Cliente Inactivo', 'CLIENTE', { activo: false }),
  };

  const servicios = {
    consultaA: crearServicio(db, clinicas.A.id, { nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30, precio: 60 }),
    vacunaAInactiva: crearServicio(db, clinicas.A.id, { nombre: 'Vacunación', nombreIcono: 'Syringe', duracionMin: 20, precio: 45.5, activo: false }),
    cirugiaA: crearServicio(db, clinicas.A.id, { nombre: 'Cirugía', nombreIcono: 'Bandage', duracionMin: 90, precio: 350 }),
    peluqueriaB: crearServicio(db, clinicas.B.id, { nombre: 'Peluquería', nombreIcono: 'Scissors', duracionMin: 30, precio: 40 }),
  };

  const mascotas = {
    firulais: crearMascota(db, usuarios.cliente1.id, { nombre: 'Firulais', especie: 'Perro', raza: 'Mestizo' }),
    michi: crearMascota(db, usuarios.cliente2.id, { nombre: 'Michi', especie: 'Gato' }),
    mascotaDeAdmin: crearMascota(db, usuarios.adminA.id, { nombre: 'RaraAvis', especie: 'Ave' }),
  };

  return { clinicas, usuarios, servicios, mascotas };
}

module.exports = { crearEscenario, EMAILS };
