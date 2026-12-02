'use strict';

// Sección 13 — Resultados, limitaciones y conclusiones.

const { h1, h2, parrafo, lista } = require('../util');
const d2 = require('../datos2');

const b = d2.backend;
const f = d2.frontend;
const n = d2.newman;
const o = d2.openapi;
const r = d2.reglas;
const pct = (v) => `${v} %`;

module.exports = [
  h1('Resultados, limitaciones y conclusiones'),

  h2('Resultados'),
  parrafo('Al ' + d2.FECHA + ' el proyecto cumple las condiciones mínimas del enunciado y las supera en varios puntos (cifras en la sección 2 y detalle en la sección 10):', { keepNext: true, despues: 60 }),
  ...lista([
    `Una **API REST propia** con ${o.operaciones} operaciones, ${d2.bd.modelos} entidades en PostgreSQL con Prisma, cuatro roles, reglas de dominio propias (solicitudes que no ocupan horario, aceptación con candado, máquina de estados, historia clínica privada, stock que se descuenta al confirmar un pedido, adopción excluyente, horario por veterinario y recomendaciones por especie) y ${o.codigosError} códigos de error documentados.`,
    `**Calidad medida:** ${b.suites} suites y ${b.tests} pruebas de Jest con ${pct(b.cobertura.lineas)} de líneas y ${pct(b.cobertura.ramas)} de ramas; **${d2.db.tests} pruebas contra PostgreSQL 16 real**; ${f.archivosTest} archivos y ${f.tests} pruebas de Vitest; ESLint sin avisos; ${n.requests} requests de Postman sin fallos y chat ${n.chatComprobaciones}; ${d2.mutaciones.total} mutaciones manuales, todas detectadas.`,
    `**Interfaz React integrada**, solo con la API propia (marca blanca, búsqueda por necesidad, bandeja de solicitudes, agenda, historia clínica, tienda con pedidos, adopción con fotos, favoritos, horarios, recomendaciones por especie y asistente virtual; código inicial ≈ ${f.chunkInicialKbGzip} kB gzip), con seguridad reforzada y **Docker Compose probado en local**, más un Blueprint de Render, un flujo de CI y una guía (\`docs/DESPLIEGUE.md\`).`,
  ]),

  h2('Limitaciones'),
  parrafo('Las limitaciones conocidas, de más a menos importante para quien vaya a desplegar el sistema; ninguna se presenta como resuelta sin estarlo.', { keepNext: true, despues: 60 }),
  ...lista([
    '**Lo que nunca se probó:** el despliegue en Render y Neon, GitHub Actions, `TRUST_PROXY` detrás de Render, la subida del logo desde un navegador real (las imágenes de productos y mascotas sí), las mutaciones manuales sobre la tienda y la adopción, Newman de 623 requests contra el compose, la maquetación a 375 px de todas las pantallas y el contraste con colores de marca extremos (lista completa en la sección 10).',
    `**Límites en la memoria del proceso:** el de intentos de acceso, el de ${r.chatMaxMensajes} mensajes del chat por minuto y el de conexiones son por proceso (sin Redis) y no escalan a varias instancias sin sesiones fijas; tampoco hay límite general de peticiones ni tope de solicitudes por cliente (riesgo de spam).`,
    '**Vencidos sin cierre automático:** las solicitudes de cita, los pedidos (más de 7 días) y las solicitudes de adopción (más de 30) quedan marcados como vencidos hasta que el personal los cierre; no hay avisos por correo o ~push~ (la bandeja se actualiza por sondeo cada 60 s).',
    `**Búsqueda y archivos acotados:** el diccionario determinista solo reconoce las ${r.etiquetas} etiquetas del catálogo y no es un diagnóstico; el logo se valida por sus primeros bytes y se sirve con cabeceras restrictivas, pero no se re-codifica ni se cifra en la base.`,
    '**Render:** el punto de fallo más probable es CORS y WebSocket entre dominios (`CORS_ORIGIN` exacto, recompilar al cambiar `VITE_API_URL`); el plan gratuito duerme la API tras ~15 minutos (arranque en frío de ~50 s, más que los 15 s del cliente HTTP) y su base caduca a los 30 días (por verificar).',
    '**Seguridad y alcance:** sin segundo factor, CSP en la aplicación web ni revocación de JWT (guardado en `localStorage`; sección 9); sin pasarela de pagos (la tienda se paga y recoge en la clínica), envíos ni adjuntos; el horario usa una zona horaria fija (America/Lima), sin descansos ni festivos automáticos, y las recomendaciones no tienen tope por clínica; asistente de reglas, sin IA; el seed publica las contraseñas de demostración.',
  ]),

  h2('Trabajo futuro'),
  ...lista([
    'Ejecutar y corregir lo no probado: el despliegue en Render y Neon, GitHub Actions y una revisión completa a 375 px.',
    'Reforzar la seguridad (segundo factor, CSP en la aplicación web, límite general de peticiones y tope por cliente, refresh token con revocación, JWT en cookie `HttpOnly`, re-codificación de imágenes) y compartir los límites con Redis.',
    'Cerrar automáticamente las solicitudes vencidas y avisar por correo o ~push~; guardar las conversaciones; guardar una zona horaria por clínica y dibujar las fechas especiales en el calendario; añadir paginación y recuperación de contraseña; y mejorar la búsqueda con búsqueda difusa o un modelo de lenguaje.',
  ]),

  h2('Conclusiones'),
  parrafo(
    'Clinipet demuestra que una arquitectura cliente-servidor desacoplada, con una API REST modular en Node.js y Express, un modelo relacional gestionado con Prisma y una interfaz React que solo consume esa API, ' +
      'resuelve un problema real —la gestión de citas de clínicas veterinarias pequeñas— con un diseño multi-clínica que aísla los datos de cada inquilino desde el propio token. La segunda versión lo acerca al uso real: el cliente envía una solicitud que la clínica acepta o rechaza con motivo, ' +
      'y la clínica puede programar citas, personalizar su ficha y ser encontrada por lo que sabe hacer. ' +
      'Los resultados cuantitativos respaldan la calidad del backend, ahora también frente a PostgreSQL real. ' +
      'Aun así, deben leerse con su alcance: lo que depende de la nube, de GitHub Actions o de un navegador y un dispositivo reales no se ha comprobado, y el equipo prefirió declararlo antes que presentar como verificado lo que solo está preparado.'
  ),
];
