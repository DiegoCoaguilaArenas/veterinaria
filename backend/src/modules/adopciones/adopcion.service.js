'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { paginar, metaPaginacion } = require('../../utils/paginacion');
const { eliminarArchivoSinFallar } = require('../../utils/archivos');
const { obtenerAlmacen } = require('../../storage');
const { detectarTipoImagen } = require('../../storage/imagen');
const { ESTADO_CLINICA } = require('../../constants/estados');
const { ESTADOS_ADOPCION_ABIERTOS, ESTADO_SOLICITUD_ADOPCION, MAX_FOTOS_ADOPCION } = require('../../constants/tienda');
const { haversineKm, redondear2 } = require('../clinicas/clinica.rules');
const { bloquearMascota } = require('./adopcion.bloqueos');
const rules = require('./adopcion.rules');

// Reglas del módulo:
//  - Toda función con datos de tenant recibe `tenantId` como PRIMER parámetro y llama a assertTenant. Las mascotas se
//    buscan SIEMPRE con findFirst({ where: { id, clinicaId: tenantId } }): una mascota de otra clínica responde 404.
//  - Las escrituras usan updateMany/deleteMany con clinicaId en el where, como segunda barrera.
//  - Las fotos se guardan en el almacenamiento (carpeta `adopciones`); la BD solo guarda la CLAVE. Las fotos se consultan
//    en su propia tabla (sin relaciones a-muchos) y se componen aquí.
//  - Subir/borrar/reordenar fotos y borrar la mascota toman el candado de la mascota (el tope de fotos y el borrado
//    se comprueban bajo candado).

const CARPETA_ADOPCIONES = 'adopciones';

const noEncontrada = () => new AppError(404, 'MASCOTA_ADOPCION_NO_ENCONTRADA', 'La mascota en adopción no existe en tu clínica');
const fotoNoEncontrada = () => new AppError(404, 'FOTO_NO_ENCONTRADA', 'La foto no existe');
const noDisponible = () => new AppError(409, 'MASCOTA_NO_DISPONIBLE', 'La mascota ya fue adoptada: su estado ya no se puede cambiar');
const textoONull = (valor) => valor || null;

// ---------------------------------------------------------------------------
// Fotos (consultas en su propia tabla)
// ---------------------------------------------------------------------------

/** Fotos de varias mascotas agrupadas por mascota, ordenadas por `orden`. */
async function fotosPorMascota(mascotaIds, cliente = prisma) {
  const mapa = new Map(mascotaIds.map((id) => [id, []]));
  if (mascotaIds.length === 0) return mapa;
  const filas = await cliente.fotoAdopcion.findMany({
    where: { mascotaAdopcionId: { in: mascotaIds } },
    orderBy: [{ orden: 'asc' }, { id: 'asc' }],
  });
  for (const fila of filas) mapa.get(fila.mascotaAdopcionId).push(fila);
  return mapa;
}

/** Solicitudes PENDIENTE por mascota ({ mascotaId: n }) en una sola consulta. */
async function pendientesPorMascota(mascotaIds) {
  const conteo = new Map(mascotaIds.map((id) => [id, 0]));
  if (mascotaIds.length === 0) return conteo;
  const filas = await prisma.solicitudAdopcion.findMany({
    where: { mascotaAdopcionId: { in: mascotaIds }, estado: ESTADO_SOLICITUD_ADOPCION.PENDIENTE },
    select: { mascotaAdopcionId: true },
  });
  for (const fila of filas) conteo.set(fila.mascotaAdopcionId, conteo.get(fila.mascotaAdopcionId) + 1);
  return conteo;
}

/** Mascota del panel con sus fotos y su conteo de solicitudes pendientes. */
async function vistaDePersonal(mascota) {
  const [fotos, pendientes] = await Promise.all([fotosPorMascota([mascota.id]), pendientesPorMascota([mascota.id])]);
  return rules.serializarMascota(mascota, fotos.get(mascota.id), { solicitudesPendientes: pendientes.get(mascota.id) });
}

async function buscarPropia(tenantId, id) {
  const mascota = await prisma.mascotaAdopcion.findFirst({ where: { id, clinicaId: tenantId } });
  if (!mascota) throw noEncontrada();
  return mascota;
}

// ---------------------------------------------------------------------------
// Personal (ADMIN_CLINICA y VETERINARIO)
// ---------------------------------------------------------------------------

/** GET /adopciones — { mascotas, meta }: todas las de la clínica (incluidas las ADOPTADAS), de la más reciente a la más antigua. */
async function listar(tenantId, { estado, especie, pagina, limite }) {
  assertTenant(tenantId);
  const where = { clinicaId: tenantId, ...(estado ? { estado } : {}), ...(especie ? { especie } : {}) };
  const [total, mascotas] = await Promise.all([
    prisma.mascotaAdopcion.count({ where }),
    prisma.mascotaAdopcion.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...paginar({ pagina, limite }) }),
  ]);
  const ids = mascotas.map((m) => m.id);
  const [fotos, pendientes] = await Promise.all([fotosPorMascota(ids), pendientesPorMascota(ids)]);
  return {
    mascotas: mascotas.map((m) => rules.serializarMascota(m, fotos.get(m.id), { solicitudesPendientes: pendientes.get(m.id) })),
    meta: metaPaginacion(total, { pagina, limite }),
  };
}

async function obtener(tenantId, id) {
  assertTenant(tenantId);
  return vistaDePersonal(await buscarPropia(tenantId, id));
}

async function crear(tenantId, datos) {
  assertTenant(tenantId);
  const mascota = await prisma.mascotaAdopcion.create({
    data: {
      clinicaId: tenantId,
      nombre: datos.nombre,
      especie: datos.especie,
      raza: textoONull(datos.raza),
      sexo: datos.sexo,
      edadMeses: datos.edadMeses,
      tamano: datos.tamano,
      descripcion: datos.descripcion,
      estadoSalud: textoONull(datos.estadoSalud),
      vacunado: datos.vacunado,
      esterilizado: datos.esterilizado,
      caracter: textoONull(datos.caracter),
    },
  });
  return vistaDePersonal(mascota);
}

/**
 * PATCH /adopciones/:id — cambia solo los campos enviados. `estado` solo alterna DISPONIBLE <-> EN_PROCESO: una mascota ya
 * ADOPTADA no cambia de estado (409 MASCOTA_NO_DISPONIBLE). El cambio de estado va condicionado a que siga abierta, así que
 * no pisa una aprobación simultánea.
 */
async function actualizar(tenantId, id, datos) {
  assertTenant(tenantId);
  const actual = await buscarPropia(tenantId, id);
  if (datos.estado !== undefined && !rules.estaAbierta(actual)) throw noDisponible();

  const cambios = {};
  for (const campo of ['nombre', 'especie', 'sexo', 'edadMeses', 'tamano', 'descripcion', 'vacunado', 'esterilizado', 'estado']) {
    if (datos[campo] !== undefined) cambios[campo] = datos[campo];
  }
  for (const campo of ['raza', 'estadoSalud', 'caracter']) {
    if (datos[campo] !== undefined) cambios[campo] = textoONull(datos[campo]);
  }

  const where = { id, clinicaId: tenantId, ...(datos.estado !== undefined ? { estado: { in: ESTADOS_ADOPCION_ABIERTOS } } : {}) };
  const { count } = await prisma.mascotaAdopcion.updateMany({ where, data: cambios });
  if (count === 0) {
    // O desapareció, o se adoptó justo ahora (solo posible si se pidió cambiar el estado).
    const sigue = await prisma.mascotaAdopcion.findFirst({ where: { id, clinicaId: tenantId }, select: { id: true } });
    throw sigue ? noDisponible() : noEncontrada();
  }
  return vistaDePersonal(await buscarPropia(tenantId, id));
}

/**
 * DELETE /adopciones/:id — solo si no tiene solicitudes (409 MASCOTA_CON_SOLICITUDES: se conserva el historial; una
 * adoptada se queda en el panel). Borra sus fotos (filas y archivos). Toma el candado de la mascota: una solicitud
 * que llegue a la vez o se crea antes (y bloquea el borrado) o falla porque la mascota ya no existe.
 */
async function eliminar(tenantId, id) {
  assertTenant(tenantId);
  await buscarPropia(tenantId, id);
  const claves = await prisma.$transaction(
    async (tx) => {
      await bloquearMascota(tx, id);
      if ((await tx.solicitudAdopcion.count({ where: { mascotaAdopcionId: id } })) > 0) {
        throw new AppError(409, 'MASCOTA_CON_SOLICITUDES', 'La mascota tiene solicitudes de adopción y no puede eliminarse: se conserva su historial');
      }
      const fotos = await tx.fotoAdopcion.findMany({ where: { mascotaAdopcionId: id } });
      await tx.fotoAdopcion.deleteMany({ where: { mascotaAdopcionId: id } });
      const { count } = await tx.mascotaAdopcion.deleteMany({ where: { id, clinicaId: tenantId } });
      if (count === 0) throw noEncontrada();
      return fotos.map((f) => f.clave);
    },
    { maxWait: 5000, timeout: 10000 }
  );
  for (const clave of claves) await eliminarArchivoSinFallar(clave);
}

/**
 * POST /adopciones/:id/fotos — sube UNA foto (máx. MAX_FOTOS_ADOPCION por mascota). Valida el tipo por los bytes
 * (PNG/JPEG/WebP; 415 si no). El tope se comprueba bajo candado (409 LIMITE_FOTOS) y, si falla, el archivo nuevo se
 * borra (sin huérfanos). La foto nueva va al final; la primera que se sube es la portada.
 */
async function subirFoto(tenantId, id, { contenido }) {
  assertTenant(tenantId);
  const tipo = detectarTipoImagen(contenido);
  if (!tipo) throw new AppError(415, 'TIPO_ARCHIVO_NO_PERMITIDO', 'Solo se admiten imágenes PNG, JPEG o WebP');
  await buscarPropia(tenantId, id);

  const clave = await obtenerAlmacen().guardar({ contenido, mime: tipo.mime, carpeta: CARPETA_ADOPCIONES });
  try {
    await prisma.$transaction(
      async (tx) => {
        await bloquearMascota(tx, id);
        const existe = await tx.mascotaAdopcion.findFirst({ where: { id, clinicaId: tenantId }, select: { id: true } });
        if (!existe) throw noEncontrada();
        const orden = await tx.fotoAdopcion.count({ where: { mascotaAdopcionId: id } });
        if (orden >= MAX_FOTOS_ADOPCION) {
          throw new AppError(409, 'LIMITE_FOTOS', `Cada mascota admite como máximo ${MAX_FOTOS_ADOPCION} fotos: elimina alguna antes de subir otra`);
        }
        await tx.fotoAdopcion.create({ data: { mascotaAdopcionId: id, clave, orden } });
      },
      { maxWait: 5000, timeout: 10000 }
    );
  } catch (error) {
    await eliminarArchivoSinFallar(clave); // no quedó registrada: no dejar el archivo huérfano
    throw error;
  }
  return vistaDePersonal(await buscarPropia(tenantId, id));
}

/** DELETE /adopciones/:id/fotos/:fotoId — borra la foto (fila y archivo) y renumera las demás (la primera pasa a portada). */
async function eliminarFoto(tenantId, id, fotoId) {
  assertTenant(tenantId);
  await buscarPropia(tenantId, id);
  const clave = await prisma.$transaction(
    async (tx) => {
      await bloquearMascota(tx, id);
      const foto = await tx.fotoAdopcion.findFirst({ where: { id: fotoId, mascotaAdopcionId: id } });
      if (!foto) throw fotoNoEncontrada();
      await tx.fotoAdopcion.deleteMany({ where: { id: fotoId, mascotaAdopcionId: id } });
      const restantes = await tx.fotoAdopcion.findMany({ where: { mascotaAdopcionId: id }, orderBy: [{ orden: 'asc' }, { id: 'asc' }] });
      for (let i = 0; i < restantes.length; i += 1) {
        if (restantes[i].orden !== i) await tx.fotoAdopcion.updateMany({ where: { id: restantes[i].id }, data: { orden: i } });
      }
      return foto.clave;
    },
    { maxWait: 5000, timeout: 10000 }
  );
  await eliminarArchivoSinFallar(clave);
  return vistaDePersonal(await buscarPropia(tenantId, id));
}

/**
 * PUT /adopciones/:id/fotos/orden — fija el orden con la lista COMPLETA de ids (el primero es la portada). Si la lista no
 * es exactamente el conjunto de fotos actuales (otra pestaña subió o borró alguna), 400 con el campo `fotoIds`.
 */
async function ordenarFotos(tenantId, id, fotoIds) {
  assertTenant(tenantId);
  await buscarPropia(tenantId, id);
  await prisma.$transaction(
    async (tx) => {
      await bloquearMascota(tx, id);
      const actuales = await tx.fotoAdopcion.findMany({ where: { mascotaAdopcionId: id } });
      if (!rules.ordenValido(actuales, fotoIds)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Los datos enviados no son válidos', [
          { campo: 'fotoIds', mensaje: 'Debe contener exactamente las fotos actuales de la mascota, sin repetir' },
        ]);
      }
      for (let i = 0; i < fotoIds.length; i += 1) {
        await tx.fotoAdopcion.updateMany({ where: { id: fotoIds[i], mascotaAdopcionId: id }, data: { orden: i } });
      }
    },
    { maxWait: 5000, timeout: 10000 }
  );
  return vistaDePersonal(await buscarPropia(tenantId, id));
}

// ---------------------------------------------------------------------------
// Público (sin token): solo mascotas abiertas de clínicas ACTIVAS
// ---------------------------------------------------------------------------

const INCLUIR_CLINICA = {
  clinica: { select: { id: true, nombre: true, slug: true, direccion: true, telefono: true, latitud: true, longitud: true, estado: true } },
};

/**
 * GET /public/adopciones — { mascotas, meta }. Solo DISPONIBLE y EN_PROCESO de clínicas ACTIVAS (una ADOPTADA deja de
 * aparecer). Filtros por especie, tamaño, sexo y clínica. Con `lat` y `lng` se ordena por cercanía (distancia en km a la
 * clínica) y se pagina en memoria; sin ubicación, de la más reciente a la más antigua con paginación en la BD.
 */
async function listarPublicas({ especie, tamano, sexo, clinicaId, lat, lng, pagina, limite }) {
  const where = {
    estado: { in: ESTADOS_ADOPCION_ABIERTOS },
    clinica: { estado: ESTADO_CLINICA.ACTIVA },
    ...(especie ? { especie } : {}),
    ...(tamano ? { tamano } : {}),
    ...(sexo ? { sexo } : {}),
    ...(clinicaId ? { clinicaId } : {}),
  };
  const total = await prisma.mascotaAdopcion.count({ where });
  const conUbicacion = lat !== undefined && lng !== undefined;

  let mascotas;
  const distancias = new Map();
  if (conUbicacion) {
    const todas = await prisma.mascotaAdopcion.findMany({ where, include: INCLUIR_CLINICA, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
    for (const m of todas) {
      distancias.set(m.id, redondear2(haversineKm(lat, lng, Number(m.clinica.latitud), Number(m.clinica.longitud))));
    }
    todas.sort((a, b) => distancias.get(a.id) - distancias.get(b.id)); // estable: a igual distancia, la más reciente primero
    const { skip, take } = paginar({ pagina, limite });
    mascotas = todas.slice(skip, skip + take);
  } else {
    mascotas = await prisma.mascotaAdopcion.findMany({
      where,
      include: INCLUIR_CLINICA,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      ...paginar({ pagina, limite }),
    });
  }

  const fotos = await fotosPorMascota(mascotas.map((m) => m.id));
  return {
    mascotas: mascotas.map((m) => rules.serializarTarjetaPublica(m, fotos.get(m.id), conUbicacion ? distancias.get(m.id) : undefined)),
    meta: metaPaginacion(total, { pagina, limite }),
  };
}

/** GET /public/adopciones/:id — detalle con galería. 404 si no existe, está ADOPTADA o su clínica está suspendida. */
async function obtenerPublica(id) {
  const mascota = await prisma.mascotaAdopcion.findFirst({
    where: { id, estado: { in: ESTADOS_ADOPCION_ABIERTOS }, clinica: { estado: ESTADO_CLINICA.ACTIVA } },
    include: INCLUIR_CLINICA,
  });
  if (!mascota) throw new AppError(404, 'MASCOTA_ADOPCION_NO_ENCONTRADA', 'La mascota no existe o ya no está en adopción');
  const fotos = await fotosPorMascota([id]);
  return rules.serializarDetallePublico(mascota, fotos.get(id));
}

/**
 * Binario de una foto de una mascota de una clínica ACTIVA: { contenido, mime }. Se sirve en cualquier estado de la mascota
 * (el panel muestra también las adoptadas); 404 FOTO_NO_ENCONTRADA si la clínica está suspendida, la foto no es de esa mascota
 * o el archivo ya no está.
 */
async function obtenerFotoPublica(id, fotoId) {
  const mascota = await prisma.mascotaAdopcion.findFirst({
    where: { id, clinica: { estado: ESTADO_CLINICA.ACTIVA } },
    select: { id: true },
  });
  if (!mascota) throw fotoNoEncontrada();
  const foto = await prisma.fotoAdopcion.findFirst({ where: { id: fotoId, mascotaAdopcionId: id } });
  if (!foto) throw fotoNoEncontrada();
  const archivo = await obtenerAlmacen().leer(foto.clave);
  if (!archivo) throw fotoNoEncontrada();
  return archivo;
}

module.exports = {
  listar,
  obtener,
  crear,
  actualizar,
  eliminar,
  subirFoto,
  eliminarFoto,
  ordenarFotos,
  listarPublicas,
  obtenerPublica,
  obtenerFotoPublica,
};
