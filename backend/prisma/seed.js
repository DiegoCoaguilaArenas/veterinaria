'use strict';

/**
 * Seed de DESARROLLO (idempotente: se puede ejecutar varias veces sin duplicar datos).
 *
 * Crea:
 *  - 1 SUPER_ADMIN
 *  - 2 clínicas con coordenadas reales y colores distintos (Lima y Cusco)
 *  - por clínica: 1 ADMIN_CLINICA + 2 VETERINARIO + un catálogo de servicios propio (con etiqueta de
 *    búsqueda), sus especialidades (2 y 3) y la plantilla de su ficha pública (CLASICA / EDITORIAL)
 *  - 1 CLIENTE con 1 mascota, 1 pedido PENDIENTE, 1 solicitud de adopción PENDIENTE y 1 clínica favorita
 *  - por clínica: un catálogo de productos (con uno agotado y uno inactivo) y 4 mascotas en adopción en los tres
 *    estados, con imágenes PNG generadas por código (prisma/imagenes-demo.js; datos en prisma/datos-tienda-adopcion.js)
 *  - por clínica: recomendaciones por especie escritas por sus veterinarios (datos en prisma/datos-recomendaciones.js)
 *
 * Todas las cuentas usan la misma contraseña de prueba (solo para desarrollo).
 * Uso: npm run prisma:seed
 */

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const {
  PRODUCTOS_POR_CLINICA,
  MASCOTAS_ADOPCION_POR_CLINICA,
  PEDIDO_DEMO,
  SOLICITUD_ADOPCION_DEMO,
  FAVORITO_DEMO,
} = require('./datos-tienda-adopcion');
const { imagenDeMascota, imagenDeProducto, crearAlmacenParaSeed } = require('./imagenes-demo');
const { RECOMENDACIONES_POR_CLINICA } = require('./datos-recomendaciones');

const prisma = new PrismaClient();

const PASSWORD_DEV = 'Demo1234';
const ROLES_CON_CLINICA = ['ADMIN_CLINICA', 'VETERINARIO'];

// --- Datos ---------------------------------------------------------------------

const CLINICAS = [
  {
    slug: 'patitas-felices',
    nombre: 'Veterinaria Patitas Felices',
    direccion: 'Av. Larco 1150, Miraflores, Lima',
    telefono: '+51 1 445 2300',
    latitud: -12.1219, // Parque Kennedy, Miraflores (Lima)
    longitud: -77.0297,
    colorPrimario: '#0F766E', // verde azulado
    colorSecundario: '#F59E0B', // ámbar
    plantilla: 'CLASICA', // ficha pública «Consultorio»
    // Claves del catálogo cerrado src/constants/etiquetas.js (máx. 5 por clínica).
    especialidades: ['DERMATOLOGIA', 'CIRUGIA'],
    admin: { nombre: 'Andrea Salazar', email: 'admin.patitas@vetsaas.test' },
    veterinarios: [
      { nombre: 'Dra. Lucía Fernández', email: 'vet1.patitas@vetsaas.test' },
      { nombre: 'Dr. Carlos Ramírez', email: 'vet2.patitas@vetsaas.test' },
    ],
    servicios: [
      { nombre: 'Consulta general', nombreIcono: 'Stethoscope', etiqueta: 'CONSULTA_GENERAL', duracionMin: 30, precio: 60 },
      { nombre: 'Vacunación', nombreIcono: 'Syringe', etiqueta: 'VACUNACION', duracionMin: 20, precio: 45 },
      { nombre: 'Peluquería y baño', nombreIcono: 'Scissors', etiqueta: 'PELUQUERIA', duracionMin: 60, precio: 80 },
      { nombre: 'Cirugía menor', nombreIcono: 'Bandage', etiqueta: 'CIRUGIA', duracionMin: 90, precio: 250 },
      { nombre: 'Análisis de laboratorio', nombreIcono: 'FlaskConical', etiqueta: 'LABORATORIO', duracionMin: 30, precio: 70 },
      { nombre: 'Teleconsulta', nombreIcono: 'Video', etiqueta: 'TELEMEDICINA', duracionMin: 30, precio: 50 },
    ],
  },
  {
    slug: 'wasi-mascotas',
    nombre: 'Clínica Veterinaria Wasi Mascotas',
    direccion: 'Av. El Sol 520, Cusco',
    telefono: '+51 84 233 410',
    latitud: -13.5167, // Plaza de Armas del Cusco
    longitud: -71.9788,
    colorPrimario: '#1D4ED8', // azul
    colorSecundario: '#EA580C', // naranja
    plantilla: 'EDITORIAL', // ficha pública «Cercana»
    especialidades: ['ODONTOLOGIA', 'EMERGENCIAS', 'EXOTICOS'],
    admin: { nombre: 'Rodrigo Mamani', email: 'admin.wasi@vetsaas.test' },
    veterinarios: [
      { nombre: 'Dr. Percy Huamán', email: 'vet1.wasi@vetsaas.test' },
      { nombre: 'Dra. Rosa Condori', email: 'vet2.wasi@vetsaas.test' },
    ],
    // Catálogo distinto: sin peluquería, con rayos X, odontología y emergencias.
    servicios: [
      { nombre: 'Consulta general', nombreIcono: 'Stethoscope', etiqueta: 'CONSULTA_GENERAL', duracionMin: 30, precio: 50 },
      { nombre: 'Vacunación', nombreIcono: 'Syringe', etiqueta: 'VACUNACION', duracionMin: 20, precio: 40 },
      { nombre: 'Desparasitación', nombreIcono: 'Pill', etiqueta: 'DESPARASITACION', duracionMin: 15, precio: 25 },
      { nombre: 'Rayos X', nombreIcono: 'Scan', etiqueta: 'IMAGENES', duracionMin: 45, precio: 120 },
      { nombre: 'Odontología veterinaria', nombreIcono: 'Smile', etiqueta: 'ODONTOLOGIA', duracionMin: 60, precio: 140 },
      { nombre: 'Emergencias', nombreIcono: 'Ambulance', etiqueta: 'EMERGENCIAS', duracionMin: 60, precio: 150 },
      { nombre: 'Teleconsulta', nombreIcono: 'Video', etiqueta: 'TELEMEDICINA', duracionMin: 30, precio: 45 },
    ],
  },
];

const SUPER_ADMIN = { nombre: 'Super Administrador', email: 'superadmin@vetsaas.test' };
const EDITOR_CONTENIDO = { nombre: 'Editora de Contenido', email: 'editor@vetsaas.test' };
const CLIENTE = {
  nombre: 'María Quispe',
  email: 'cliente@vetsaas.test',
  telefono: '+51 999 111 222',
  mascota: { nombre: 'Firulais', especie: 'Perro', raza: 'Mestizo', fechaNacimiento: '2021-03-15' },
};

// --- Helpers -------------------------------------------------------------------

/** Crea o actualiza un usuario por email (idempotente). Valida la regla de tenancy del plan. */
async function upsertUsuario({ nombre, email, telefono = null, rol, clinicaId = null }, passwordHash) {
  if (ROLES_CON_CLINICA.includes(rol) && !clinicaId) {
    throw new Error(`El rol ${rol} requiere clinicaId (${email})`);
  }
  if (!ROLES_CON_CLINICA.includes(rol) && clinicaId) {
    throw new Error(`El rol ${rol} debe tener clinicaId = null (${email})`);
  }
  return prisma.usuario.upsert({
    where: { email },
    create: { nombre, email, telefono, rol, clinicaId, password: passwordHash, activo: true },
    update: { nombre, telefono, rol, clinicaId, password: passwordHash, activo: true },
  });
}

/** Guarda una imagen PNG en el almacenamiento (driver de STORAGE_DRIVER) y devuelve su clave. */
const guardarPng = (almacen, carpeta, contenido) => almacen.guardar({ contenido, mime: 'image/png', carpeta });

/**
 * Productos de una clínica (idempotente por clinicaId + nombre). Restablece los datos de demo; la imagen solo se
 * genera si el producto aún no tiene (no se acumulan archivos al repetir el seed). Devuelve { nombre: producto }.
 */
async function sembrarProductos(almacen, clinica) {
  const porNombre = {};
  for (const p of PRODUCTOS_POR_CLINICA[clinica.slug] ?? []) {
    const datos = {
      descripcion: p.descripcion,
      precio: p.precio,
      stock: p.stock,
      categoria: p.categoria,
      activo: p.activo,
    };
    let producto = await prisma.producto.upsert({
      where: { clinicaId_nombre: { clinicaId: clinica.id, nombre: p.nombre } },
      create: { clinicaId: clinica.id, nombre: p.nombre, ...datos },
      update: datos,
    });
    if (!producto.imagenClave) {
      const imagenClave = await guardarPng(almacen, 'productos', imagenDeProducto(p.nombre, p.categoria));
      producto = await prisma.producto.update({ where: { id: producto.id }, data: { imagenClave } });
    }
    porNombre[p.nombre] = producto;
  }
  return porNombre;
}

/**
 * Mascotas en adopción de una clínica (idempotente por clinicaId + nombre) con sus fotos. Las fotos solo se crean
 * si la mascota no tiene ninguna. Devuelve { nombre: mascotaAdopcion }.
 */
async function sembrarAdopciones(almacen, clinica) {
  const porNombre = {};
  for (const m of MASCOTAS_ADOPCION_POR_CLINICA[clinica.slug] ?? []) {
    const { fotos, estado, ...ficha } = m;
    const datos = { ...ficha, estado, adoptadaEn: estado === 'ADOPTADA' ? new Date() : null };
    let mascota = await prisma.mascotaAdopcion.findFirst({ where: { clinicaId: clinica.id, nombre: m.nombre } });
    if (mascota) {
      mascota = await prisma.mascotaAdopcion.update({ where: { id: mascota.id }, data: datos });
    } else {
      mascota = await prisma.mascotaAdopcion.create({ data: { clinicaId: clinica.id, ...datos } });
    }
    const existentes = await prisma.fotoAdopcion.findFirst({ where: { mascotaAdopcionId: mascota.id } });
    if (!existentes) {
      for (let orden = 0; orden < fotos; orden += 1) {
        const clave = await guardarPng(almacen, 'adopciones', imagenDeMascota(m.nombre, m.especie, orden));
        await prisma.fotoAdopcion.create({ data: { mascotaAdopcionId: mascota.id, clave, orden } });
      }
    }
    porNombre[m.nombre] = mascota;
  }
  return porNombre;
}

/**
 * Recomendaciones por especie de una clínica (idempotente por clinicaId + especie + categoría + título). Cada una la «escribe»
 * uno de los veterinarios de la clínica (índice `autor`).
 */
async function sembrarRecomendaciones(clinica, veterinarios) {
  for (const r of RECOMENDACIONES_POR_CLINICA[clinica.slug] ?? []) {
    const { autor, activa = true, ...ficha } = r;
    const datos = { ...ficha, activa, autorId: veterinarios[autor].id };
    const existente = await prisma.recomendacion.findFirst({
      where: { clinicaId: clinica.id, especie: r.especie, categoria: r.categoria, titulo: r.titulo },
    });
    if (existente) await prisma.recomendacion.update({ where: { id: existente.id }, data: datos });
    else await prisma.recomendacion.create({ data: { clinicaId: clinica.id, ...datos } });
  }
}

/** Pedido, solicitud de adopción y favorito demo del cliente (solo si aún no existen; no se duplican). */
async function sembrarActividadDelCliente(cliente, productosPorClinica, mascotasPorClinica, clinicasPorSlug) {
  const clinicaPedido = clinicasPorSlug[PEDIDO_DEMO.clinicaSlug];
  const pedidoExistente = await prisma.pedido.findFirst({ where: { clienteId: cliente.id, clinicaId: clinicaPedido.id } });
  if (!pedidoExistente) {
    const productos = productosPorClinica[PEDIDO_DEMO.clinicaSlug];
    const lineas = PEDIDO_DEMO.items.map(({ producto, cantidad }) => ({ producto: productos[producto], cantidad }));
    // El total se calcula en céntimos enteros (nunca con decimales flotantes), como hará la API.
    const centimos = lineas.reduce((acc, { producto, cantidad }) => acc + Math.round(Number(producto.precio) * 100) * cantidad, 0);
    const pedido = await prisma.pedido.create({
      data: {
        clinicaId: clinicaPedido.id,
        clienteId: cliente.id,
        total: centimos / 100,
        metodoPago: PEDIDO_DEMO.metodoPago,
        notaCliente: PEDIDO_DEMO.notaCliente,
      },
    });
    for (const { producto, cantidad } of lineas) {
      await prisma.pedidoItem.create({
        data: {
          pedidoId: pedido.id,
          productoId: producto.id,
          cantidad,
          precioUnitario: producto.precio,
          nombreProducto: producto.nombre,
        },
      });
    }
  }

  const mascota = mascotasPorClinica[SOLICITUD_ADOPCION_DEMO.clinicaSlug][SOLICITUD_ADOPCION_DEMO.mascota];
  const solicitudExistente = await prisma.solicitudAdopcion.findFirst({
    where: { clienteId: cliente.id, mascotaAdopcionId: mascota.id },
  });
  if (!solicitudExistente) {
    await prisma.solicitudAdopcion.create({
      data: {
        mascotaAdopcionId: mascota.id,
        clienteId: cliente.id,
        mensaje: SOLICITUD_ADOPCION_DEMO.mensaje,
        telefonoContacto: SOLICITUD_ADOPCION_DEMO.telefonoContacto,
      },
    });
  }

  const clinicaFavorita = clinicasPorSlug[FAVORITO_DEMO.clinicaSlug];
  await prisma.favoritoClinica.upsert({
    where: { clienteId_clinicaId: { clienteId: cliente.id, clinicaId: clinicaFavorita.id } },
    create: { clienteId: cliente.id, clinicaId: clinicaFavorita.id },
    update: {},
  });
}

async function main() {
  const almacen = crearAlmacenParaSeed(prisma);
  const clinicasPorSlug = {};
  const productosPorClinica = {};
  const mascotasPorClinica = {};
  const passwordHash = await bcrypt.hash(PASSWORD_DEV, 10);
  const credenciales = [];
  const anotar = (rol, clinica, nombre, email) =>
    credenciales.push({ rol, clinica, nombre, email, password: PASSWORD_DEV });

  // 1) SUPER_ADMIN (global)
  const superAdmin = await upsertUsuario({ ...SUPER_ADMIN, rol: 'SUPER_ADMIN' }, passwordHash);
  // 1b) EDITOR_CONTENIDO (global, sin clínica): gestiona banners y clínicas destacadas del inicio
  await upsertUsuario({ ...EDITOR_CONTENIDO, rol: 'EDITOR_CONTENIDO' }, passwordHash);
  anotar(superAdmin.rol, '(global)', superAdmin.nombre, superAdmin.email);

  // 2) Clínicas, su personal y su catálogo
  for (const def of CLINICAS) {
    const clinica = await prisma.clinica.upsert({
      where: { slug: def.slug },
      create: {
        slug: def.slug,
        nombre: def.nombre,
        direccion: def.direccion,
        telefono: def.telefono,
        latitud: def.latitud,
        longitud: def.longitud,
        colorPrimario: def.colorPrimario,
        colorSecundario: def.colorSecundario,
        plantilla: def.plantilla,
        estado: 'ACTIVA',
      },
      update: {
        nombre: def.nombre,
        direccion: def.direccion,
        telefono: def.telefono,
        latitud: def.latitud,
        longitud: def.longitud,
        colorPrimario: def.colorPrimario,
        colorSecundario: def.colorSecundario,
        plantilla: def.plantilla,
        estado: 'ACTIVA',
      },
    });

    // Especialidades: idempotente por (clinicaId, etiqueta); no se borran las que se añadan después a mano.
    for (const etiqueta of def.especialidades) {
      await prisma.clinicaEspecialidad.upsert({
        where: { clinicaId_etiqueta: { clinicaId: clinica.id, etiqueta } },
        create: { clinicaId: clinica.id, etiqueta },
        update: {},
      });
    }

    const admin = await upsertUsuario({ ...def.admin, rol: 'ADMIN_CLINICA', clinicaId: clinica.id }, passwordHash);
    anotar(admin.rol, clinica.nombre, admin.nombre, admin.email);

    const veterinarios = [];
    for (const v of def.veterinarios) {
      const vet = await upsertUsuario({ ...v, rol: 'VETERINARIO', clinicaId: clinica.id }, passwordHash);
      anotar(vet.rol, clinica.nombre, vet.nombre, vet.email);
      veterinarios.push(vet);
    }

    for (const s of def.servicios) {
      const datos = {
        descripcion: null,
        nombreIcono: s.nombreIcono,
        duracionMin: s.duracionMin,
        precio: s.precio,
        etiqueta: s.etiqueta,
        activo: true,
      };
      await prisma.servicio.upsert({
        where: { clinicaId_nombre: { clinicaId: clinica.id, nombre: s.nombre } },
        create: { clinicaId: clinica.id, nombre: s.nombre, ...datos },
        update: datos,
      });
    }

    clinicasPorSlug[def.slug] = clinica;
    productosPorClinica[def.slug] = await sembrarProductos(almacen, clinica);
    mascotasPorClinica[def.slug] = await sembrarAdopciones(almacen, clinica);
    await sembrarRecomendaciones(clinica, veterinarios);
  }

  // 3) Cliente global con una mascota (sin clínica)
  const cliente = await upsertUsuario({ ...CLIENTE, rol: 'CLIENTE' }, passwordHash);
  anotar(cliente.rol, '(global)', cliente.nombre, cliente.email);

  const mascotaExistente = await prisma.mascota.findFirst({
    where: { usuarioId: cliente.id, nombre: CLIENTE.mascota.nombre },
    select: { id: true },
  });
  if (!mascotaExistente) {
    await prisma.mascota.create({
      data: {
        usuarioId: cliente.id,
        nombre: CLIENTE.mascota.nombre,
        especie: CLIENTE.mascota.especie,
        raza: CLIENTE.mascota.raza,
        fechaNacimiento: new Date(CLIENTE.mascota.fechaNacimiento),
      },
    });
  }

  await sembrarActividadDelCliente(cliente, productosPorClinica, mascotasPorClinica, clinicasPorSlug);

  console.log('\nSeed completado. Cuentas de prueba (solo desarrollo):\n');
  console.table(credenciales);
  console.log(`Contraseña de todas las cuentas: ${PASSWORD_DEV}\n`);
}

main()
  .catch((err) => {
    console.error('Error ejecutando el seed:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
