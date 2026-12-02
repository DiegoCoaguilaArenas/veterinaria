'use strict';

/**
 * Datos de ejemplo de la documentación de la adopción. Reflejan las mascotas demo de Patitas Felices
 * (prisma/datos-tienda-adopcion.js) y el cliente demo María Quispe. Los UUID son ilustrativos y fijos.
 */

const ID_CLINICA = '5b0f7c1e-2a64-4d3b-9a8e-7c1d2e3f4a50';
const ID_MASCOTA = '2d8f4a61-b3c9-4e07-a5d2-9c1e6b7f3a84';
const ID_FOTO_1 = '6a3c9e12-d4f8-4b50-8c7a-1e2d3f4a5b69';
const ID_FOTO_2 = 'f17b5d83-2a9c-4e46-b0d1-8a6c3e9f2d57';
const ID_SOLICITUD = 'c9e24a70-5b1d-4f38-9a6e-d3b8f1c2a495';
const ID_CLIENTE = '9f2b6d84-3e1c-4a75-b8d0-4a7c1e5f9b23';

const URL_FOTO_1 = `/public/adopciones/${ID_MASCOTA}/fotos/${ID_FOTO_1}?v=8d3f1a20`;
const URL_FOTO_2 = `/public/adopciones/${ID_MASCOTA}/fotos/${ID_FOTO_2}?v=b7e4c961`;

const FOTOS = [
  { id: ID_FOTO_1, orden: 0, url: URL_FOTO_1 },
  { id: ID_FOTO_2, orden: 1, url: URL_FOTO_2 },
];

const FICHA = {
  id: ID_MASCOTA,
  nombre: 'Luna',
  especie: 'PERRO',
  especieNombre: 'Perro',
  raza: 'Mestiza',
  sexo: 'HEMBRA',
  edadMeses: 18,
  tamano: 'MEDIANO',
  vacunado: true,
  esterilizado: true,
  estado: 'DISPONIBLE',
};

const MASCOTA_PERSONAL = {
  ...FICHA,
  clinicaId: ID_CLINICA,
  descripcion: 'Luna fue rescatada de la calle y hoy es una perra cariñosa y atenta. Busca una familia con patio o paseos diarios.',
  estadoSalud: 'Sana, con vacunas al día y desparasitada.',
  caracter: 'Cariñosa, juguetona y tranquila en casa.',
  adoptadaEn: null,
  createdAt: '2026-11-24T09:00:00.000Z',
  updatedAt: '2026-11-24T09:00:00.000Z',
  fotos: FOTOS,
  portadaUrl: URL_FOTO_1,
  solicitudesPendientes: 1,
};

const CLINICA = { id: ID_CLINICA, nombre: 'Veterinaria Patitas Felices', slug: 'patitas-felices', direccion: 'Av. Larco 1150, Miraflores, Lima' };

const TARJETA = { ...FICHA, portadaUrl: URL_FOTO_1, clinica: CLINICA };

const DETALLE = {
  ...FICHA,
  descripcion: MASCOTA_PERSONAL.descripcion,
  estadoSalud: MASCOTA_PERSONAL.estadoSalud,
  caracter: MASCOTA_PERSONAL.caracter,
  createdAt: MASCOTA_PERSONAL.createdAt,
  fotos: FOTOS,
  portadaUrl: URL_FOTO_1,
  clinica: { ...CLINICA, telefono: '+51 1 445 2300' },
};

const META = { total: 1, pagina: 1, limite: 12, paginas: 1 };

const MASCOTA_DE_SOLICITUD = {
  id: ID_MASCOTA,
  nombre: 'Luna',
  especie: 'PERRO',
  especieNombre: 'Perro',
  estado: 'DISPONIBLE',
  portadaUrl: URL_FOTO_1,
  clinica: { id: ID_CLINICA, nombre: CLINICA.nombre, slug: CLINICA.slug },
};

/** Solicitud tal como la ve el CLIENTE (sin `leida`, `enConflicto` ni `cliente`). */
const SOLICITUD_CLIENTE = {
  id: ID_SOLICITUD,
  estado: 'PENDIENTE',
  mensaje: 'Vivo en una casa con patio, tengo tiempo para sacarla a pasear y ya tuve perros antes. Me encantaría conocerla.',
  telefonoContacto: '+51 999 111 222',
  motivoRechazo: null,
  respondidaEn: null,
  createdAt: '2026-11-24T10:00:00.000Z',
  updatedAt: '2026-11-24T10:00:00.000Z',
  mascota: MASCOTA_DE_SOLICITUD,
};

/** La misma solicitud como la ve el PERSONAL de la clínica (con `leida`, `enConflicto` y el contacto del cliente). */
const SOLICITUD_PERSONAL = {
  ...SOLICITUD_CLIENTE,
  leida: false,
  enConflicto: false,
  vencida: false,
  cliente: { id: ID_CLIENTE, nombre: 'María Quispe', email: 'cliente@vetsaas.test', telefono: '+51 999 111 222' },
};

module.exports = {
  ID_CLINICA,
  ID_MASCOTA,
  ID_FOTO_1,
  ID_FOTO_2,
  ID_SOLICITUD,
  FOTOS,
  MASCOTA_PERSONAL,
  TARJETA,
  DETALLE,
  META,
  SOLICITUD_CLIENTE,
  SOLICITUD_PERSONAL,
};
