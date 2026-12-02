'use strict';

// Sección 10 — Documentación (Swagger/OpenAPI) y pruebas, con lo que NO se probó.

const { h1, h2, parrafo, lista, tabla, capturaRecuadro, refTabla } = require('../util');
const d2 = require('../datos2');

const b = d2.backend;
const f = d2.frontend;
const n = d2.newman;
const o = d2.openapi;
const m = d2.mutaciones;
const e = (s) => `\`${s}\``;
const pct = (v) => `${v} %`;

module.exports = [
  h1('Documentación y pruebas'),

  h2('Documentación con Swagger y OpenAPI'),
  parrafo(
    `La API se describe con una especificación **OpenAPI ${o.version}** escrita a mano en \`backend/src/docs/openapi\` y servida con Swagger UI en ${e('/api/docs')} (documento crudo en ${e('/api/docs.json')}; activa fuera de producción y apagada en producción). ` +
      `Documenta las ${o.operaciones} operaciones con el esquema Bearer JWT, el rol de cada una (\`x-roles\`), ejemplos de petición —uno por rol en el login— y un ejemplo de respuesta por cada uno de los ${o.codigosError} códigos de error. ` +
      'Para que no se desincronice del código, la suite incluye **pruebas de paridad** (`openapi.test.js`, `docs.test.js` y `docs.contrato.test.js`): el spec es válido, cada ruta de Express está documentada y viceversa, ' +
      'los límites coinciden con los esquemas Zod, el catálogo de errores coincide con el código y las respuestas reales cumplen el contrato.'
  ),
  ...capturaRecuadro(1, 'Swagger UI en /api/docs con el login ejecutado (POST /auth/login con respuesta 200) y el botón Authorize con el token', { altoCm: 1.2 }),

  h2('Estrategia y resultados por capa'),
  parrafo(
    `La ${refTabla('pruebas-capas')} resume las pruebas por capa, medidas el ${d2.FECHA}. La suite principal no necesita base de datos: sustituye Prisma por un simulador en memoria ` +
      '(`tests/helpers/fakePrisma.js`) que reproduce el filtrado por clínica, las unicidades y las claves foráneas, y el chat se prueba contra un servidor Socket.io efímero real. ' +
      'Lo que depende de PostgreSQL (SQL real, candados, restricciones, CHECK, logos) lo cubre `tests/db`, que **sí se ejecutó** contra PostgreSQL 16.',
    { keepNext: true }
  ),
  ...tabla({
    clave: 'pruebas-capas',
    titulo: 'Pruebas por capa y resultados.',
    fuente: 8,
    columnas: [
      { t: 'Capa', w: 18 },
      { t: 'Herramienta y alcance', w: 42 },
      { t: 'Resultado', w: 24 },
      { t: 'Comando', w: 16 },
    ],
    filas: [
      [
        'Backend: unitarias e integración',
        'Jest y Supertest: reglas puras, middlewares, servicios, rutas, chatbot, almacenamiento, límites, registros y documentación sobre un Prisma simulado.',
        `${b.suites} suites y ${b.tests} pruebas, todas correctas`,
        e('npm test'),
      ],
      [
        'Backend: cobertura',
        `Umbral global de ${b.umbralGlobal.sentencias} % (sentencias, funciones y líneas) y ${b.umbralGlobal.ramas} % (ramas), y 95-100 % en reglas puras, chat, almacenamiento, subida y límite de intentos.`,
        `${pct(b.cobertura.sentencias)} de sentencias, líneas y funciones; ${pct(b.cobertura.ramas)} de ramas`,
        e('npm run test:cov'),
      ],
      [
        'Backend: PostgreSQL real',
        'Jest contra PostgreSQL 16 (`tests/db`): reservas simultáneas, aceptación concurrente (un 200 y un 409), la última unidad de stock, la doble aprobación de una adopción, el tope de fotos, restricciones y CHECK de la tienda, y logos en BD. Vacía la base: solo con `DATABASE_URL_TEST`.',
        `${d2.db.suites} suites y ${d2.db.tests} pruebas ejecutadas, todas correctas (incluidas las 2 de horarios y recomendaciones, ejecutadas el 27-11 en una PostgreSQL 16 desechable)`,
        e('npm run test:integration'),
      ],
      ['Backend: análisis estático', 'ESLint con `--max-warnings 0` sobre todo el backend.', `${b.eslintAvisos} avisos`, e('npm run lint')],
      [
        'API completa (Postman)',
        `Colección que recorre las ${o.operaciones} operaciones con los usuarios del seed (éxito, validación, 401, 403, aislamiento y reglas), con Newman sobre la API real con Prisma simulado.`,
        `${n.requests} requests, ${n.fallos} fallos`,
        e('npm run postman:test'),
      ],
      [
        'Chat en tiempo real',
        'Prueba de humo con Socket.io real: bienvenida, intenciones, límite de mensajes, revalidación de la sesión y respaldo.',
        `${n.chatComprobaciones} comprobaciones correctas`,
        e('npm run chat:test'),
      ],
      [
        'Frontend',
        'Vitest y Testing Library (componentes, hooks, servicios, guards y flujos con la API simulada), ESLint y compilación de producción.',
        `${f.archivosTest} archivos y ${f.tests} pruebas correctas; ${f.lintAvisos} avisos de ESLint y ${f.buildAvisos} de compilación`,
        `${e('npm run test:run')}, ${e('npm run lint')}, ${e('npm run build')}`,
      ],
      [
        'Mutaciones manuales',
        `Se rompió a propósito el código en puntos críticos (filtro de clínica, transiciones, historia, contraseñas, solapes, subida, límite de intentos…) y la suite falló en todos: ${m.documentadas} documentadas en \`backend/tests/README.md\` y ${m.v2Total} más en copias durante la segunda versión (${m.v2.f2a}, ${m.v2.f2b}, ${m.v2.f2c} y ${m.v2.endurecimiento} por fase).`,
        'Todas detectadas',
        'Manual, sobre copias',
      ],
      [
        'Recorridos de extremo a extremo',
        'Navegador real contra la API simulada (4 roles y chat) y contra Docker Compose en el puerto 8080: buscador, bandeja de solicitudes (aceptar), primer paso de la cita del personal, las tres plantillas y la bandeja a 375 px.',
        'Correctos (manual)',
        `${e('npm run postman:fake')} y ${e('npm run dev:fake')}`,
      ],
    ],
    origen: `backend/tests/README.md, backend/README.md y mediciones del ${d2.FECHA}.`,
  }),

  ...capturaRecuadro(2, `Postman Runner (o salida de Newman) con la colección Clinipet API ejecutada: ${n.requests} requests y ${n.fallos} fallos`, { altoCm: 1.2 }),
  ...capturaRecuadro(3, `Salida de npm run test:cov del backend: tabla de cobertura y resumen con ${pct(b.cobertura.sentencias)} de sentencias y ${pct(b.cobertura.ramas)} de ramas`, { altoCm: 1.2 }),
  ...capturaRecuadro(4, `Salida de npm run test:run del frontend (Vitest): ${f.archivosTest} archivos y ${f.tests} pruebas correctas`, { altoCm: 1.2 }),

  h2('Alcance y límites de las pruebas'),
  parrafo(
    'La cobertura mide qué líneas se ejecutan, no si las aserciones detectarían un fallo; por eso se añadieron las mutaciones manuales. Además, el simulador de Prisma **no es PostgreSQL**: ' +
      'la suite principal no valida SQL real, la ordenación de la base ni la precisión de `timestamptz`. Eso, y la concurrencia de reservas y aceptaciones, lo comprueba `tests/db`, ' +
      'aunque solo sobre una base PostgreSQL local y desechable, no sobre un servicio gestionado.',
    { keepNext: true }
  ),
  parrafo('**Qué NO se probó**', { keepNext: true, despues: 60, alineacion: 'izquierda' }),
  ...lista([
    '**Despliegue en Render y Neon**: las imágenes Docker y `docker compose` sí se construyeron y probaron en local (con una migración sobre una base con datos), pero ningún servicio de nube se ha usado.',
    '**GitHub Actions**: el flujo `.github/workflows/ci.yml` está escrito y sus comandos se ejecutaron en local, pero **nunca se ha ejecutado en GitHub**.',
    '**`TRUST_PROXY` y el límite de intentos detrás del balanceador de Render**: solo con pruebas automáticas, no con un proxy real de la nube.',
    '**Subida del logo desde un navegador real**: se verificó con curl, Newman y Supertest, no arrastrando un archivo en la interfaz (las imágenes de productos y de mascotas sí se subieron desde el navegador).',
    '**Newman completo contra el compose**: la colección de 623 requests solo se corrió contra la API simulada; las 565 anteriores sí pasaron contra el compose con PostgreSQL real (26-11).',
    '**Maquetación a 375 px** de todas las pantallas: solo se revisaron la bandeja de solicitudes, las tres plantillas de la ficha, la barra del calendario, el asistente de reserva hasta la fecha y las cuatro pestañas de la ficha editorial (el panel de horario, el de recomendaciones y la pestaña «Consejos» con la plantilla MOSAICO los revisó el usuario a mano en su entorno local, sin capturas ni registro automatizado).',
    '**Contraste** con colores de marca extremos; el flujo de reserva completo del cliente se probó a mano en el entorno local (27-11), sin automatizar.',
    '**`crear-superadmin` contra una base de datos real** (solo con un doble de Prisma, `tests/unit/crearSuperadmin.test.js`), las pruebas de carga y el caso de éxito de `iniciar-virtual` en Postman (exige esperar la ventana de 15 minutos; lo cubre Jest con el reloj congelado).',
  ]),
];
