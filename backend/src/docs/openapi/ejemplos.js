'use strict';

/**
 * Datos de ejemplo de la documentación OpenAPI.
 *
 * Reflejan el seed de DESARROLLO (prisma/seed.js): clínica "Veterinaria Patitas Felices",
 * servicio "Consulta general" (30 min, S/ 60), el cliente María Quispe con su mascota Firulais...
 * Los UUID son ilustrativos y fijos (el seed real genera UUID aleatorios en cada base de datos):
 * para probar con "Try it out" hay que sustituirlos por los reales (ver `info.description`).
 *
 * Las credenciales son las del seed local; nunca deben corresponder a cuentas reales.
 */

const { ROLES } = require('../../constants/roles');
const { ESTADO_CITA, ESTADO_CLINICA, MODALIDAD, ORIGEN_CITA } = require('../../constants/estados');
const { editableHasta } = require('../../modules/historias/historia.rules');

// --- Identificadores ilustrativos ------------------------------------------------------------

const IDS = Object.freeze({
  clinicaPatitas: '5b0f7c1e-2a64-4d3b-9a8e-7c1d2e3f4a50',
  clinicaWasi: '8d4e1a92-6c3b-4f70-b1a5-9e2c4d6f8a31',
  superAdmin: '4e8a1c7d-9b35-4f26-a1c8-6d3f0b5e7a92',
  adminPatitas: 'e2a9c4b7-1f35-4c86-a07d-3b5e8f1c2d94',
  vet1Patitas: '7c3d9e51-8a2f-4b64-93e0-1d5a7c9b2e48',
  vet2Patitas: '1a6f8c3e-5d92-4e07-8b41-c3e9a2d7f560',
  cliente: '9f2b6d84-3e1c-4a75-b8d0-4a7c1e5f9b23',
  mascotaFirulais: 'b6c1d3f9-7e24-4a58-8c3b-2f9e5a1d7c04',
  servicioConsulta: 'a7d3e5f2-1c4b-4a8e-b6d9-0f2c3e4a5b61',
  servicioVacunacion: 'd4f8b2a6-3c71-4e95-a2b0-8e6c1f4d9a37',
  servicioTeleconsulta: '2c9e7a4b-6d18-4f33-9b5a-e0a4c8d2f617',
  servicioNuevo: '0e7b3d95-4a16-4c82-8f2d-b5a9c1e3d746',
  cita: 'f3a5c7e9-2b4d-4816-a9c3-7e1b5d3f9a28',
  citaVirtual: '6d2f8b4a-1e97-4c05-b3d6-a8c4e0f2b159',
  mascotaLuna: 'c8e2a4f6-9b13-4d57-a2e8-5b7d1f3c9a60',
  clinicaArequipa: '3f7a9c15-e4b2-4d86-8c0a-1e5d7b9f2a43',
  adminArequipa: 'a1d5f9b3-7c82-4e46-b9f1-6c2e8a0d4b75',
  vetNuevo: 'c5e8a2d4-7b19-4f63-a0d2-9b4e6c1f3a87',
  historia: '3a8d5c1f-9e27-4b64-8d03-f7b2a6e4c915',
  citaCompletada: 'b9d4f1a7-3c68-4e25-9a1b-5e7c2d8f0a36',
  historiaAnterior: '7e1c9a3d-5f48-4b82-b6e0-2a4d8c6f1b59',
});

// --- Credenciales del seed (solo desarrollo) --------------------------------------------------

const PASSWORD_SEED = 'Demo1234';

const CREDENCIALES_SEED = Object.freeze({
  SUPER_ADMIN: {
    rol: ROLES.SUPER_ADMIN,
    email: 'superadmin@vetsaas.test',
    password: PASSWORD_SEED,
    descripcion: 'Super administrador de la plataforma (sin clínica)',
  },
  EDITOR_CONTENIDO: {
    rol: ROLES.EDITOR_CONTENIDO,
    email: 'editor@vetsaas.test',
    password: PASSWORD_SEED,
    descripcion: 'Editor de contenido de la plataforma (banners y clínicas destacadas; sin clínica)',
  },
  ADMIN_CLINICA: {
    rol: ROLES.ADMIN_CLINICA,
    email: 'admin.patitas@vetsaas.test',
    password: PASSWORD_SEED,
    descripcion: 'Andrea Salazar, administradora de Veterinaria Patitas Felices (Lima)',
  },
  VETERINARIO: {
    rol: ROLES.VETERINARIO,
    email: 'vet1.patitas@vetsaas.test',
    password: PASSWORD_SEED,
    descripcion: 'Dra. Lucía Fernández, veterinaria de Patitas Felices',
  },
  CLIENTE: {
    rol: ROLES.CLIENTE,
    email: 'cliente@vetsaas.test',
    password: PASSWORD_SEED,
    descripcion: 'María Quispe, dueña de Firulais (sin clínica)',
  },
  ADMIN_CLINICA_WASI: {
    rol: ROLES.ADMIN_CLINICA,
    email: 'admin.wasi@vetsaas.test',
    password: PASSWORD_SEED,
    descripcion: 'Rodrigo Mamani, administrador de Wasi Mascotas (Cusco); útil para probar el aislamiento entre clínicas',
  },
});

// --- Utilidades ------------------------------------------------------------------------------

const ISO_CREACION = '2026-11-17T14:32:10.512Z';

/** Token de ejemplo con la forma de un JWT (header.payload.firma) pero SIN firma válida. */
function tokenEjemplo({ sub, rol, clinicaId }) {
  const codificar = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const cabecera = codificar({ alg: 'HS256', typ: 'JWT' });
  const cuerpo = codificar({ sub, rol, clinicaId, iat: 1763389800, exp: 1763418600 });
  return `${cabecera}.${cuerpo}.firma-de-ejemplo-no-valida`;
}

// --- Usuarios --------------------------------------------------------------------------------

const CLINICA_DE_USUARIO = {
  id: IDS.clinicaPatitas,
  nombre: 'Veterinaria Patitas Felices',
  slug: 'patitas-felices',
  logoUrl: null,
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
  estado: ESTADO_CLINICA.ACTIVA,
};

const USUARIO_ADMIN = {
  id: IDS.adminPatitas,
  nombre: 'Andrea Salazar',
  email: 'admin.patitas@vetsaas.test',
  telefono: null,
  rol: ROLES.ADMIN_CLINICA,
  clinicaId: IDS.clinicaPatitas,
  activo: true,
  clinica: CLINICA_DE_USUARIO,
};

const USUARIO_CLIENTE = {
  id: IDS.cliente,
  nombre: 'María Quispe',
  email: 'cliente@vetsaas.test',
  telefono: '+51 999 111 222',
  rol: ROLES.CLIENTE,
  clinicaId: null,
  activo: true,
  clinica: null,
};

const USUARIO_VETERINARIO = {
  id: IDS.vet1Patitas,
  nombre: 'Dra. Lucía Fernández',
  email: 'vet1.patitas@vetsaas.test',
  telefono: null,
  rol: ROLES.VETERINARIO,
  clinicaId: IDS.clinicaPatitas,
  activo: true,
  clinica: CLINICA_DE_USUARIO,
};

const USUARIO_SUPER_ADMIN = {
  id: IDS.superAdmin,
  nombre: 'Super Administrador',
  email: 'superadmin@vetsaas.test',
  telefono: null,
  rol: ROLES.SUPER_ADMIN,
  clinicaId: null,
  activo: true,
  clinica: null,
};

const AUTH_ADMIN = {
  token: tokenEjemplo({ sub: IDS.adminPatitas, rol: ROLES.ADMIN_CLINICA, clinicaId: IDS.clinicaPatitas }),
  usuario: USUARIO_ADMIN,
};

const AUTH_CLIENTE = {
  token: tokenEjemplo({ sub: IDS.cliente, rol: ROLES.CLIENTE, clinicaId: null }),
  usuario: USUARIO_CLIENTE,
};

// --- Servicios -------------------------------------------------------------------------------

const SERVICIO_CONSULTA = {
  id: IDS.servicioConsulta,
  clinicaId: IDS.clinicaPatitas,
  nombre: 'Consulta general',
  descripcion: 'Revisión clínica completa de tu mascota',
  nombreIcono: 'Stethoscope',
  etiqueta: 'CONSULTA_GENERAL',
  duracionMin: 30,
  precio: 60,
  activo: true,
  createdAt: ISO_CREACION,
  updatedAt: ISO_CREACION,
};

const SERVICIO_VACUNACION = {
  id: IDS.servicioVacunacion,
  clinicaId: IDS.clinicaPatitas,
  nombre: 'Vacunación',
  descripcion: null,
  nombreIcono: 'Syringe',
  etiqueta: 'VACUNACION',
  duracionMin: 20,
  precio: 45,
  activo: true,
  createdAt: ISO_CREACION,
  updatedAt: ISO_CREACION,
};

// Servicio que se crea en los ejemplos de POST (el seed no lo trae, así que no choca con el catálogo).
const SERVICIO_NUEVO = {
  id: IDS.servicioNuevo,
  clinicaId: IDS.clinicaPatitas,
  nombre: 'Control de peso',
  descripcion: 'Pesaje y asesoría nutricional',
  nombreIcono: 'Activity',
  etiqueta: 'NUTRICION',
  duracionMin: 20,
  precio: 35,
  activo: true,
  createdAt: ISO_CREACION,
  updatedAt: ISO_CREACION,
};

/** Servicio tal como lo muestra el catálogo público (subconjunto de campos). */
const aServicioPublico = ({ id, nombre, descripcion, nombreIcono, etiqueta, duracionMin, precio }) => ({
  id,
  nombre,
  descripcion,
  nombreIcono,
  etiqueta,
  duracionMin,
  precio,
});

// --- Citas -----------------------------------------------------------------------------------

/** Cita con los campos relacionados que devuelve toda respuesta de citas. */
function crearCitaEjemplo(cambios = {}) {
  return {
    id: IDS.cita,
    clinicaId: IDS.clinicaPatitas,
    servicioId: IDS.servicioConsulta,
    veterinarioId: IDS.vet1Patitas,
    mascotaId: IDS.mascotaFirulais,
    fechaHora: '2026-11-24T15:00:00.000Z',
    fechaFin: '2026-11-24T15:30:00.000Z',
    modalidad: MODALIDAD.PRESENCIAL,
    estado: ESTADO_CITA.PENDIENTE,
    linkReunion: null,
    motivo: 'Vacuna anual y revisión general',
    motivoCancelacion: null,
    iniciadaEn: null,
    origen: ORIGEN_CITA.CLIENTE,
    leidaEn: null,
    respondidaEn: null,
    motivoRechazo: null,
    createdAt: ISO_CREACION,
    updatedAt: ISO_CREACION,
    servicio: { id: IDS.servicioConsulta, nombre: 'Consulta general', nombreIcono: 'Stethoscope', duracionMin: 30 },
    veterinario: { id: IDS.vet1Patitas, nombre: 'Dra. Lucía Fernández' },
    mascota: { id: IDS.mascotaFirulais, nombre: 'Firulais', especie: 'Perro' },
    clinica: { id: IDS.clinicaPatitas, nombre: 'Veterinaria Patitas Felices', slug: 'patitas-felices' },
    ...cambios,
  };
}

const LINK_REUNION_EJEMPLO = 'https://meet.jit.si/vetsaas-3b9d6f1a-7c42-4e85-9a0b-d51e8c2f4a67';

const CITA_PENDIENTE = crearCitaEjemplo();

/** Cita VIRTUAL vista por el CLIENTE antes de que el veterinario inicie la sala: enlace oculto. */
const CITA_VIRTUAL_PARA_CLIENTE = crearCitaEjemplo({
  id: IDS.citaVirtual,
  servicioId: IDS.servicioTeleconsulta,
  modalidad: MODALIDAD.VIRTUAL,
  estado: ESTADO_CITA.CONFIRMADA,
  linkReunion: null,
  motivo: 'Seguimiento postoperatorio',
  servicio: { id: IDS.servicioTeleconsulta, nombre: 'Teleconsulta', nombreIcono: 'Video', duracionMin: 30 },
});

/** La misma cita VIRTUAL vista por el personal: el enlace se ve siempre. */
const CITA_VIRTUAL_PARA_PERSONAL = { ...CITA_VIRTUAL_PARA_CLIENTE, linkReunion: LINK_REUNION_EJEMPLO };

const CITA_VIRTUAL_EN_CURSO = {
  ...CITA_VIRTUAL_PARA_PERSONAL,
  estado: ESTADO_CITA.EN_CURSO,
  iniciadaEn: '2026-11-24T14:52:30.000Z',
  updatedAt: '2026-11-24T14:52:30.000Z',
};

const CITA_CONFIRMADA = crearCitaEjemplo({
  estado: ESTADO_CITA.CONFIRMADA,
  leidaEn: '2026-11-17T15:58:00.000Z',
  respondidaEn: '2026-11-17T16:05:00.000Z',
  updatedAt: '2026-11-17T16:05:00.000Z',
});

/** Cita programada por el personal: nace CONFIRMADA con origen CLINICA (no hay solicitud previa). */
const CITA_PROGRAMADA_POR_CLINICA = crearCitaEjemplo({
  estado: ESTADO_CITA.CONFIRMADA,
  origen: ORIGEN_CITA.CLINICA,
  motivo: 'Control postoperatorio',
});

/** Solicitud que la clínica no aceptó: queda RECHAZADA con su motivo. */
const CITA_RECHAZADA = crearCitaEjemplo({
  estado: ESTADO_CITA.RECHAZADA,
  leidaEn: '2026-11-17T15:58:00.000Z',
  respondidaEn: '2026-11-17T16:05:00.000Z',
  motivoRechazo: 'Ese día la clínica no atiende; te proponemos el martes por la tarde',
  updatedAt: '2026-11-17T16:05:00.000Z',
});

/** Solicitud de la bandeja (cita PENDIENTE con el estado de lectura y el cliente con correo enmascarado). */
const SOLICITUD_EJEMPLO = {
  ...crearCitaEjemplo(),
  leida: false,
  enConflicto: false,
  vencida: false,
  cliente: { nombre: 'María Quispe', emailEnmascarado: 'c***@vetsaas.test' },
};

const RESUMEN_SOLICITUDES_EJEMPLO = { pendientes: 3, noLeidas: 2 };

const PACIENTE_EJEMPLO = {
  id: IDS.cliente,
  nombre: 'María Quispe',
  emailEnmascarado: 'c***@vetsaas.test',
  mascotas: [{ id: IDS.mascotaFirulais, nombre: 'Firulais', especie: 'Perro' }],
};

const PACIENTE_ENCONTRADO_EJEMPLO = {
  id: IDS.cliente,
  nombre: 'María Quispe',
  mascotas: [{ id: IDS.mascotaFirulais, nombre: 'Firulais', especie: 'Perro' }],
};

const CITA_CANCELADA = crearCitaEjemplo({
  estado: ESTADO_CITA.CANCELADA,
  motivoCancelacion: 'No podré asistir',
  updatedAt: '2026-11-18T09:10:00.000Z',
});

// --- Mascotas --------------------------------------------------------------------------------

/** Firulais, la mascota del seed (dueña: María Quispe). `fechaNacimiento` es solo fecha (YYYY-MM-DD). */
const MASCOTA_FIRULAIS = {
  id: IDS.mascotaFirulais,
  usuarioId: IDS.cliente,
  nombre: 'Firulais',
  especie: 'Perro',
  raza: 'Mestizo',
  fechaNacimiento: '2021-03-15',
  createdAt: ISO_CREACION,
  updatedAt: ISO_CREACION,
};

// Mascota que se crea en los ejemplos de POST (el seed no la trae, así que no choca con nada).
const MASCOTA_LUNA = {
  id: IDS.mascotaLuna,
  usuarioId: IDS.cliente,
  nombre: 'Luna',
  especie: 'Gato',
  raza: 'Siamés',
  fechaNacimiento: '2023-08-02',
  createdAt: '2026-11-18T10:15:00.000Z',
  updatedAt: '2026-11-18T10:15:00.000Z',
};

// --- Clínicas --------------------------------------------------------------------------------

/** Veterinaria Patitas Felices (Lima, Miraflores) tal como la ve su personal y el SUPER_ADMIN. */
const CLINICA_PATITAS = {
  id: IDS.clinicaPatitas,
  nombre: 'Veterinaria Patitas Felices',
  slug: 'patitas-felices',
  direccion: 'Av. Larco 1150, Miraflores, Lima',
  telefono: '+51 1 445 2300',
  latitud: -12.1219,
  longitud: -77.0297,
  logoUrl: null,
  logoArchivoUrl: null,
  plantilla: 'CLASICA',
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
  estado: ESTADO_CLINICA.ACTIVA,
  createdAt: ISO_CREACION,
  updatedAt: ISO_CREACION,
};

/** Clínica Veterinaria Wasi Mascotas (Cusco, Plaza de Armas). */
const CLINICA_WASI = {
  id: IDS.clinicaWasi,
  nombre: 'Clínica Veterinaria Wasi Mascotas',
  slug: 'wasi-mascotas',
  direccion: 'Av. El Sol 520, Cusco',
  telefono: '+51 84 233 410',
  latitud: -13.5167,
  longitud: -71.9788,
  logoUrl: null,
  logoArchivoUrl: null,
  plantilla: 'EDITORIAL',
  colorPrimario: '#1D4ED8',
  colorSecundario: '#EA580C',
  estado: ESTADO_CLINICA.ACTIVA,
  createdAt: ISO_CREACION,
  updatedAt: ISO_CREACION,
};

// Clínica que crea el SUPER_ADMIN en los ejemplos de POST /clinicas (el seed no la trae). Sin colores
// en la petición: la base de datos aplica los de la marca por defecto.
const CLINICA_AREQUIPA = {
  id: IDS.clinicaArequipa,
  nombre: 'Clínica Veterinaria Misti',
  slug: 'clinica-veterinaria-misti',
  direccion: 'Av. Ejército 710, Yanahuara, Arequipa',
  telefono: '+51 54 255 880',
  latitud: -16.3989,
  longitud: -71.535,
  logoUrl: null,
  logoArchivoUrl: null,
  plantilla: 'CLASICA',
  colorPrimario: '#0F766E',
  colorSecundario: '#F59E0B',
  estado: ESTADO_CLINICA.ACTIVA,
  createdAt: '2026-11-18T09:30:00.000Z',
  updatedAt: '2026-11-18T09:30:00.000Z',
};

/** Administrador inicial de la clínica de Arequipa (nunca incluye la contraseña). */
const USUARIO_ADMIN_AREQUIPA = {
  id: IDS.adminArequipa,
  nombre: 'Lucero Cáceres',
  email: 'admin.misti@vetsaas.test',
  telefono: '+51 954 321 876',
  rol: ROLES.ADMIN_CLINICA,
  clinicaId: IDS.clinicaArequipa,
  activo: true,
  clinica: {
    id: IDS.clinicaArequipa,
    nombre: CLINICA_AREQUIPA.nombre,
    slug: CLINICA_AREQUIPA.slug,
    logoUrl: null,
    colorPrimario: CLINICA_AREQUIPA.colorPrimario,
    colorSecundario: CLINICA_AREQUIPA.colorSecundario,
    estado: ESTADO_CLINICA.ACTIVA,
  },
};

/** Ruta del logo SUBIDO de Patitas (`?v=` = 8 primeros caracteres del uuid de la clave del archivo). */
const LOGO_ARCHIVO_URL_PATITAS = `/public/clinicas/${IDS.clinicaPatitas}/logo?v=0a1b2c3d`;

/** Clínica tal como la muestra el catálogo público (sin estado, coordenadas ni fechas). */
const aClinicaPublica = ({
  id,
  nombre,
  slug,
  direccion,
  telefono,
  logoUrl,
  logoArchivoUrl,
  plantilla,
  colorPrimario,
  colorSecundario,
}) => ({
  id,
  nombre,
  slug,
  direccion,
  telefono,
  logoUrl,
  logoArchivoUrl,
  plantilla,
  colorPrimario,
  colorSecundario,
});

/** Resultado de `GET /public/clinicas/cercanas`: la clínica pública + coordenadas + distancia (km, 2 decimales). */
const aClinicaCercana = (clinica, distanciaKm) => ({
  ...aClinicaPublica(clinica),
  latitud: clinica.latitud,
  longitud: clinica.longitud,
  distanciaKm,
});

// Especialidades que declaran las clínicas del seed (claves del catálogo, en el orden del catálogo).
const ESPECIALIDADES_PATITAS = ['DERMATOLOGIA', 'CIRUGIA'];
const ESPECIALIDADES_WASI = ['ODONTOLOGIA', 'EMERGENCIAS', 'EXOTICOS'];

/** Mi clínica (GET /clinicas/mia): la clínica completa + sus especialidades. */
const aClinicaMia = (clinica, especialidades) => ({ ...clinica, especialidades });

/** Ficha pública (GET /public/clinicas/{slug}): los 8 campos públicos + las especialidades. */
const aClinicaFicha = (clinica, especialidades) => ({ ...aClinicaPublica(clinica), especialidades });

/** Resultado de GET /public/clinicas/buscar: la clínica pública + distancia (o null) + coincidencias + relevancia. */
const aClinicaBusqueda = (clinica, distanciaKm, coincidencias) => ({
  ...aClinicaPublica(clinica),
  distanciaKm,
  coincidencias,
  relevancia: coincidencias.reduce((suma, c) => suma + (c.tipo === 'ESPECIALIDAD' ? 3 : 2), 0),
});

const COINCIDENCIA_DERMATOLOGIA = {
  tipo: 'ESPECIALIDAD',
  etiqueta: 'DERMATOLOGIA',
  texto: 'Se especializa en Dermatología',
};
const COINCIDENCIA_RAYOS_X = {
  tipo: 'SERVICIO',
  etiqueta: 'IMAGENES',
  servicio: { id: 'f1b7d3a9-5c2e-4a68-9d04-7e3a1c5b8f20', nombre: 'Rayos X' },
  texto: 'Ofrece el servicio Rayos X',
};

/** Veterinarios activos de Patitas Felices (solo `id` y `nombre`), por nombre. */
const VETERINARIOS_PUBLICOS = [
  { id: IDS.vet2Patitas, nombre: 'Dr. Carlos Ramírez' },
  { id: IDS.vet1Patitas, nombre: 'Dra. Lucía Fernández' },
];

// --- Veterinarios (equipo de la clínica) --------------------------------------------------------

/** Veterinario tal como lo devuelve `/veterinarios` (nunca incluye la contraseña). */
const crearVeterinarioEjemplo = (cambios = {}) => ({
  id: IDS.vet1Patitas,
  nombre: 'Dra. Lucía Fernández',
  email: 'vet1.patitas@vetsaas.test',
  telefono: null,
  rol: ROLES.VETERINARIO,
  clinicaId: IDS.clinicaPatitas,
  activo: true,
  createdAt: ISO_CREACION,
  updatedAt: ISO_CREACION,
  ...cambios,
});

const VETERINARIO_LUCIA = crearVeterinarioEjemplo();

const VETERINARIO_CARLOS = crearVeterinarioEjemplo({
  id: IDS.vet2Patitas,
  nombre: 'Dr. Carlos Ramírez',
  email: 'vet2.patitas@vetsaas.test',
});

// Veterinario que se da de alta en los ejemplos de POST (el seed no lo trae, así que no choca con nada).
const VETERINARIO_NUEVO = crearVeterinarioEjemplo({
  id: IDS.vetNuevo,
  nombre: 'Dr. Andrés Paredes',
  email: 'vet3.patitas@vetsaas.test',
  telefono: '+51 987 654 321',
  createdAt: '2026-11-18T11:20:00.000Z',
  updatedAt: '2026-11-18T11:20:00.000Z',
});

// --- Historia clínica ----------------------------------------------------------------------------

/**
 * Historia clínica con los 8 campos del serializador. `editableHasta` se calcula con la misma función
 * que usa la API (createdAt + la ventana de edición), así que no se desincroniza.
 */
function crearHistoriaEjemplo(cambios = {}) {
  const historia = {
    id: IDS.historia,
    citaId: IDS.cita,
    diagnostico: 'Otitis externa leve en el oído derecho',
    receta: 'Limpieza ótica cada 12 horas durante 7 días. Gotas óticas: 3 gotas cada 12 horas.',
    observaciones: 'Control en 10 días. Evitar baños hasta entonces.',
    createdAt: '2026-11-24T15:20:00.000Z',
    updatedAt: '2026-11-24T15:20:00.000Z',
    ...cambios,
  };
  return { ...historia, editableHasta: editableHasta(historia) };
}

/** Historia de la consulta de Firulais (la cita de `CITA_PENDIENTE`, ya atendida). */
const HISTORIA_FIRULAIS = crearHistoriaEjemplo();

/** Entrada del historial: la historia más el resumen de su cita. */
const ENTRADA_HISTORIAL_RECIENTE = {
  ...HISTORIA_FIRULAIS,
  cita: {
    id: IDS.cita,
    fechaHora: '2026-11-24T15:00:00.000Z',
    estado: ESTADO_CITA.COMPLETADA,
    clinica: { id: IDS.clinicaPatitas, nombre: 'Veterinaria Patitas Felices' },
    servicio: { id: IDS.servicioConsulta, nombre: 'Consulta general', nombreIcono: 'Stethoscope' },
    veterinario: { id: IDS.vet1Patitas, nombre: 'Dra. Lucía Fernández' },
  },
};

/** Una consulta anterior de la misma mascota (el historial va de la más reciente a la más antigua). */
const ENTRADA_HISTORIAL_ANTERIOR = {
  ...crearHistoriaEjemplo({
    id: IDS.historiaAnterior,
    citaId: IDS.citaCompletada,
    diagnostico: 'Vacunación anual al día, sin hallazgos',
    receta: null,
    observaciones: 'Próxima dosis en 12 meses',
    createdAt: '2026-10-20T14:25:00.000Z',
    updatedAt: '2026-10-20T14:25:00.000Z',
  }),
  cita: {
    id: IDS.citaCompletada,
    fechaHora: '2026-10-20T14:00:00.000Z',
    estado: ESTADO_CITA.COMPLETADA,
    clinica: { id: IDS.clinicaPatitas, nombre: 'Veterinaria Patitas Felices' },
    servicio: { id: IDS.servicioVacunacion, nombre: 'Vacunación', nombreIcono: 'Syringe' },
    veterinario: { id: IDS.vet1Patitas, nombre: 'Dra. Lucía Fernández' },
  },
};

// --- Chatbot (asistente de preguntas frecuentes) -----------------------------------------------------
//
// Son respuestas REALES del motor (src/modules/chatbot) para el cliente María Quispe en la página de
// Patitas Felices; el contrato (docs.contrato.test.js) valida su FORMA contra RespuestaChatbot.

const CLINICA_CHAT_PATITAS = { slug: 'patitas-felices', nombre: 'Veterinaria Patitas Felices' };

const RESPUESTA_CHAT_BIENVENIDA = {
  intencion: 'bienvenida',
  texto: '¡Hola! Soy el asistente virtual de Veterinaria Patitas Felices. Puedo resolver tus dudas sobre citas, servicios y tu cuenta.',
  sugerencias: ['¿Qué servicios ofrecen?', '¿Cómo reservo una cita?', '¿Cuál es mi próxima cita?', '¿Dónde están ubicados?'],
  acciones: [],
  clinica: CLINICA_CHAT_PATITAS,
};

const RESPUESTA_CHAT_SERVICIOS = {
  intencion: 'servicios_clinica',
  texto: 'Servicios de Veterinaria Patitas Felices:\n• Consulta general — 30 min — S/ 60.00\n• Vacunación — 20 min — S/ 45.00',
  sugerencias: ['¿Cómo reservo una cita?'],
  acciones: [{ etiqueta: 'Reservar una cita', ruta: '/c/patitas-felices/reservar' }],
  clinica: CLINICA_CHAT_PATITAS,
};

const RESPUESTA_CHAT_CONSEJO_MEDICO = {
  intencion: 'consejo_medico',
  texto:
    'No puedo dar diagnósticos ni indicar medicamentos ni dosis: solo un veterinario puede evaluar a tu mascota. ' +
    'Reserva una cita para que un veterinario la revise.',
  sugerencias: ['¿Cómo reservo una cita?'],
  acciones: [{ etiqueta: 'Reservar una cita', ruta: '/c/patitas-felices/reservar' }],
  clinica: CLINICA_CHAT_PATITAS,
};

module.exports = {
  IDS,
  RESPUESTA_CHAT_BIENVENIDA,
  RESPUESTA_CHAT_SERVICIOS,
  RESPUESTA_CHAT_CONSEJO_MEDICO,
  VETERINARIO_LUCIA,
  VETERINARIO_CARLOS,
  VETERINARIO_NUEVO,
  crearHistoriaEjemplo,
  HISTORIA_FIRULAIS,
  ENTRADA_HISTORIAL_RECIENTE,
  ENTRADA_HISTORIAL_ANTERIOR,
  MASCOTA_FIRULAIS,
  MASCOTA_LUNA,
  CLINICA_PATITAS,
  CLINICA_WASI,
  CLINICA_AREQUIPA,
  USUARIO_ADMIN_AREQUIPA,
  LOGO_ARCHIVO_URL_PATITAS,
  aClinicaPublica,
  aClinicaCercana,
  ESPECIALIDADES_PATITAS,
  ESPECIALIDADES_WASI,
  aClinicaMia,
  aClinicaFicha,
  aClinicaBusqueda,
  COINCIDENCIA_DERMATOLOGIA,
  COINCIDENCIA_RAYOS_X,
  VETERINARIOS_PUBLICOS,
  PASSWORD_SEED,
  CREDENCIALES_SEED,
  LINK_REUNION_EJEMPLO,
  tokenEjemplo,
  CLINICA_DE_USUARIO,
  USUARIO_ADMIN,
  USUARIO_CLIENTE,
  USUARIO_VETERINARIO,
  USUARIO_SUPER_ADMIN,
  AUTH_ADMIN,
  AUTH_CLIENTE,
  SERVICIO_CONSULTA,
  SERVICIO_VACUNACION,
  SERVICIO_NUEVO,
  aServicioPublico,
  crearCitaEjemplo,
  CITA_PENDIENTE,
  CITA_CONFIRMADA,
  CITA_CANCELADA,
  CITA_PROGRAMADA_POR_CLINICA,
  CITA_RECHAZADA,
  SOLICITUD_EJEMPLO,
  RESUMEN_SOLICITUDES_EJEMPLO,
  PACIENTE_EJEMPLO,
  PACIENTE_ENCONTRADO_EJEMPLO,
  CITA_VIRTUAL_PARA_CLIENTE,
  CITA_VIRTUAL_PARA_PERSONAL,
  CITA_VIRTUAL_EN_CURSO,
};
