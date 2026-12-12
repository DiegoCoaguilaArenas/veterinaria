'use strict';

const prisma = require('../../config/prisma');
const AppError = require('../../utils/AppError');
const { assertTenant } = require('../../utils/tenant');
const { paginar, metaPaginacion } = require('../../utils/paginacion');
const { resumenClinicasActivas } = require('../../utils/clinicasActivas');
const { eliminarArchivoSinFallar } = require('../../utils/archivos');
const { obtenerAlmacen } = require('../../storage');
const { detectarTipoImagen } = require('../../storage/imagen');
const { ESTADO_CLINICA } = require('../../constants/estados');
const rules = require('./producto.rules');

// Reglas del módulo:
//  - Toda función con datos de tenant recibe `tenantId` como PRIMER parámetro y llama a assertTenant.
//  - Los productos se buscan SIEMPRE con findFirst({ where: { id, clinicaId: tenantId } }): un producto de otra
//    clínica responde 404 (no se revela que existe).
//  - Las escrituras usan updateMany/deleteMany con clinicaId en el where, como segunda barrera.
//  - La imagen se guarda en el almacenamiento (carpeta `productos`) y el producto solo conserva su CLAVE.

const CARPETA_PRODUCTOS = 'productos';

const noEncontrado = () => new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'El producto no existe en tu clínica');
const duplicado = () => new AppError(409, 'PRODUCTO_DUPLICADO', 'Ya existe un producto con ese nombre en tu clínica');
const clinicaNoEncontrada = () => new AppError(404, 'CLINICA_NO_ENCONTRADA', 'La clínica no existe o no está disponible');
const imagenNoEncontrada = () => new AppError(404, 'IMAGEN_NO_ENCONTRADA', 'El producto no tiene una imagen disponible');

/** Texto libre opcional: vacío o ausente -> null. */
const textoONull = (valor) => valor || null;

/** Filtro de texto: coincide con el nombre o la descripción (sin distinguir mayúsculas). */
const filtroTexto = (q) => ({
  OR: [{ nombre: { contains: q, mode: 'insensitive' } }, { descripcion: { contains: q, mode: 'insensitive' } }],
});

/** Busca un producto por nombre ignorando mayúsculas/minúsculas, dentro de la clínica. */
async function existeNombre(tenantId, nombre, excluirId) {
  const encontrado = await prisma.producto.findFirst({
    where: {
      clinicaId: tenantId,
      nombre: { equals: nombre, mode: 'insensitive' },
      ...(excluirId ? { NOT: { id: excluirId } } : {}),
    },
    select: { id: true },
  });
  return encontrado !== null;
}

// ---------------------------------------------------------------------------
// Personal (ADMIN_CLINICA gestiona; VETERINARIO solo consulta)
// ---------------------------------------------------------------------------

/** GET /productos — { productos, meta } paginado, ordenado por nombre. */
async function listar(tenantId, { q, categoria, activo, bajoStock, pagina, limite }) {
  assertTenant(tenantId);
  const where = {
    clinicaId: tenantId,
    ...(categoria ? { categoria } : {}),
    ...(activo !== undefined ? { activo } : {}),
    ...(bajoStock ? { stock: { lte: rules.UMBRAL_STOCK_BAJO } } : {}),
    ...(q ? filtroTexto(q) : {}),
  };
  const [total, productos] = await Promise.all([
    prisma.producto.count({ where }),
    prisma.producto.findMany({
      where,
      orderBy: [{ nombre: 'asc' }, { id: 'asc' }],
      ...paginar({ pagina, limite }),
    }),
  ]);
  return { productos: productos.map(rules.serializarProducto), meta: metaPaginacion(total, { pagina, limite }) };
}

/** GET /productos/:id — un producto de la clínica (404 si no existe o es de otra). */
async function obtener(tenantId, id) {
  assertTenant(tenantId);
  const producto = await prisma.producto.findFirst({ where: { id, clinicaId: tenantId } });
  if (!producto) throw noEncontrado();
  return rules.serializarProducto(producto);
}

async function crear(tenantId, datos) {
  assertTenant(tenantId);
  if (await existeNombre(tenantId, datos.nombre)) throw duplicado();
  const producto = await prisma.producto.create({
    data: {
      clinicaId: tenantId,
      nombre: datos.nombre,
      descripcion: textoONull(datos.descripcion),
      precio: datos.precio,
      stock: datos.stock,
      categoria: datos.categoria,
      activo: datos.activo,
    },
  });
  return rules.serializarProducto(producto);
}

/** PUT /productos/:id — reemplaza el producto (la descripción ausente queda en null). La imagen no se toca. */
async function reemplazar(tenantId, id, datos) {
  assertTenant(tenantId);
  const actual = await prisma.producto.findFirst({ where: { id, clinicaId: tenantId }, select: { id: true } });
  if (!actual) throw noEncontrado();
  if (await existeNombre(tenantId, datos.nombre, id)) throw duplicado();

  const { count } = await prisma.producto.updateMany({
    where: { id, clinicaId: tenantId },
    data: {
      nombre: datos.nombre,
      descripcion: textoONull(datos.descripcion),
      precio: datos.precio,
      stock: datos.stock,
      categoria: datos.categoria,
      activo: datos.activo,
    },
  });
  if (count === 0) throw noEncontrado();
  return obtener(tenantId, id);
}

/** PATCH /productos/:id — cambia solo los campos enviados. */
async function actualizar(tenantId, id, datos) {
  assertTenant(tenantId);
  const actual = await prisma.producto.findFirst({ where: { id, clinicaId: tenantId } });
  if (!actual) throw noEncontrado();
  if (datos.nombre !== undefined && (await existeNombre(tenantId, datos.nombre, id))) throw duplicado();

  const cambios = {};
  for (const campo of ['nombre', 'precio', 'stock', 'categoria', 'activo']) {
    if (datos[campo] !== undefined) cambios[campo] = datos[campo];
  }
  if (datos.descripcion !== undefined) cambios.descripcion = textoONull(datos.descripcion);

  const { count } = await prisma.producto.updateMany({ where: { id, clinicaId: tenantId }, data: cambios });
  if (count === 0) throw noEncontrado();
  return rules.serializarProducto(await prisma.producto.findFirst({ where: { id, clinicaId: tenantId } }));
}

/**
 * DELETE /productos/:id — solo si nunca se pidió (los pedidos conservan su historial): 409 PRODUCTO_CON_PEDIDOS;
 * en ese caso se desactiva. Borra también su imagen del almacenamiento (sin bloquear si falla).
 */
async function eliminar(tenantId, id) {
  assertTenant(tenantId);
  const actual = await prisma.producto.findFirst({ where: { id, clinicaId: tenantId } });
  if (!actual) throw noEncontrado();
  if ((await prisma.pedidoItem.count({ where: { productoId: id } })) > 0) {
    throw new AppError(409, 'PRODUCTO_CON_PEDIDOS', 'El producto tiene pedidos: desactívalo en lugar de eliminarlo');
  }
  const { count } = await prisma.producto.deleteMany({ where: { id, clinicaId: tenantId } });
  if (count === 0) throw noEncontrado();
  if (actual.imagenClave) await eliminarArchivoSinFallar(actual.imagenClave);
}

/**
 * POST /productos/:id/imagen — sube (o reemplaza) la imagen del producto. Valida el tipo por los bytes del archivo
 * (PNG/JPEG/WebP; 415 si no), guarda el nuevo, actualiza el producto y solo entonces borra el anterior, sin bloquear
 * la respuesta si ese borrado falla. El límite de tamaño ya lo aplicó el middleware de subida.
 */
async function subirImagen(tenantId, id, { contenido }) {
  assertTenant(tenantId);
  const tipo = detectarTipoImagen(contenido);
  if (!tipo) throw new AppError(415, 'TIPO_ARCHIVO_NO_PERMITIDO', 'Solo se admiten imágenes PNG, JPEG o WebP');
  const actual = await prisma.producto.findFirst({ where: { id, clinicaId: tenantId } });
  if (!actual) throw noEncontrado();

  const claveNueva = await obtenerAlmacen().guardar({ contenido, mime: tipo.mime, carpeta: CARPETA_PRODUCTOS });
  let actualizados;
  try {
    ({ count: actualizados } = await prisma.producto.updateMany({
      where: { id, clinicaId: tenantId },
      data: { imagenClave: claveNueva },
    }));
  } catch (error) {
    await eliminarArchivoSinFallar(claveNueva); // la BD no cambió: no dejar el archivo nuevo huérfano
    throw error;
  }
  if (actualizados === 0) {
    await eliminarArchivoSinFallar(claveNueva);
    throw noEncontrado();
  }

  if (actual.imagenClave) await eliminarArchivoSinFallar(actual.imagenClave);
  return rules.serializarProducto(await prisma.producto.findFirst({ where: { id, clinicaId: tenantId } }));
}

/** DELETE /productos/:id/imagen — quita la imagen. Idempotente: sin imagen responde igual. */
async function eliminarImagen(tenantId, id) {
  assertTenant(tenantId);
  const actual = await prisma.producto.findFirst({ where: { id, clinicaId: tenantId } });
  if (!actual) throw noEncontrado();
  if (actual.imagenClave) {
    await prisma.producto.updateMany({ where: { id, clinicaId: tenantId }, data: { imagenClave: null } });
    await eliminarArchivoSinFallar(actual.imagenClave);
  }
  return rules.serializarProducto(await prisma.producto.findFirst({ where: { id, clinicaId: tenantId } }));
}

// ---------------------------------------------------------------------------
// Público (sin token): solo clínicas ACTIVAS y productos activos
// ---------------------------------------------------------------------------

async function exigirClinicaActiva(clinicaId) {
  // Clinica es el tenant raíz (no un recurso de tenant): se busca por su propio id.
  const clinica = await prisma.clinica.findFirst({
    where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA },
    select: { id: true },
  });
  if (!clinica) throw clinicaNoEncontrada();
}

/** GET /public/clinicas/:clinicaId/productos — { productos, meta }: activos, por nombre, paginados. */
async function listarPublicos(clinicaId, { q, categoria, pagina, limite }) {
  assertTenant(clinicaId);
  await exigirClinicaActiva(clinicaId);
  const where = {
    clinicaId,
    activo: true,
    ...(categoria ? { categoria } : {}),
    ...(q ? filtroTexto(q) : {}),
  };
  const [total, productos] = await Promise.all([
    prisma.producto.count({ where }),
    prisma.producto.findMany({ where, orderBy: [{ nombre: 'asc' }, { id: 'asc' }], ...paginar({ pagina, limite }) }),
  ]);
  return {
    productos: productos.map(rules.serializarProductoPublico),
    meta: metaPaginacion(total, { pagina, limite }),
  };
}

/**
 * Binario de la imagen de un producto ACTIVO de una clínica ACTIVA: { contenido, mime }. 404 IMAGEN_NO_ENCONTRADA si
 * la clínica está suspendida, el producto no existe, no es de esa clínica, está inactivo, no tiene imagen o el
 * archivo ya no está en el almacenamiento.
 */
async function obtenerImagenPublica(clinicaId, id) {
  assertTenant(clinicaId);
  const clinica = await prisma.clinica.findFirst({
    where: { id: clinicaId, estado: ESTADO_CLINICA.ACTIVA },
    select: { id: true },
  });
  if (!clinica) throw imagenNoEncontrada();
  const producto = await prisma.producto.findFirst({
    where: { id, clinicaId, activo: true },
    select: { imagenClave: true },
  });
  if (!producto || !producto.imagenClave) throw imagenNoEncontrada();
  const archivo = await obtenerAlmacen().leer(producto.imagenClave);
  if (!archivo) throw imagenNoEncontrada();
  return archivo;
}

/** GET /public/productos — productos activos de TODAS las clínicas activas (los más recientes primero), con su clínica. */
async function listarGeneralesPublicos({ q, categoria, pagina, limite }) {
  const clinicas = await resumenClinicasActivas();
  const where = {
    clinicaId: { in: [...clinicas.keys()] },
    activo: true,
    ...(categoria ? { categoria } : {}),
    ...(q ? filtroTexto(q) : {}),
  };
  const [total, productos] = await Promise.all([
    prisma.producto.count({ where }),
    prisma.producto.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], ...paginar({ pagina, limite }) }),
  ]);
  return {
    productos: productos.map((p) => ({ ...rules.serializarProductoPublico(p), clinica: clinicas.get(p.clinicaId) })),
    meta: metaPaginacion(total, { pagina, limite }),
  };
}

/** GET /public/productos/:id — un producto activo de una clínica activa, con su clínica (404 si no existe o no está a la venta). */
async function obtenerPublico(id) {
  const producto = await prisma.producto.findFirst({ where: { id, activo: true } });
  const clinicas = producto ? await resumenClinicasActivas() : new Map();
  const clinica = producto ? clinicas.get(producto.clinicaId) : undefined;
  if (!producto || !clinica) {
    throw new AppError(404, 'PRODUCTO_NO_ENCONTRADO', 'El producto no existe o no está disponible');
  }
  return { ...rules.serializarProductoPublico(producto), clinica };
}

module.exports = {
  listar,
  obtener,
  crear,
  reemplazar,
  actualizar,
  eliminar,
  subirImagen,
  eliminarImagen,
  listarPublicos,
  listarGeneralesPublicos,
  obtenerPublico,
  obtenerImagenPublica,
};
