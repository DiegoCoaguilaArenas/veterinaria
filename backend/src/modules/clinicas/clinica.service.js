'use strict';

const bcrypt = require('bcryptjs');
const prisma = require('../../config/prisma');
const { logger } = require('../../config/logger');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { paginar, metaPaginacion } = require('../../utils/paginacion');
const { obtenerAlmacen } = require('../../storage');
const { ROLES } = require('../../constants/roles');
const { ESTADO_CLINICA } = require('../../constants/estados');
const { USUARIO_SELECT, serializeUsuario } = require('../auth/auth.service');
const {
  SLUG_RE,
  SLUGS_RESERVADOS,
  LIMITE_CERCANAS,
  detectarTipoImagen,
  logoArchivoUrl,
  slugificar,
  haversineKm,
  redondear2,
  cajaBusqueda,
} = require('./clinica.rules');
const {
  interpretarNecesidad,
  describirEtiquetas,
  construirCoincidencias,
  calcularRelevancia,
  compararResultados,
  catalogoPublico,
  ordenarClaves,
  diferenciaEspecialidades,
} = require('./busqueda.rules');

// Reglas del módulo:
//  - Clinica es el tenant raíz: se busca por su propio id / slug, nunca con clinicaId.
//  - Las funciones del personal (obtenerMia, actualizarMarca) reciben `tenantId` (del JWT) como
//    PRIMER parámetro y llaman a assertTenant. Las de SUPER_ADMIN operan de forma global y no
//    reciben tenant.
//  - Las rutas públicas solo ven clínicas ACTIVAS: una suspendida o inexistente responde 404.

const BCRYPT_COST = 10;
const CAMPOS_MARCA = ['nombre', 'direccion', 'telefono', 'logoUrl', 'colorPrimario', 'colorSecundario', 'plantilla'];
const CARPETA_LOGOS = 'logos';

// Campos que se exponen en el catálogo público (sin estado, coordenadas ni fechas). `logoClave` se lee solo para
// construir `logoArchivoUrl`: los serializadores nunca la devuelven.
const SELECT_PUBLICA = {
  id: true,
  nombre: true,
  slug: true,
  direccion: true,
  telefono: true,
  logoUrl: true,
  logoClave: true,
  plantilla: true,
  colorPrimario: true,
  colorSecundario: true,
};
const SELECT_CERCANA = { ...SELECT_PUBLICA, latitud: true, longitud: true };

// --- Serializadores (Decimal -> Number) ------------------------------------------------------

function serializeClinica(clinica) {
  return {
    id: clinica.id,
    nombre: clinica.nombre,
    slug: clinica.slug,
    direccion: clinica.direccion,
    telefono: clinica.telefono,
    latitud: Number(clinica.latitud),
    longitud: Number(clinica.longitud),
    logoUrl: clinica.logoUrl,
    logoArchivoUrl: logoArchivoUrl(clinica.id, clinica.logoClave),
    plantilla: clinica.plantilla,
    colorPrimario: clinica.colorPrimario,
    colorSecundario: clinica.colorSecundario,
    estado: clinica.estado,
    createdAt: clinica.createdAt,
    updatedAt: clinica.updatedAt,
  };
}

function serializeClinicaPublica(clinica) {
  return {
    id: clinica.id,
    nombre: clinica.nombre,
    slug: clinica.slug,
    direccion: clinica.direccion,
    telefono: clinica.telefono,
    logoUrl: clinica.logoUrl,
    logoArchivoUrl: logoArchivoUrl(clinica.id, clinica.logoClave),
    plantilla: clinica.plantilla,
    colorPrimario: clinica.colorPrimario,
    colorSecundario: clinica.colorSecundario,
  };
}

function serializeClinicaCercana(clinica, distanciaKm) {
  return {
    ...serializeClinicaPublica(clinica),
    latitud: Number(clinica.latitud),
    longitud: Number(clinica.longitud),
    distanciaKm: redondear2(distanciaKm),
  };
}

// --- Errores --------------------------------------------------------------------------------

const noEncontrada = () => new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');
const slugDuplicado = () => new AppError(409, 'SLUG_DUPLICADO', 'Ya existe una clínica con ese slug');
const emailDuplicado = () => new AppError(409, 'EMAIL_DUPLICADO', 'Ya existe una cuenta con ese correo');
const logoNoEncontrado = () => new AppError(404, 'LOGO_NO_ENCONTRADO', 'La clínica no tiene un logo disponible');

/**
 * Borra un archivo del almacenamiento SIN bloquear ni romper la operación que lo pide: la fila de la clínica ya
 * quedó actualizada y un archivo huérfano es un residuo inofensivo; el error solo se registra.
 */
async function eliminarArchivoSinFallar(clave) {
  try {
    await obtenerAlmacen().eliminar(clave);
  } catch (error) {
    logger.error({ err: error, clave }, 'No se pudo eliminar el archivo del almacenamiento');
  }
}

/**
 * Claves de las especialidades de una clínica, en el orden del catálogo. `cliente` es prisma o el `tx` de una
 * transacción. Se filtra siempre por clinicaId: no hay forma de leer las de otra clínica.
 */
async function especialidadesDe(cliente, clinicaId) {
  const filas = await cliente.clinicaEspecialidad.findMany({ where: { clinicaId }, select: { etiqueta: true } });
  return ordenarClaves(filas.map((fila) => fila.etiqueta));
}

// Candado por clínica: dos PUT simultáneos de especialidades se serializan (sin él, ambos podrían crear
// la misma etiqueta y el segundo chocaría con @@unique([clinicaId, etiqueta])). Igual que el de las citas.
const bloquearClinica = (tx, clinicaId) =>
  tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${clinicaId}, 0))`;

// --- Públicas -------------------------------------------------------------------------------

async function obtenerPorSlug(slug) {
  const clinica = await prisma.clinica.findFirst({
    where: { slug, estado: ESTADO_CLINICA.ACTIVA },
    select: SELECT_PUBLICA,
  });
  if (!clinica) throw noEncontrada();
  return { ...serializeClinicaPublica(clinica), especialidades: await especialidadesDe(prisma, clinica.id) };
}

/** Veterinarios activos de una clínica ACTIVA (para elegir con quién reservar). */
async function listarVeterinarios(clinicaId) {
  assertTenant(clinicaId);
  const clinica = await prisma.clinica.findFirst({
    where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA },
    select: { id: true },
  });
  if (!clinica) throw noEncontrada();

  return prisma.usuario.findMany({
    where: { clinicaId, rol: ROLES.VETERINARIO, activo: true },
    select: { id: true, nombre: true },
    orderBy: { nombre: 'asc' },
  });
}

/**
 * Binario del logo SUBIDO de una clínica ACTIVA: { contenido, mime }. 404 LOGO_NO_ENCONTRADO si la clínica no
 * existe, está suspendida, no tiene logo subido o el archivo ya no está en el almacenamiento (el logo por URL
 * externa no se sirve desde aquí).
 */
async function obtenerLogo(clinicaId) {
  assertTenant(clinicaId);
  const clinica = await prisma.clinica.findFirst({
    where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA },
    select: { logoClave: true },
  });
  if (!clinica || !clinica.logoClave) throw logoNoEncontrado();
  const archivo = await obtenerAlmacen().leer(clinica.logoClave);
  if (!archivo) throw logoNoEncontrado();
  return archivo;
}

/**
 * Clínicas ACTIVAS dentro de `radioKm` de (lat, lng), de la más cercana a la más lejana.
 * La BD solo filtra por una caja (usa el índice estado/latitud/longitud); la distancia real
 * (Haversine) se calcula en JS. El filtro por icono va ANTES del límite para que un resultado
 * lejano con ese servicio no quede fuera por culpa de otras clínicas cercanas sin él.
 * Devuelve { data, meta }.
 */
async function buscarCercanas({ lat, lng, radioKm, icono }) {
  const candidatas = await prisma.clinica.findMany({
    where: { estado: ESTADO_CLINICA.ACTIVA, ...cajaBusqueda(lat, lng, radioKm) },
    select: SELECT_CERCANA,
  });

  let enRadio = candidatas
    .map((clinica) => ({
      clinica,
      distancia: haversineKm(lat, lng, Number(clinica.latitud), Number(clinica.longitud)),
    }))
    .filter(({ distancia }) => distancia <= radioKm);

  if (icono && enRadio.length > 0) {
    const servicios = await prisma.servicio.findMany({
      where: { clinicaId: { in: enRadio.map(({ clinica }) => clinica.id) }, activo: true, nombreIcono: icono },
      select: { clinicaId: true },
    });
    const conIcono = new Set(servicios.map((s) => s.clinicaId));
    enRadio = enRadio.filter(({ clinica }) => conIcono.has(clinica.id));
  }

  enRadio.sort((a, b) => a.distancia - b.distancia || a.clinica.nombre.localeCompare(b.clinica.nombre, 'es'));

  const data = enRadio
    .slice(0, LIMITE_CERCANAS)
    .map(({ clinica, distancia }) => serializeClinicaCercana(clinica, distancia));
  return { data, meta: { total: data.length, radioKm, limite: LIMITE_CERCANAS } };
}

/** Catálogo de etiquetas para los chips del buscador: { clave, nombre, icono } (sin el diccionario interno). */
function listarEtiquetas() {
  return catalogoPublico();
}

/**
 * Búsqueda «por necesidad». Interpreta `q` (texto libre) y/o las etiquetas elegidas, y devuelve las clínicas
 * ACTIVAS que se especializan en ellas u ofrecen un servicio activo que encaja, con el motivo de cada
 * coincidencia. Con lat/lng solo considera las clínicas dentro del radio (caja + Haversine, como /cercanas) y
 * calcula `distanciaKm`; sin ellas recorre todas las activas y `distanciaKm` es null.
 *
 * El cruce se hace en JS con consultas simples (in / equals): no depende de contains/some/skip/take.
 * Nunca devuelve el texto del usuario. Sin etiquetas interpretadas ni elegidas: 200 con data [] y
 * meta.sinInterpretacion true. Devuelve { data, meta }.
 */
async function buscarPorNecesidad({ q, etiquetas = [], lat, lng, radioKm }) {
  const buscadas = interpretarNecesidad(q, etiquetas);
  const meta = (total) => ({
    total,
    limite: LIMITE_CERCANAS,
    interpretacion: describirEtiquetas(buscadas),
    sinInterpretacion: buscadas.length === 0,
  });
  if (buscadas.length === 0) return { data: [], meta: meta(0) };

  const conUbicacion = lat !== undefined;
  const candidatas = await prisma.clinica.findMany({
    where: { estado: ESTADO_CLINICA.ACTIVA, ...(conUbicacion ? cajaBusqueda(lat, lng, radioKm) : {}) },
    select: SELECT_CERCANA,
  });

  const enRadio = candidatas
    .map((clinica) => ({
      clinica,
      distancia: conUbicacion ? haversineKm(lat, lng, Number(clinica.latitud), Number(clinica.longitud)) : null,
    }))
    .filter(({ distancia }) => distancia === null || distancia <= radioKm);
  if (enRadio.length === 0) return { data: [], meta: meta(0) };

  const ids = enRadio.map(({ clinica }) => clinica.id);
  const [especialidades, servicios] = await Promise.all([
    prisma.clinicaEspecialidad.findMany({
      where: { clinicaId: { in: ids }, etiqueta: { in: buscadas } },
      select: { clinicaId: true, etiqueta: true },
    }),
    prisma.servicio.findMany({
      where: { clinicaId: { in: ids }, activo: true },
      select: { id: true, clinicaId: true, nombre: true, etiqueta: true },
    }),
  ]);

  const agrupar = (filas) => {
    const porClinica = new Map();
    for (const fila of filas) {
      if (!porClinica.has(fila.clinicaId)) porClinica.set(fila.clinicaId, []);
      porClinica.get(fila.clinicaId).push(fila);
    }
    return porClinica;
  };
  const especialidadesDeClinica = agrupar(especialidades);
  const serviciosDeClinica = agrupar(servicios);

  const resultados = [];
  for (const { clinica, distancia } of enRadio) {
    const coincidencias = construirCoincidencias(
      buscadas,
      (especialidadesDeClinica.get(clinica.id) ?? []).map((e) => e.etiqueta),
      serviciosDeClinica.get(clinica.id) ?? []
    );
    if (coincidencias.length === 0) continue;
    resultados.push({
      ...serializeClinicaPublica(clinica),
      distanciaKm: distancia === null ? null : redondear2(distancia),
      coincidencias,
      relevancia: calcularRelevancia(coincidencias),
    });
  }

  const data = resultados.sort(compararResultados).slice(0, LIMITE_CERCANAS);
  return { data, meta: meta(data.length) };
}

// --- Personal de la clínica -----------------------------------------------------------------

/** Clínica completa por id (compartida por obtenerMia y cambiarEstado). */
async function buscarPorId(id) {
  const clinica = await prisma.clinica.findFirst({ where: { id } });
  if (!clinica) throw noEncontrada();
  return serializeClinica(clinica);
}

/** Mi clínica completa + las claves de mis especialidades. */
async function obtenerMia(tenantId) {
  assertTenant(tenantId);
  const clinica = await buscarPorId(tenantId);
  return { ...clinica, especialidades: await especialidadesDe(prisma, tenantId) };
}

/**
 * PUT parcial: solo cambia lo enviado; `null` borra telefono y logoUrl. El logo por URL y el subido son
 * excluyentes: un `logoUrl` no nulo borra el logo subido (clave y archivo).
 */
async function actualizarMarca(tenantId, datos) {
  assertTenant(tenantId);
  const cambios = {};
  for (const campo of CAMPOS_MARCA) {
    if (datos[campo] !== undefined) cambios[campo] = datos[campo];
  }
  if (Object.keys(cambios).length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
      { campo: 'body', mensaje: 'Indica al menos un campo a modificar' },
    ]);
  }

  let claveSubida = null;
  if (typeof datos.logoUrl === 'string') {
    const actual = await prisma.clinica.findFirst({ where: { id: tenantId }, select: { logoClave: true } });
    if (!actual) throw noEncontrada();
    claveSubida = actual.logoClave;
    cambios.logoClave = null;
  }

  const { count } = await prisma.clinica.updateMany({ where: { id: tenantId }, data: cambios });
  if (count === 0) throw noEncontrada();
  if (claveSubida) await eliminarArchivoSinFallar(claveSubida);
  return obtenerMia(tenantId);
}

/**
 * Sube (o reemplaza) el logo de MI clínica. Valida el tipo por los bytes del archivo (PNG/JPEG/WebP; 415 si no),
 * guarda el nuevo, actualiza la clínica (`logoClave` nueva y `logoUrl` a null: son excluyentes) y solo
 * entonces borra el anterior, sin bloquear la respuesta si ese borrado falla. Devuelve la clínica (ClinicaMia).
 * `tamano` llega del controlador por contrato; el límite de tamaño ya lo aplicó el middleware de subida.
 */
async function subirLogo(tenantId, { contenido }) {
  assertTenant(tenantId);
  const tipo = detectarTipoImagen(contenido);
  if (!tipo) {
    throw new AppError(415, 'TIPO_ARCHIVO_NO_PERMITIDO', 'Solo se admiten imágenes PNG, JPEG o WebP');
  }
  const actual = await prisma.clinica.findFirst({ where: { id: tenantId }, select: { logoClave: true } });
  if (!actual) throw noEncontrada();

  const almacen = obtenerAlmacen();
  const claveNueva = await almacen.guardar({ contenido, mime: tipo.mime, carpeta: CARPETA_LOGOS });
  let actualizadas;
  try {
    ({ count: actualizadas } = await prisma.clinica.updateMany({
      where: { id: tenantId },
      data: { logoClave: claveNueva, logoUrl: null },
    }));
  } catch (error) {
    await eliminarArchivoSinFallar(claveNueva); // la BD no cambió: no dejar el archivo nuevo huérfano
    throw error;
  }
  if (actualizadas === 0) {
    await eliminarArchivoSinFallar(claveNueva);
    throw noEncontrada();
  }

  if (actual.logoClave) await eliminarArchivoSinFallar(actual.logoClave);
  return obtenerMia(tenantId);
}

/** Quita el logo SUBIDO de MI clínica (borra la clave y el archivo). Idempotente: sin logo responde igual. */
async function eliminarLogo(tenantId) {
  assertTenant(tenantId);
  const actual = await prisma.clinica.findFirst({ where: { id: tenantId }, select: { logoClave: true } });
  if (!actual) throw noEncontrada();
  if (actual.logoClave) {
    await prisma.clinica.updateMany({ where: { id: tenantId }, data: { logoClave: null } });
    await eliminarArchivoSinFallar(actual.logoClave);
  }
  return obtenerMia(tenantId);
}

/**
 * Reemplaza el conjunto de especialidades de MI clínica (máx. 5; vacío las quita todas). En una transacción:
 * borra las que sobran y crea las nuevas (sin upsert ni createMany). Devuelve las claves resultantes, en el
 * orden del catálogo. Todo va acotado por el clinicaId del token.
 */
async function actualizarEspecialidades(tenantId, etiquetas) {
  assertTenant(tenantId);
  return prisma.$transaction(async (tx) => {
    await bloquearClinica(tx, tenantId);
    const actuales = await especialidadesDe(tx, tenantId);
    const { sobran, nuevas } = diferenciaEspecialidades(actuales, etiquetas);

    if (sobran.length > 0) {
      await tx.clinicaEspecialidad.deleteMany({ where: { clinicaId: tenantId, etiqueta: { in: sobran } } });
    }
    for (const etiqueta of nuevas) {
      await tx.clinicaEspecialidad.create({ data: { clinicaId: tenantId, etiqueta } });
    }
    return especialidadesDe(tx, tenantId);
  });
}

// --- SUPER_ADMIN ----------------------------------------------------------------------------

/** GET /public/clinicas — clínicas ACTIVAS, paginadas y por nombre (para el inicio y el directorio). */
async function listarPublicas({ pagina, limite }) {
  const where = { estado: ESTADO_CLINICA.ACTIVA };
  const [total, clinicas] = await Promise.all([
    prisma.clinica.count({ where }),
    prisma.clinica.findMany({ where, select: SELECT_PUBLICA, orderBy: [{ nombre: 'asc' }, { id: 'asc' }], ...paginar({ pagina, limite }) }),
  ]);
  return { clinicas: clinicas.map(serializeClinicaPublica), meta: metaPaginacion(total, { pagina, limite }) };
}

/** Todas las clínicas (sin paginación), por nombre; opcionalmente filtradas por estado. */
async function listar({ estado }) {
  const clinicas = await prisma.clinica.findMany({
    where: { ...(estado !== undefined ? { estado } : {}) },
    orderBy: { nombre: 'asc' },
  });
  return { data: clinicas.map(serializeClinica), meta: { total: clinicas.length } };
}

/**
 * Alta de una clínica con su administrador inicial, en una sola transacción: si falla el
 * usuario no queda una clínica huérfana. El hash de la contraseña nunca sale (USUARIO_SELECT).
 */
async function crear(datos) {
  const slug = datos.slug ?? slugificar(datos.nombre);
  if (slug.length < 3 || !SLUG_RE.test(slug)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
      { campo: 'slug', mensaje: 'No se pudo generar un slug válido: indícalo manualmente (letras, números y guiones)' },
    ]);
  }
  if (SLUGS_RESERVADOS.includes(slug)) {
    throw new AppError(422, 'SLUG_RESERVADO', 'Ese slug está reservado por el sistema');
  }
  if (await prisma.clinica.findUnique({ where: { slug }, select: { id: true } })) throw slugDuplicado();
  if (await prisma.usuario.findUnique({ where: { email: datos.adminEmail }, select: { id: true } })) {
    throw emailDuplicado();
  }

  const hash = await bcrypt.hash(datos.adminPassword, BCRYPT_COST);

  let resultado;
  try {
    resultado = await prisma.$transaction(async (tx) => {
      const clinica = await tx.clinica.create({
        data: {
          nombre: datos.nombre,
          slug,
          direccion: datos.direccion,
          telefono: datos.telefono ?? null,
          latitud: datos.latitud,
          longitud: datos.longitud,
          logoUrl: datos.logoUrl ?? null,
          colorPrimario: datos.colorPrimario, // undefined -> default de la BD
          colorSecundario: datos.colorSecundario,
        },
      });
      const admin = await tx.usuario.create({
        data: {
          nombre: datos.adminNombre,
          email: datos.adminEmail,
          password: hash,
          telefono: datos.adminTelefono ?? null,
          rol: ROLES.ADMIN_CLINICA,
          clinicaId: clinica.id,
        },
        select: USUARIO_SELECT,
      });
      return { clinica, admin };
    });
  } catch (err) {
    // Carrera entre dos altas simultáneas: las restricciones únicas atajan slug y email.
    if (err.code === 'P2002') {
      throw String(err.meta?.target).includes('slug') ? slugDuplicado() : emailDuplicado();
    }
    throw err;
  }

  return { clinica: serializeClinica(resultado.clinica), admin: serializeUsuario(resultado.admin) };
}

/** Suspender / reactivar. Es idempotente: repetir el mismo estado responde 200. */
async function cambiarEstado(id, estado) {
  const { count } = await prisma.clinica.updateMany({ where: { id }, data: { estado } });
  if (count === 0) throw noEncontrada();
  return buscarPorId(id);
}

module.exports = {
  SELECT_PUBLICA,
  serializeClinica,
  serializeClinicaPublica,
  serializeClinicaCercana,
  obtenerPorSlug,
  listarPublicas,
  listarVeterinarios,
  obtenerLogo,
  buscarCercanas,
  buscarPorNecesidad,
  listarEtiquetas,
  obtenerMia,
  actualizarMarca,
  subirLogo,
  eliminarLogo,
  actualizarEspecialidades,
  listar,
  crear,
  cambiarEstado,
};
