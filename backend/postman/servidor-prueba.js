'use strict';

/**
 * Servidor de PRUEBA para la colección Postman: la API real (src/app.js) sobre el Prisma falso en
 * memoria de las pruebas (tests/helpers/fakePrisma.js). No necesita PostgreSQL ni .env y NO usa el
 * puerto 3000 (por defecto escucha en el 3100), de modo que no choca con tu API de desarrollo.
 *
 *   npm run postman:fake          arranca el servidor suelto e imprime la URL (y, solo como dato, el id de Firulais)
 *   require('./servidor-prueba')  { iniciar } lo usan probar-con-fake.js (npm run postman:test) y
 *                                 probar-chat.js (npm run chat:test)
 *
 * También monta el chat en tiempo real (Socket.io, namespace /chat) sobre el MISMO servidor HTTP, igual
 * que src/server.js: `urlBase` (http://localhost:PUERTO) es el origen al que conecta el cliente de chat.
 *
 * Reglas:
 *  - Las variables de entorno de prueba (JWT_SECRET, DATABASE_URL falsa, etc.) las fija
 *    tests/setup/env.js ANTES de cargar nada de src; después solo se amplía la vigencia del JWT a 8 h
 *    (la de las pruebas Jest es 1 h) para igualar al entorno real.
 *  - El módulo src/config/prisma se sustituye por el fake en require.cache ANTES de cargar la app;
 *    así nunca se instancia un PrismaClient real.
 *  - El reloj es el REAL (la colección calcula fechas futuras a partir de Date.now()).
 *  - Los datos sembrados reproducen prisma/seed.js: mismos correos, misma contraseña y mismos
 *    catálogos. Si cambias el seed, actualiza este archivo (tests/unit/postman.coleccion.test.js
 *    comprueba que los correos coinciden).
 */

const Module = require('module');
const path = require('path');

require('../tests/setup/env');
process.env.JWT_EXPIRES_IN = '8h';

const { createFakePrisma } = require('../tests/helpers/fakePrisma');
const {
  crearClinica,
  crearClinicaEspecialidad,
  crearUsuario,
  crearServicio,
  crearMascota,
  crearProducto,
  crearPedido,
  crearMascotaAdopcion,
  crearFotoAdopcion,
  crearSolicitudAdopcion,
  crearFavoritoClinica,
} = require('../tests/helpers/factories');
const {
  PRODUCTOS_POR_CLINICA,
  MASCOTAS_ADOPCION_POR_CLINICA,
  PEDIDO_DEMO,
  SOLICITUD_ADOPCION_DEMO,
  FAVORITO_DEMO,
} = require('../prisma/datos-tienda-adopcion');
const { imagenDeMascota, imagenDeProducto } = require('../prisma/imagenes-demo');

const fake = createFakePrisma();

// Inyección del fake como módulo ya cargado (misma ruta resuelta que usan los require de src/).
const rutaPrisma = require.resolve('../src/config/prisma');
const modulo = new Module(rutaPrisma, module);
modulo.filename = rutaPrisma;
modulo.paths = Module._nodeModulePaths(path.dirname(rutaPrisma));
modulo.exports = fake;
modulo.loaded = true;
require.cache[rutaPrisma] = modulo;

// Estos módulos cargan Prisma: se requieren DESPUÉS de inyectar el fake.
const app = require('../src/app');
const { obtenerAlmacen } = require('../src/storage');
const { crearServidorChat } = require('../src/modules/chatbot/chat.socket');

const PUERTO_POR_DEFECTO = 3100;

// --- Datos de prisma/seed.js (contraseña común: Demo1234, la fijan las factories) ----------------

const CLINICAS = [
  {
    slug: 'patitas-felices',
    nombre: 'Veterinaria Patitas Felices',
    direccion: 'Av. Larco 1150, Miraflores, Lima',
    telefono: '+51 1 445 2300',
    latitud: -12.1219,
    longitud: -77.0297,
    colorPrimario: '#0F766E',
    colorSecundario: '#F59E0B',
    plantilla: 'CLASICA',
    especialidades: ['DERMATOLOGIA', 'CIRUGIA'],
    admin: { nombre: 'Andrea Salazar', email: 'admin.patitas@vetsaas.test' },
    veterinarios: [
      { nombre: 'Dra. Lucía Fernández', email: 'vet1.patitas@vetsaas.test' },
      { nombre: 'Dr. Carlos Ramírez', email: 'vet2.patitas@vetsaas.test' },
    ],
    // Catálogo de prisma/seed.js (CLINICAS[0].servicios)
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
    latitud: -13.5167,
    longitud: -71.9788,
    colorPrimario: '#1D4ED8',
    colorSecundario: '#EA580C',
    plantilla: 'EDITORIAL',
    especialidades: ['ODONTOLOGIA', 'EMERGENCIAS', 'EXOTICOS'],
    admin: { nombre: 'Rodrigo Mamani', email: 'admin.wasi@vetsaas.test' },
    veterinarios: [
      { nombre: 'Dr. Percy Huamán', email: 'vet1.wasi@vetsaas.test' },
      { nombre: 'Dra. Rosa Condori', email: 'vet2.wasi@vetsaas.test' },
    ],
    // Catálogo de prisma/seed.js (CLINICAS[1].servicios): sin peluquería, con rayos X.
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
  mascota: { nombre: 'Firulais', especie: 'Perro', raza: 'Mestizo', fechaNacimiento: new Date('2021-03-15') },
};

/**
 * Siembra el fake con los datos del seed (incluida la tienda y la adopción, con sus imágenes PNG generadas, guardadas
 * en el almacenamiento `memoria` de la app). Devuelve { mascotaId } (el id de Firulais).
 */
async function sembrar(db) {
  const almacen = obtenerAlmacen();
  const guardarPng = (carpeta, contenido) => almacen.guardar({ contenido, mime: 'image/png', carpeta });
  const clinicas = {};
  const productos = {};
  const mascotasAdopcion = {};

  crearUsuario(db, 'SUPER_ADMIN', { ...SUPER_ADMIN });
  crearUsuario(db, 'EDITOR_CONTENIDO', { ...EDITOR_CONTENIDO });

  for (const def of CLINICAS) {
    const clinica = crearClinica(db, {
      slug: def.slug,
      nombre: def.nombre,
      direccion: def.direccion,
      telefono: def.telefono,
      latitud: def.latitud,
      longitud: def.longitud,
      colorPrimario: def.colorPrimario,
      colorSecundario: def.colorSecundario,
      plantilla: def.plantilla,
    });
    for (const etiqueta of def.especialidades) crearClinicaEspecialidad(db, clinica.id, { etiqueta });
    crearUsuario(db, 'ADMIN_CLINICA', { ...def.admin, clinicaId: clinica.id });
    for (const v of def.veterinarios) crearUsuario(db, 'VETERINARIO', { ...v, clinicaId: clinica.id });
    for (const s of def.servicios) crearServicio(db, clinica.id, s);

    clinicas[def.slug] = clinica;
    productos[def.slug] = {};
    for (const p of PRODUCTOS_POR_CLINICA[def.slug]) {
      const imagenClave = await guardarPng('productos', imagenDeProducto(p.nombre, p.categoria));
      productos[def.slug][p.nombre] = crearProducto(db, clinica.id, { ...p, imagenClave });
    }
    mascotasAdopcion[def.slug] = {};
    for (const { fotos, ...m } of MASCOTAS_ADOPCION_POR_CLINICA[def.slug]) {
      const mascotaAdopcion = crearMascotaAdopcion(db, clinica.id, { ...m, adoptadaEn: m.estado === 'ADOPTADA' ? new Date() : null });
      mascotasAdopcion[def.slug][m.nombre] = mascotaAdopcion;
      for (let orden = 0; orden < fotos; orden += 1) {
        const clave = await guardarPng('adopciones', imagenDeMascota(m.nombre, m.especie, orden));
        crearFotoAdopcion(db, mascotaAdopcion.id, { clave, orden });
      }
    }
  }

  const { mascota, ...datosCliente } = CLIENTE;
  const cliente = crearUsuario(db, 'CLIENTE', datosCliente);
  const firulais = crearMascota(db, cliente.id, mascota);

  crearPedido(
    db,
    clinicas[PEDIDO_DEMO.clinicaSlug].id,
    cliente.id,
    PEDIDO_DEMO.items.map(({ producto, cantidad }) => ({ producto: productos[PEDIDO_DEMO.clinicaSlug][producto], cantidad })),
    { metodoPago: PEDIDO_DEMO.metodoPago, notaCliente: PEDIDO_DEMO.notaCliente }
  );
  crearSolicitudAdopcion(db, mascotasAdopcion[SOLICITUD_ADOPCION_DEMO.clinicaSlug][SOLICITUD_ADOPCION_DEMO.mascota].id, cliente.id, {
    mensaje: SOLICITUD_ADOPCION_DEMO.mensaje,
    telefonoContacto: SOLICITUD_ADOPCION_DEMO.telefonoContacto,
  });
  crearFavoritoClinica(db, cliente.id, clinicas[FAVORITO_DEMO.clinicaSlug].id);
  return { mascotaId: firulais.id };
}

/**
 * Reinicia el fake, lo siembra y empieza a escuchar.
 * @param {{ puerto?: number }} [opciones]
 * @returns {Promise<{ mascotaId: string, puerto: number, url: string, urlBase: string, cerrar: () => Promise<void> }>}
 *   `url` es la base de la API REST (con /api); `urlBase` el origen del servidor (para Socket.io: `urlBase + '/chat'`).
 */
async function iniciar({ puerto = PUERTO_POR_DEFECTO } = {}) {
  fake.$reset();
  const { mascotaId } = await sembrar(fake);

  return new Promise((resolve, reject) => {
    const servidor = app.listen(puerto, () => {
      const chat = crearServidorChat(servidor);
      // chat.cerrar() desconecta los sockets y cierra Socket.io Y el servidor HTTP (io.close); resuelve
      // siempre, incluso si el servidor ya estaba cerrado. Antes se cortan las conexiones keep-alive.
      const cerrar = async () => {
        servidor.closeAllConnections?.();
        await chat.cerrar();
      };
      const urlBase = `http://localhost:${puerto}`;
      resolve({ mascotaId, puerto, url: `${urlBase}/api`, urlBase, cerrar });
    });
    servidor.once('error', reject);
  });
}

module.exports = { iniciar, sembrar, PUERTO_POR_DEFECTO };

// Ejecución directa: npm run postman:fake
if (require.main === module) {
  const puerto = Number(process.env.POSTMAN_FAKE_PORT) || PUERTO_POR_DEFECTO;
  iniciar({ puerto })
    .then(({ mascotaId, url, urlBase }) => {
      console.log(`Servidor de prueba (Prisma en memoria) en ${url}`);
      console.log(`Id de Firulais (informativo: la colección lo obtiene sola con GET /mascotas): ${mascotaId}`);
      console.log('Los datos se pierden al cerrarlo. Ctrl+C para detenerlo.');
      console.log(`Chat en tiempo real (Socket.io): ${urlBase.replace('http', 'ws')}/chat`);
      console.log(`Ejemplo: npm run postman:run -- --env-var baseUrl=${url}`);
    })
    .catch((err) => {
      console.error(`No se pudo iniciar el servidor de prueba en el puerto ${puerto}:`, err.message);
      process.exitCode = 1;
    });
}
