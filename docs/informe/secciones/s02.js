'use strict';

// Sección 2 — Resumen del proyecto.

const { h1, parrafo, tabla, caja, refTabla } = require('../util');
const d = require('../datos');

const v = d.version;

const tablaCifras = tabla({
  clave: 'cifras',
  titulo: `Cifras clave del proyecto (mediciones del ${d.FECHA_MEDICION}).`,
  fuente: 8.5,
  columnas: [
    { t: 'Indicador', w: 21 },
    { t: 'Resultado', w: 79 },
  ],
  negritaPrimera: true,
  filas: [
    ['API REST', `${d.openapi.operaciones} operaciones en ${d.openapi.paths} rutas; ${d.openapi.publicas} públicas y ${d.openapi.restringidasPorRol} restringidas por rol`],
    ['Modelo de datos', `${d.bd.modelos} entidades, ${d.bd.enums} enumeraciones y ${d.bd.migraciones} migraciones`],
    [
      'Backend: pruebas y cobertura',
      `${d.backend.suites} suites y ${d.backend.tests} pruebas (Jest y Supertest); ${d.pct(d.backend.cobertura.lineas)} de líneas, funciones y sentencias y ${d.pct(d.backend.cobertura.ramas)} de ramas`,
    ],
    ['PostgreSQL real', `${d.backend.testsDb.suites} suites y ${d.backend.testsDb.tests} pruebas ejecutadas en ${d.backend.testsDb.motor}, ${d.backend.testsDb.resultado} (concurrencia de pedidos, adopciones y solicitudes, restricciones y logos en BD)`],
    ['Frontend', `${d.frontend.archivosTest} archivos y ${d.frontend.tests} pruebas (Vitest); ESLint con ${d.backend.lintAvisos} avisos en backend y frontend; compilación sin avisos; código inicial ≈ ${d.frontend.chunkInicialKbGzip} kB gzip`],
    ['Colección Postman', `${d.newman.requests} requests en ${d.newman.carpetas} carpetas, ${d.newman.fallos} fallos; prueba del chat ${d.newman.chatComprobaciones}`],
    [
      'Verificación manual',
      `${d.backend.mutaciones.total} mutaciones introducidas a propósito en copias (en los módulos anteriores a la ampliación) y ${d.backend.mutacionesModulosNuevos} más en el backend de la tienda, la adopción, los favoritos, los horarios y las recomendaciones (4-12), todas detectadas; recorridos en navegador contra la API simulada (4 roles y chat) y sobre Docker en el puerto 8080 (incluida la tienda y la adopción); contenedores probados en local (migración sobre datos, el logo persiste y el 429 funciona a través de nginx)`,
    ],
  ],
});

module.exports = [
  h1('Resumen del proyecto'),

  parrafo(
    '**Clinipet** es una plataforma web SaaS para la gestión de citas en clínicas veterinarias. Cada clínica pequeña organiza hoy su agenda, su catálogo y la relación con los ' +
      'dueños de mascotas con medios dispersos y sin imagen de marca coherente. La solución es una única plataforma **multi-clínica**: cada clínica es un inquilino (~tenant~) con su personal, ' +
      'servicios, citas y marca blanca (logotipo subido, colores y una de tres plantillas de ficha pública), mientras que los clientes —los dueños— son globales, ' +
      'encuentran clínicas por lo que necesita su mascota, solicitan una cita, compran en la tienda de la clínica (el pedido se recoge y se paga allí) y piden adoptar a sus mascotas en adopción.'
  ),

  parrafo(
    'Hay cuatro roles —super administrador, administrador de clínica, veterinario y cliente— y el sistema ofrece: registro e inicio de sesión con JWT; búsqueda de clínicas por cercanía y por necesidad (sin IA generativa); ' +
      'gestión del equipo, los servicios y la marca; mascotas; **solicitudes de reserva** que el personal acepta o rechaza (una pendiente no ocupa el horario; aceptarla revalida la disponibilidad con un candado); ' +
      'citas del personal, presenciales o virtuales, con siete estados; historia clínica; **tienda por clínica** (productos con imagen, carrito y pedidos con descuento de stock al confirmar); **adopción** (mascotas con fotos y solicitudes que, al aprobarse, crean la mascota del adoptante); clínicas favoritas; **horario por veterinario** (semana tipo y fechas especiales: el cliente solo reserva dentro de él y el personal puede programar fuera de horario tras un aviso); **recomendaciones por especie** (consejos de limpieza, cuidado, alimentación y comportamiento que los veterinarios escriben y la ficha pública muestra); y un asistente virtual por REST y Socket.io.'
  ),

  parrafo(
    `**Solución técnica.** El backend es una **API REST propia** en Node.js (${d.motoresNode}) y Express ${v('backend', 'express').declarada}, organizada por módulos ` +
      `(rutas, controladores, servicios y reglas puras), con **PostgreSQL** y **Prisma ${v('backend', 'prisma').declarada}**, validación con **Zod**, **JWT** y **bcryptjs**, **helmet**, límite de intentos de acceso, registros con **pino**, ` +
      `almacenamiento de imágenes intercambiable y documentación **OpenAPI ${d.openapi.version}** con Swagger UI. ` +
      `El frontend es una aplicación **React ${v('frontend', 'react').declarada}** (JavaScript, Vite, Tailwind CSS y react-router) que consume solo la API propia mediante Axios y una capa de servicios (secciones 6 a 11).`
  ),

  parrafo(`La ${refTabla('cifras')} resume la verificación, medida el ${d.FECHA_MEDICION}; el detalle está en la sección 10.`, { keepNext: true }),
  ...tablaCifras,

  ...caja(
    'Alcance de la verificación',
    [
      `La suite automática del backend (\`npm test\`) no necesita base de datos: sustituye Prisma por un simulador en memoria. La suite \`tests/db\` **sí se ejecutó contra PostgreSQL 16 real** ` +
        `(${d.backend.testsDb.suites} suites y ${d.backend.testsDb.tests} pruebas en verde, con la concurrencia al aceptar solicitudes, confirmar pedidos y aprobar adopciones, las restricciones y los logos en BD), el stack de docker compose se recorrió completo con la colección de Newman (${d.newman.requestsContraCompose} requests, el 4-12) y las subidas de imágenes de productos y de mascotas se hicieron desde el navegador real, y las imágenes y el docker compose se construyeron y probaron en local. Los horarios y las recomendaciones (27 y 28-11) se probaron con el Prisma simulado, Newman y el navegador contra la API simulada; sus dos migraciones se aplicaron con \`migrate deploy\` en la PostgreSQL local, sus dos suites de \`tests/db\` pasaron en verde y el panel de horario, el de recomendaciones, la reserva del cliente y la pestaña «Consejos» se comprobaron a mano en el entorno local. El flujo de integración continua se ejecutó en GitHub el 1-12-2026 (dos ejecuciones, con los cinco trabajos en verde).`,
      'Lo que **no se probó**: el despliegue en Render y Neon; la subida del **logo** desde el navegador (solo con curl y Newman; las de productos y mascotas sí); la maquetación a 375 px de todas las pantallas (se revisaron la tienda, la adopción, los favoritos y el menú); y las mutaciones manuales sobre el frontend de los módulos nuevos y sobre los candados de concurrencia.',
    ],
    'aviso'
  ),

  parrafo('**Palabras clave:** API REST, SaaS multi-clínica, solicitudes de reserva, tienda por clínica, adopción de mascotas, búsqueda por necesidad, marca blanca, Node.js, Express, Prisma, PostgreSQL, JWT, React, Swagger/OpenAPI, Socket.io.', {
    antes: 80,
    alineacion: 'izquierda',
  }),
];
