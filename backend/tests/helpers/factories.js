'use strict';

/**
 * Fábricas de datos de prueba. Todas reciben el `db` (el fake de Prisma, p. ej.
 * require('../../src/config/prisma') bajo jest.mock) y un objeto `over` con los campos a
 * sobrescribir; insertan con db.$insert y devuelven una COPIA de la fila creada (con `password`
 * hasheado en los usuarios; usa PASSWORD para iniciar sesión).
 *
 * Los defaults generan valores únicos (contador) para no chocar con las restricciones de unicidad.
 */

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { CLAVES_ETIQUETAS } = require('../../src/constants/etiquetas');

const PASSWORD = 'Demo1234';
// bcrypt con coste 4 (el mínimo) y calculado UNA sola vez: las fixtures no frenan la suite.
const HASH_DEMO = bcrypt.hashSync(PASSWORD, 4);

const ROLES_CON_CLINICA = ['ADMIN_CLINICA', 'VETERINARIO'];
const MS_MIN = 60 * 1000;

let secuencia = 0;
const siguiente = () => {
  secuencia += 1;
  return secuencia;
};

/** Clínica ACTIVA con los defaults del schema (colores, estado). Para suspenderla: { estado: 'SUSPENDIDA' }. */
function crearClinica(db, over = {}) {
  const n = siguiente();
  return db.$insert('clinica', {
    nombre: `Clínica ${n}`,
    slug: `clinica-${n}`,
    direccion: `Av. Principal ${n}00, Lima`,
    telefono: null,
    latitud: -12.1219,
    longitud: -77.0297,
    ...over,
  });
}

/** Clínica ACTIVA en unas coordenadas concretas (atajo de crearClinica para las búsquedas por cercanía). */
function crearClinicaEn(db, lat, lng, over = {}) {
  return crearClinica(db, { latitud: lat, longitud: lng, ...over });
}

/**
 * Usuario del rol dado. ADMIN_CLINICA y VETERINARIO exigen `clinicaId` en `over` (puede ser null
 * explícito para probar el caso sin clínica); SUPER_ADMIN y CLIENTE son globales (clinicaId null).
 * Email por defecto: `<rol>.<n>@vet.test`; contraseña por defecto: PASSWORD ('Demo1234').
 */
function crearUsuario(db, rol, over = {}) {
  if (ROLES_CON_CLINICA.includes(rol) && !('clinicaId' in over)) {
    throw new Error(`crearUsuario: ${rol} requiere clinicaId en "over" (pásalo, o null para probar el caso sin clínica)`);
  }
  const n = siguiente();
  return db.$insert('usuario', {
    clinicaId: null,
    nombre: `${rol} ${n}`,
    email: `${rol.toLowerCase()}.${n}@vet.test`,
    password: HASH_DEMO,
    telefono: null,
    rol,
    ...over,
  });
}

/** Servicio de la clínica: 30 min, S/ 60, icono Stethoscope, activo. */
function crearServicio(db, clinicaId, over = {}) {
  const n = siguiente();
  return db.$insert('servicio', {
    clinicaId,
    nombre: `Servicio ${n}`,
    descripcion: null,
    nombreIcono: 'Stethoscope',
    duracionMin: 30,
    precio: 60,
    ...over,
  });
}

/** Mascota del usuario (perro por defecto). */
function crearMascota(db, usuarioId, over = {}) {
  const n = siguiente();
  return db.$insert('mascota', {
    usuarioId,
    nombre: `Mascota ${n}`,
    especie: 'Perro',
    raza: null,
    fechaNacimiento: null,
    ...over,
  });
}

/**
 * Especialidad de la clínica. Sin `etiqueta` en `over` recorre el catálogo (constants/etiquetas.js)
 * según un contador, así varias llamadas sobre la misma clínica no chocan con @@unique([clinicaId, etiqueta]).
 */
function crearClinicaEspecialidad(db, clinicaId, over = {}) {
  const n = siguiente();
  return db.$insert('clinicaEspecialidad', {
    clinicaId,
    etiqueta: CLAVES_ETIQUETAS[n % CLAVES_ETIQUETAS.length],
    ...over,
  });
}

/** Cabecera real de un PNG (firma + IHDR parcial): basta para probar la detección por magic bytes. */
const PNG_MINIMO = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

/**
 * Archivo binario (logo) en la tabla `archivos`. Por defecto un PNG mínimo con clave
 * `logos/<uuid>.png` y `tamano` igual a la longitud de `contenido` (se recalcula si pasas solo `contenido`).
 */
function crearArchivo(db, over = {}) {
  const contenido = over.contenido ?? PNG_MINIMO;
  return db.$insert('archivo', {
    clave: `logos/${crypto.randomUUID()}.png`,
    mime: 'image/png',
    tamano: contenido.length,
    ...over,
    contenido,
  });
}

/**
 * Cita directa en la BD (sin pasar por la API). `fechaHora` admite Date o ISO; fechaFin se calcula
 * como fechaHora + duracionMin (30 por defecto). `linkReunion` es null por defecto (también en
 * VIRTUAL: pásalo explícito si lo necesitas). Cualquier otro campo (motivo, motivoCancelacion,
 * iniciadaEn, fechaFin para forzarla...) se pasa tal cual.
 */
function crearCita(
  db,
  {
    clinicaId,
    servicioId,
    veterinarioId,
    mascotaId,
    fechaHora,
    duracionMin = 30,
    modalidad = 'PRESENCIAL',
    estado = 'PENDIENTE',
    linkReunion = null,
    ...resto
  }
) {
  const inicio = new Date(fechaHora);
  if (Number.isNaN(inicio.getTime())) throw new Error(`crearCita: fechaHora inválida (${String(fechaHora)})`);
  return db.$insert('cita', {
    clinicaId,
    servicioId,
    veterinarioId,
    mascotaId,
    fechaHora: inicio,
    fechaFin: new Date(inicio.getTime() + duracionMin * MS_MIN),
    modalidad,
    estado,
    linkReunion,
    ...resto,
  });
}

/** Historia clínica de la cita (una por cita). receta y observaciones null por defecto; `over` pisa. */
function crearHistoria(db, citaId, over = {}) {
  return db.$insert('historiaClinica', {
    citaId,
    diagnostico: 'Diagnóstico de prueba',
    receta: null,
    observaciones: null,
    ...over,
  });
}

/** Producto activo de una clínica (S/ 25, stock 10, categoría OTRO). */
function crearProducto(db, clinicaId, over = {}) {
  const n = siguiente();
  return db.$insert('producto', {
    clinicaId,
    nombre: `Producto ${n}`,
    descripcion: null,
    precio: 25,
    stock: 10,
    categoria: 'OTRO',
    ...over,
  });
}

/**
 * Pedido PENDIENTE con sus ítems, directo en la BD. `items` = [{ producto, cantidad }] (el producto es la fila de
 * crearProducto); copia precio y nombre como la API y calcula el total en céntimos. Devuelve { ...pedido, items }.
 */
function crearPedido(db, clinicaId, clienteId, items = [], over = {}) {
  const total = items.reduce((acc, { producto, cantidad }) => acc + Math.round(Number(producto.precio) * 100) * cantidad, 0) / 100;
  const pedido = db.$insert('pedido', { clinicaId, clienteId, total, ...over });
  const filas = items.map(({ producto, cantidad }) =>
    db.$insert('pedidoItem', {
      pedidoId: pedido.id,
      productoId: producto.id,
      cantidad,
      precioUnitario: Number(producto.precio),
      nombreProducto: producto.nombre,
    })
  );
  return { ...pedido, items: filas };
}

/** Mascota en adopción DISPONIBLE (perro macho mediano de 12 meses). */
function crearMascotaAdopcion(db, clinicaId, over = {}) {
  const n = siguiente();
  return db.$insert('mascotaAdopcion', {
    clinicaId,
    nombre: `Adoptable ${n}`,
    especie: 'PERRO',
    raza: null,
    sexo: 'MACHO',
    edadMeses: 12,
    tamano: 'MEDIANO',
    descripcion: 'Cariñoso y juguetón, busca un hogar.',
    ...over,
  });
}

/** Foto de una mascota en adopción. Con `archivo: true` crea también la fila de `archivos` (clave adopciones/<uuid>.png). */
function crearFotoAdopcion(db, mascotaAdopcionId, over = {}) {
  const { archivo = false, ...resto } = over;
  const clave = resto.clave ?? `adopciones/${crypto.randomUUID()}.png`;
  if (archivo) crearArchivo(db, { clave });
  return db.$insert('fotoAdopcion', { mascotaAdopcionId, orden: 0, ...resto, clave });
}

/** Solicitud de adopción PENDIENTE de un cliente. */
function crearSolicitudAdopcion(db, mascotaAdopcionId, clienteId, over = {}) {
  return db.$insert('solicitudAdopcion', {
    mascotaAdopcionId,
    clienteId,
    mensaje: 'Tengo jardín y mucho tiempo para dedicarle.',
    ...over,
  });
}

/** Clínica favorita de un cliente. */
function crearFavoritoClinica(db, clienteId, clinicaId, over = {}) {
  return db.$insert('favoritoClinica', { clienteId, clinicaId, ...over });
}

/**
 * Bloque de horario de un veterinario. Semana tipo: { diaSemana, inicioMin, finMin }; excepción: { fecha: 'YYYY-MM-DD', inicioMin, finMin }
 * o { fecha, libre: true }. Las horas son minutos desde la medianoche local (Lima).
 */
function crearHorario(db, clinicaId, veterinarioId, over = {}) {
  const { fecha, ...resto } = over;
  const datos = { clinicaId, veterinarioId, ...resto };
  if (fecha) datos.fecha = new Date(`${fecha}T00:00:00.000Z`);
  return db.$insert('horarioVeterinario', datos);
}

/** Recomendación por especie de una clínica (activa por defecto). */
function crearRecomendacion(db, clinicaId, autorId, over = {}) {
  return db.$insert('recomendacion', {
    clinicaId,
    autorId,
    especie: 'PERRO',
    categoria: 'CUIDADO',
    titulo: 'Paseos diarios',
    contenido: 'Un perro adulto necesita al menos dos paseos al día para gastar energía.',
    ...over,
  });
}

/** Ficha informativa de una clínica (los cinco campos, con valores de ejemplo salvo que se sobrescriban). */
function crearFichaInformativa(db, clinicaId, over = {}) {
  return db.$insert('fichaInformativa', {
    clinicaId,
    descripcion: 'Clínica familiar con más de diez años de experiencia.',
    sitioWeb: 'https://clinica.example.pe',
    facebook: null,
    instagram: null,
    horarioTexto: 'Lunes a sábado de 9:00 a 19:00',
    ...over,
  });
}

/** Banner del inicio (activo, estilo PRIMARIO y orden 0 por defecto). */
function crearBanner(db, over = {}) {
  const n = siguiente();
  return db.$insert('banner', { titulo: `Banner ${n}`, ...over });
}

/** Clínica fijada a mano en el inicio, en la posición `orden`. */
function crearClinicaDestacada(db, clinicaId, orden = 0) {
  return db.$insert('clinicaDestacada', { clinicaId, orden });
}

/** Reseña de un cliente sobre una cita (la cita debe existir; la clínica es la de la cita). */
function crearResena(db, { clinicaId, clienteId, citaId, calificacion = 5, ...resto }) {
  return db.$insert('resena', { clinicaId, clienteId, citaId, calificacion, ...resto });
}

/** Invitación vigente (vence en 7 días); devuelve la fila y el token en claro del que sale su hash. */
function crearInvitacion(db, creadaPorId, over = {}) {
  const { hashToken, nuevoToken } = require('../../src/modules/plataforma/plataforma.rules');
  const n = siguiente();
  const token = over.token ?? nuevoToken();
  const { token: _omitido, ...resto } = over;
  const fila = db.$insert('invitacion', {
    nombre: `Invitada ${n}`,
    email: `invitada${n}@vet.test`,
    rol: 'EDITOR_CONTENIDO',
    tokenHash: hashToken(token),
    expiraEn: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    creadaPorId,
    ...resto,
  });
  return { fila, token };
}

module.exports = {
  PASSWORD,
  HASH_DEMO,
  crearClinica,
  crearClinicaEn,
  crearUsuario,
  crearServicio,
  crearMascota,
  crearClinicaEspecialidad,
  crearArchivo,
  PNG_MINIMO,
  crearCita,
  crearHistoria,
  crearProducto,
  crearPedido,
  crearMascotaAdopcion,
  crearFotoAdopcion,
  crearSolicitudAdopcion,
  crearFavoritoClinica,
  crearHorario,
  crearRecomendacion,
  crearFichaInformativa,
  crearBanner,
  crearClinicaDestacada,
  crearResena,
  crearInvitacion,
};
