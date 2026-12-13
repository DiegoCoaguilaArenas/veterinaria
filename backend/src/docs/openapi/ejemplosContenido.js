'use strict';

/** Datos de ejemplo de la documentación del contenido del inicio, las reseñas y las cuentas de la plataforma. */

const { IDS, CLINICA_PATITAS, CLINICA_WASI, aClinicaPublica, USUARIO_SUPER_ADMIN } = require('./ejemplos');
const { ROLES } = require('../../constants/roles');

const ID_BANNER = '6e1b8d37-2c40-4a95-b7f3-5d9a0c2e4f18';
const ID_BANNER_2 = 'c93a5e12-7d68-4b04-8e21-1f4b6a9d3c75';
const ID_RESENA = '2d7f4a90-5b13-4c68-9e0a-8a1c3e5b7d42';
const ID_RESENA_2 = 'f05c8b36-1a74-4d29-b3e6-7c2d9a4e1b58';
const ID_INVITACION = '8b2e6c4d-3f19-4a70-95d8-0e7a1b3c5f92';
const ID_EDITORA = '3a9d7f15-6c28-4e04-a1b9-5e8c2d4f6a70';
const TOKEN_INVITACION = 'Xk3v9QmT2pLr8sYw1ZaB5nHc7DfGj4UeVo6iKtNyP0q';

const BANNER = {
  id: ID_BANNER,
  titulo: 'Vacunación a domicilio',
  texto: 'Reserva la visita de tu veterinario en casa esta semana.',
  etiquetaBoton: 'Ver veterinarias',
  enlace: '/clinicas',
  estilo: 'PRIMARIO',
  orden: 0,
  activo: true,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
};
const BANNER_2 = { ...BANNER, id: ID_BANNER_2, titulo: 'Adopta, no compres', texto: null, etiquetaBoton: 'Conocerlos', enlace: '/adopcion', estilo: 'ACENTO', orden: 1, activo: false };

const DESTACADA = { orden: 0, clinica: { id: IDS.clinicaPatitas, nombre: CLINICA_PATITAS.nombre, slug: CLINICA_PATITAS.slug }, estado: 'ACTIVA' };
const DESTACADA_2 = { orden: 1, clinica: { id: IDS.clinicaWasi, nombre: CLINICA_WASI.nombre, slug: CLINICA_WASI.slug }, estado: 'ACTIVA' };

const RESENA_PROPIA = {
  id: ID_RESENA,
  citaId: IDS.citaCompletada,
  calificacion: 5,
  comentario: 'Muy atentos con Firulais, lo recomiendo.',
  clinica: { id: IDS.clinicaPatitas, nombre: CLINICA_PATITAS.nombre, slug: CLINICA_PATITAS.slug },
  createdAt: '2026-12-05T15:30:00.000Z',
  updatedAt: '2026-12-05T15:30:00.000Z',
};

const RESENA_PUBLICA = { id: ID_RESENA, calificacion: 5, comentario: 'Muy atentos con Firulais, lo recomiendo.', autor: 'María Q.', createdAt: '2026-12-05T15:30:00.000Z', updatedAt: '2026-12-05T15:30:00.000Z' };
const RESENA_PUBLICA_2 = { id: ID_RESENA_2, calificacion: 4, comentario: null, autor: 'Diego P.', createdAt: '2026-12-03T11:10:00.000Z', updatedAt: '2026-12-03T11:10:00.000Z' };
const RESUMEN_RESENAS = { promedio: 4.5, total: 2, distribucion: { 1: 0, 2: 0, 3: 0, 4: 1, 5: 1 } };

const POPULAR = { clinica: aClinicaPublica(CLINICA_PATITAS), promedio: 4.5, total: 2 };

const USUARIO_PLATAFORMA = {
  id: IDS.superAdmin,
  nombre: USUARIO_SUPER_ADMIN.nombre,
  email: USUARIO_SUPER_ADMIN.email,
  rol: ROLES.SUPER_ADMIN,
  activo: true,
  createdAt: '2026-11-01T09:00:00.000Z',
};
const USUARIO_EDITORA = { id: ID_EDITORA, nombre: 'Sofía Torres', email: 'sofia@clinipet.test', rol: ROLES.EDITOR_CONTENIDO, activo: true, createdAt: '2026-12-02T09:00:00.000Z' };
const INVITACION = {
  id: ID_INVITACION,
  nombre: 'Luis Herrera',
  email: 'luis@clinipet.test',
  rol: ROLES.EDITOR_CONTENIDO,
  expiraEn: '2026-12-20T10:00:00.000Z',
  createdAt: '2026-12-13T10:00:00.000Z',
};
const CONSULTA_INVITACION = { nombre: INVITACION.nombre, email: INVITACION.email, rol: INVITACION.rol, expiraEn: INVITACION.expiraEn };
const CUENTA_CREADA = { id: '5f1c9a38-4e72-4d06-b8a3-7a0d2c6e8b14', nombre: INVITACION.nombre, email: INVITACION.email, telefono: null, rol: INVITACION.rol, clinicaId: null, activo: true, clinica: null };

const META = { total: 2, pagina: 1, limite: 12, paginas: 1 };

module.exports = {
  ID_BANNER,
  ID_RESENA,
  ID_INVITACION,
  ID_EDITORA,
  TOKEN_INVITACION,
  BANNER,
  BANNER_2,
  DESTACADA,
  DESTACADA_2,
  RESENA_PROPIA,
  RESENA_PUBLICA,
  RESENA_PUBLICA_2,
  RESUMEN_RESENAS,
  POPULAR,
  USUARIO_PLATAFORMA,
  USUARIO_EDITORA,
  INVITACION,
  CONSULTA_INVITACION,
  CUENTA_CREADA,
  META,
};
